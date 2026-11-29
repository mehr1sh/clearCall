/**
 * End-to-end evaluation through the real pipeline (API → FFmpeg → SraVaani → Yama → risk engine).
 *
 *   npx tsx scripts/evaluate.ts run      # analyse every manifest recording via the running API
 *   npx tsx scripts/evaluate.ts sweep    # threshold sweep on the VALIDATION split (saved scores)
 *   npx tsx scripts/evaluate.ts report   # metrics per split, using DEFAULT_THRESHOLDS
 *
 * The dataset's fraud label is never sent to the API; it is used only here, for scoring.
 * Raw results (transcripts) are written to datasets/eval/ (gitignored).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { AnalysisResult } from '../src/analysis/types'
import { assessRecording, DEFAULT_THRESHOLDS, type Thresholds } from '../src/engine/fusion'
import { LOCALES } from '../src/i18n'
import { localeForTranscript } from '../server/detection/risk-engine'

const API = process.env.EVAL_API ?? 'http://127.0.0.1:8787/api'
const ROOT = path.resolve('datasets')
const OUT = path.join(ROOT, 'eval')

interface Sample { id: string; file: string; language: string; label: 'fraud' | 'legitimate'; fraudType: string | null; split: 'validation' | 'test'; reference: string | null }
interface Row { sample: Sample; result: AnalysisResult; wallMs: number }

async function manifest(): Promise<Sample[]> {
  return (JSON.parse(await readFile(path.join(ROOT, 'manifest.json'), 'utf8')) as { samples: Sample[] }).samples
}

async function analyse(file: string, name: string): Promise<{ result: AnalysisResult; wallMs: number }> {
  const t0 = Date.now()
  const fd = new FormData()
  fd.append('file', new Blob([await readFile(path.join(ROOT, file))]), name)
  const res = await fetch(`${API}/sessions`, { method: 'POST', body: fd })
  if (res.status !== 202) throw new Error(`upload failed ${res.status}: ${await res.text()}`)
  const { sessionId, token } = (await res.json()) as { sessionId: string; token: string }
  const h = { 'x-session-token': token }
  for (;;) {
    const s = (await (await fetch(`${API}/sessions/${sessionId}/status`, { headers: h })).json()) as { state: string; error?: { message: string } }
    if (s.state === 'error') throw new Error(s.error?.message)
    if (s.state === 'done') break
    await new Promise((r) => setTimeout(r, 300))
  }
  const result = (await (await fetch(`${API}/sessions/${sessionId}/results`, { headers: h })).json()) as AnalysisResult
  await fetch(`${API}/sessions/${sessionId}`, { method: 'DELETE', headers: h })
  return { result, wallMs: Date.now() - t0 }
}

async function run() {
  await mkdir(OUT, { recursive: true })
  const rows: Row[] = []
  for (const sample of await manifest()) {
    // Uploaded as a plain file named only by its id: no label, type or reference reaches the API.
    const { result, wallMs } = await analyse(sample.file, `${sample.id}${path.extname(sample.file)}`)
    rows.push({ sample, result, wallMs })
    console.log(`${sample.id.padEnd(34)} ${result.final.level.padEnd(8)} warnings=${result.warnings.length} ${(wallMs / 1000).toFixed(1)}s`)
  }
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(rows))
}

// ---------- metrics ----------

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[.,!?;:"'“”‘’()।॥\-–—]/g, ' ').split(/\s+/).filter(Boolean)

export function wer(ref: string, hyp: string): { errors: number; words: number } {
  const r = norm(ref), h = norm(hyp)
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)] as number[])
  for (let j = 1; j <= h.length; j++) d[0][j] = j
  for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1))
  }
  return { errors: d[r.length][h.length], words: r.length }
}

function rescore(row: Row, th: Thresholds) {
  const r = row.result
  const lang = localeForTranscript(r.transcript.segments)
  return assessRecording({ segments: r.transcript.segments, windows: r.windows, segmentScores: r.segmentScores, locale: LOCALES[lang], english: LOCALES.en, thresholds: th })
}

function metrics(rows: Row[], th: Thresholds, positive: (lvl: string) => boolean) {
  let tp = 0, fp = 0, tn = 0, fn = 0
  const fns: string[] = [], fps: string[] = []
  for (const row of rows) {
    const flagged = positive(rescore(row, th).final.level)
    const fraud = row.sample.label === 'fraud'
    if (fraud && flagged) tp++
    else if (fraud) { fn++; fns.push(row.sample.id) }
    else if (flagged) { fp++; fps.push(row.sample.id) }
    else tn++
  }
  const precision = tp + fp ? tp / (tp + fp) : NaN
  const recall = tp + fn ? tp / (tp + fn) : NaN
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : NaN
  return { tp, fp, tn, fn, precision, recall, f1, fpr: fp + tn ? fp / (fp + tn) : NaN, fns, fps }
}

async function load(): Promise<Row[]> {
  return JSON.parse(await readFile(path.join(OUT, 'results.json'), 'utf8')) as Row[]
}

const pct = (x: number) => (Number.isNaN(x) ? 'n/a' : `${(x * 100).toFixed(0)}%`)

async function sweep() {
  const rows = (await load()).filter((r) => r.sample.split === 'validation')
  const out: string[] = []
  for (const strong of [0.75, 0.8, 0.85, 0.9]) for (const support of [0.3, 0.4, 0.5, 0.6]) for (const refusal of [0.5, 0.6, 0.7]) {
    const th = { ...DEFAULT_THRESHOLDS, strong, support, refusal }
    const m = metrics(rows, th, (l) => l !== 'none')
    const mh = metrics(rows, th, (l) => l === 'high')
    out.push(`strong=${strong} support=${support} refusal=${refusal}  flag: P=${pct(m.precision)} R=${pct(m.recall)} FPR=${pct(m.fpr)} | high: R=${pct(mh.recall)} FPR=${pct(mh.fpr)}`)
  }
  console.log(`Validation split: ${rows.length} recordings\n` + out.join('\n'))
}

async function report() {
  const all = await load()
  const th = DEFAULT_THRESHOLDS
  for (const split of ['validation', 'test'] as const) {
    const rows = all.filter((r) => r.sample.split === split)
    const anyFlag = metrics(rows, th, (l) => l !== 'none')
    const high = metrics(rows, th, (l) => l === 'high')
    console.log(`\n## ${split} (${rows.length} recordings: ${rows.filter((r) => r.sample.label === 'fraud').length} fraud, ${rows.filter((r) => r.sample.label === 'legitimate').length} legitimate)`)
    for (const [name, m] of [['Any warning (caution or high)', anyFlag], ['High risk only', high]] as const) {
      console.log(`${name}: TP=${m.tp} FP=${m.fp} TN=${m.tn} FN=${m.fn}  precision=${pct(m.precision)} recall=${pct(m.recall)} F1=${pct(m.f1)} FPR=${pct(m.fpr)}`)
      if (m.fns.length) console.log(`  missed: ${m.fns.join(', ')}`)
      if (m.fps.length) console.log(`  false warnings: ${m.fps.join(', ')}`)
    }
    const byLang = new Map<string, Row[]>()
    for (const r of rows) byLang.set(`${r.sample.language}/${r.sample.label}`, [...(byLang.get(`${r.sample.language}/${r.sample.label}`) ?? []), r])
    for (const [k, rs] of [...byLang].sort()) {
      const lv = rs.map((r) => rescore(r, th).final.level)
      console.log(`  ${k.padEnd(22)} n=${rs.length} high=${lv.filter((l) => l === 'high').length} caution=${lv.filter((l) => l === 'caution').length} none=${lv.filter((l) => l === 'none').length}`)
    }
  }
  // Per-category detections across all fraud recordings (no category ground truth is public).
  const cat = new Map<string, number>()
  for (const r of all.filter((x) => x.sample.label === 'fraud')) for (const c of rescore(r, th).final.categories) cat.set(c, (cat.get(c) ?? 0) + 1)
  console.log(`\nCategories detected in fraud recordings (count of recordings): ${[...cat].map(([c, n]) => `${c}=${n}`).join(', ')}`)
  const byType = new Map<string, string[]>()
  for (const r of all.filter((x) => x.sample.label === 'fraud')) byType.set(r.sample.fraudType!, [...(byType.get(r.sample.fraudType!) ?? []), rescore(r, th).final.level])
  console.log(`Per fraud type (final level): ${[...byType].map(([t, l]) => `${t}: ${l.join('/')}`).join('; ')}`)

  // ASR: WER where a reference transcript exists (staged legitimate calls).
  console.log('\n## Speech recognition (references available for staged calls only)')
  let E = 0, W = 0
  for (const r of all.filter((x) => x.sample.reference)) {
    const ref = JSON.parse(await readFile(path.join(ROOT, r.sample.reference!), 'utf8')) as { turns: { text: string }[] }
    const w = wer(ref.turns.map((t) => t.text).join(' '), r.result.transcript.text)
    E += w.errors; W += w.words
    console.log(`  ${r.sample.id.padEnd(28)} ${r.sample.language.padEnd(9)} WER=${pct(w.errors / w.words)} (${w.errors}/${w.words})`)
  }
  console.log(`  overall WER=${pct(E / W)} (${E}/${W} words)`)

  console.log('\n## Processing time')
  const audio = all.reduce((s, r) => s + r.result.source.durationSeconds, 0)
  const wall = all.reduce((s, r) => s + r.wallMs, 0) / 1000
  const stage = (k: string) => all.reduce((s, r) => s + ((r.result.timings as Record<string, number>)[k] ?? 0), 0) / 1000
  console.log(`  ${all.length} recordings, ${audio.toFixed(0)} s of audio, ${wall.toFixed(0)} s wall time (real-time factor ${(wall / audio).toFixed(2)})`)
  console.log(`  stage totals: preparing ${stage('preparing').toFixed(1)}s, transcribing ${stage('transcribing').toFixed(1)}s, understanding ${stage('understanding').toFixed(1)}s, evaluating ${stage('evaluating').toFixed(2)}s`)
  const dev = all[0]?.result.models
  console.log(`  devices: ASR=${dev?.asr.device} classifier=${dev?.classifier.device}`)
}

const cmd = process.argv[2] ?? 'report'
await ({ run, sweep, report } as Record<string, () => Promise<void>>)[cmd]()
