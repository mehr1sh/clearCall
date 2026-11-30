/**
 * End-to-end evaluation through the real pipeline (API → FFmpeg → SraVaani → Yama → risk engine).
 *
 *   npx tsx scripts/evaluate.ts run    [--set regression|validation|dev-test] [--api URL]
 *   npx tsx scripts/evaluate.ts run    --set holdout-2.1 --final                    (ONCE, with frozen code)
 *   npx tsx scripts/evaluate.ts report [--set regression|validation|dev-test|holdout-2.1]  (default: every non-holdout-next set with results)
 *   npx tsx scripts/evaluate.ts sweep  [--set validation] [--th key=v ...] [--grid key=v1,v2 ...]
 *
 * Splits (v2.1): regression (32, inspected in v1), validation (v2 dev, used for tuning), dev-test (the v2 held-out
 * set, EXPOSED since v2: diagnostic only; `--set test` is accepted as an alias), holdout-2.1 (fresh, run once with
 * --final; refuses to overwrite an existing final run), holdout-next (reserved for the next release: every command
 * refuses it unless --i-understand-this-consumes-the-holdout is given). sweep is refused on everything but validation.
 *
 * Every `run` also writes a reproducible run record (gitignored) to datasets/eval/runs/<set>-<timestamp>.json:
 * per recording the audio sha256, transcript, classifications, decision, warnings and processing time, plus the
 * model ids/revisions (from /api/health and local model files) and a config hash (policy version + thresholds +
 * contract/schema version).
 *
 * Sets come from `set` in datasets/manifest.json (see evaluation/README.md). Results are written per set to
 * datasets/eval/<set>/results.json (gitignored); the legacy datasets/eval/results.json is read as the
 * regression set when no per-set file exists. Reports go to evaluation/reports/<set>.md and .json.
 *
 * report scores what the pipeline produced (stored final level and warnings); it never re-tunes anything.
 * sweep re-scores saved results with other thresholds and is refused on anything but the validation set.
 * Threshold keys: global keys (strong=0.8) are merged into the engine's Thresholds; per-category keys
 * (credential.strong=0.7) are passed as thresholds.perCategory.<category>.<key> for an engine that supports them.
 *
 * The dataset's label, type and reference are never sent to the API; they are used only here, for scoring.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { AnalysisResult } from '../src/analysis/types'
import { callMetrics, cer, CATEGORIES, der, eventMatch, mergeConfusion, rate, speakerAssignment, warningEvents, wer, type CallMetrics, type ErrorCount, type Rate, type RefTurn } from '../evaluation/metrics'

const API = argValue('--api') ?? process.env.EVAL_API ?? 'http://127.0.0.1:8787/api'
const ROOT = path.resolve(process.env.EVAL_DATASETS_ROOT ?? 'datasets') // override only for smoke tests of the harness
const OUT = path.join(ROOT, 'eval')
const REPORTS = path.resolve('evaluation', 'reports')
const SETS = ['regression', 'validation', 'dev-test', 'holdout-2.1', 'holdout-next'] as const
type SetName = (typeof SETS)[number]
const HOLDOUTS: readonly SetName[] = ['holdout-2.1', 'holdout-next']
const CONSUME_FLAG = '--i-understand-this-consumes-the-holdout'
const MIN_LANG_N = 5

interface Sample {
  id: string; file: string; language: string; label: 'fraud' | 'legitimate'; fraudType: string | null
  set?: SetName; split?: string; originalSplit?: string; group?: string; reference: string | null; callerSpeaker?: string | null
}
/** Results may be v1 or v2; optional fields are treated as missing, never assumed. */
type Result = Partial<AnalysisResult> & Pick<AnalysisResult, 'final' | 'warnings' | 'transcript'>
interface Row { sample: Sample; result: Result; wallMs: number }
interface Reference { turns: RefTurn[]; callerLabel?: string }

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag)
  return i > 0 ? process.argv[i + 1] : undefined
}
function argValues(flag: string): string[] {
  return process.argv.flatMap((a, i) => (a === flag && process.argv[i + 1] ? [process.argv[i + 1]] : []))
}
const hasFlag = (f: string) => process.argv.includes(f)
function setArg(): SetName | undefined {
  let s = argValue('--set')
  if (s === 'test') s = 'dev-test' // legacy name of the exposed v2 held-out set
  if (s && !SETS.includes(s as SetName)) throw new Error(`--set must be one of ${SETS.join(', ')}`)
  return s as SetName | undefined
}

/**
 * Holdout guard, applied before anything is read or sent. Every command
 * goes through here. Throws with the reason; returns the set list the command may touch.
 */
function guardSets(cmd: string, only: SetName | undefined, flags: { final: boolean; consume: boolean }): SetName[] {
  if (only === 'holdout-next' && !flags.consume)
    throw new Error(`holdout-next is reserved for the next release; refusing ${cmd} without ${CONSUME_FLAG}`)
  if (cmd === 'sweep' && only && only !== 'validation')
    throw new Error(`sweep is restricted to the validation set (got --set ${only}); ${HOLDOUTS.includes(only) ? 'holdouts' : 'test results'} must never be used for tuning`)
  if (cmd === 'run' && only === 'holdout-2.1' && !flags.final)
    throw new Error('holdout-2.1 is run ONCE with frozen code: pass --final to confirm')
  if (only) return [only]
  // No --set: never touch a holdout implicitly (a stored holdout-2.1 result may still be reported).
  return SETS.filter((s) => !HOLDOUTS.includes(s) || (cmd === 'report' && s === 'holdout-2.1'))
}
const flags = () => ({ final: hasFlag('--final'), consume: hasFlag(CONSUME_FLAG) })

async function manifest(): Promise<Sample[]> {
  const samples = (JSON.parse(await readFile(path.join(ROOT, 'manifest.json'), 'utf8')) as { samples: Sample[] }).samples
  return samples.map((s) => ({ ...s, set: s.set === ('test' as SetName) ? 'dev-test' : (s.set ?? 'regression') }))
}

const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')

/** Model identity: ids from /api/health plus hashes of the local model config files (and HF refs if present). */
async function modelRevisions(): Promise<Record<string, unknown>> {
  const health = await fetch(`${API}/health`).then((r) => r.json()).catch((e: Error) => ({ error: e.message }))
  const local: Record<string, string> = {}
  for (const dir of ['sravaani', 'yama-indic']) {
    for (const f of ['config.json', 'model_meta.json', 'README.md']) {
      const p = path.resolve('models', dir, f)
      if (existsSync(p)) local[`${dir}/${f}`] = sha256(await readFile(p))
    }
  }
  for (const card of ['SraVaani-1.0.README.md', 'yama-indic.README.md']) {
    const p = path.resolve('models', 'cards', card)
    if (existsSync(p)) local[`cards/${card}`] = sha256(await readFile(p))
  }
  const refs = path.resolve('models', 'hf-cache-probe')
  if (existsSync(refs)) {
    const { readdir } = await import('node:fs/promises')
    for (const d of await readdir(refs)) {
      const main = path.join(refs, d, 'refs', 'main')
      if (existsSync(main)) local[`hf:${d}`] = (await readFile(main, 'utf8')).trim()
    }
  }
  return { health, localFileSha256: local }
}

/** Hash of everything that decides the outcome besides the models: policy version, thresholds, contract/schema version. */
function configHash(r: Pick<Partial<AnalysisResult>, 'policy' | 'contractVersion' | 'models'>): { hash: string; inputs: unknown } {
  const inputs = {
    policyVersion: r.policy?.version ?? null,
    thresholds: r.policy?.thresholds ? Object.fromEntries(Object.entries(r.policy.thresholds).sort()) : null,
    contractVersion: r.contractVersion ?? null,
    classifierSchemaVersion: (r.models?.classifier as { schemaVersion?: string } | undefined)?.schemaVersion ?? null,
  }
  return { hash: sha256(JSON.stringify(inputs)), inputs }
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
  const only = setArg()
  const sets = guardSets('run', only, flags())
  const all = await manifest()
  for (const set of sets) {
    if (set === 'holdout-2.1' && existsSync(path.join(OUT, set, 'results.json')))
      throw new Error('holdout-2.1 already has a final run (datasets/eval/holdout-2.1/results.json); it is run only once. Move that file away deliberately if a rerun is truly intended, and say so in the report.')
    const samples = all.filter((s) => s.set === set && existsSync(path.join(ROOT, s.file)))
    if (!samples.length) continue
    const rows: Row[] = []
    const startedAt = new Date().toISOString()
    const models = await modelRevisions()
    const records: unknown[] = []
    for (const sample of samples) {
      // Uploaded as a plain file named only by its id: no label, type or reference reaches the API.
      try {
        const { result, wallMs } = await analyse(sample.file, `${sample.id}${path.extname(sample.file)}`)
        rows.push({ sample, result, wallMs })
        records.push({
          id: sample.id, file: sample.file, audioSha256: sha256(await readFile(path.join(ROOT, sample.file))),
          configHash: configHash(result).hash, models: result.models, policy: result.policy,
          transcript: result.transcript, windows: result.windows, segmentScores: result.segmentScores, segmentIntents: result.segmentIntents,
          evidence: result.evidence, decision: result.final, warnings: result.warnings,
          processing: { wallMs, timings: result.timings },
        })
        console.log(`${set.padEnd(10)} ${sample.id.padEnd(48)} ${result.final.level.padEnd(8)} warnings=${result.warnings.length} ${(wallMs / 1000).toFixed(1)}s`)
      } catch (e) {
        console.error(`${set.padEnd(10)} ${sample.id.padEnd(48)} FAILED: ${(e as Error).message}`)
        records.push({ id: sample.id, file: sample.file, audioSha256: sha256(await readFile(path.join(ROOT, sample.file))), error: (e as Error).message })
      }
    }
    const hashes = [...new Set(rows.map((r) => configHash(r.result).hash))]
    const runFile = path.join(OUT, 'runs', `${set}-${startedAt.replace(/[:.]/g, '-')}.json`)
    await mkdir(path.dirname(runFile), { recursive: true })
    await writeFile(runFile, JSON.stringify({
      set, startedAt, finishedAt: new Date().toISOString(), api: API, final: set === 'holdout-2.1',
      models, configHashes: hashes, config: rows[0] ? configHash(rows[0].result).inputs : null,
      recordings: records,
    }, null, 1))
    console.log(`run record: ${path.relative(process.cwd(), runFile)} (config hash ${hashes.join(', ') || 'n/a'})`)
    await mkdir(path.join(OUT, set), { recursive: true })
    await writeFile(path.join(OUT, set, 'results.json'), JSON.stringify(rows))
  }
}

/** Load stored rows for a set, re-joined with the current manifest (set, group, reference come from there). */
async function load(set: SetName): Promise<Row[] | null> {
  let file = path.join(OUT, set, 'results.json')
  if (!existsSync(file) && set === 'regression' && existsSync(path.join(OUT, 'results.json'))) file = path.join(OUT, 'results.json')
  if (!existsSync(file) && set === 'dev-test' && existsSync(path.join(OUT, 'test', 'results.json'))) file = path.join(OUT, 'test', 'results.json')
  if (!existsSync(file)) return null
  const byId = new Map((await manifest()).map((s) => [s.id, s]))
  const rows = JSON.parse(await readFile(file, 'utf8')) as Row[]
  return rows
    .map((r) => ({ ...r, sample: { ...r.sample, ...(byId.get(r.sample.id) ?? {}) } }))
    .map((r) => ({ ...r, sample: { ...r.sample, set: r.sample.set === ('test' as SetName) ? 'dev-test' : r.sample.set } }))
    .filter((r) => r.sample.set === set)
}

async function reference(s: Sample): Promise<Reference | null> {
  if (!s.reference) return null
  const p = path.join(ROOT, s.reference)
  return existsSync(p) ? (JSON.parse(await readFile(p, 'utf8')) as Reference) : null
}

// ---------------- report ----------------

const pct = (x: number) => (Number.isNaN(x) ? 'n/a' : `${(x * 100).toFixed(1)}%`)
const fmtRate = (r: Rate) => `${pct(r.value)} (${r.k}/${r.n}; 95% CI ${pct(r.ci.lo)}–${pct(r.ci.hi)})`

interface SetReport {
  set: SetName
  generatedAt: string
  n: { total: number; fraud: number; legitimate: number }
  callLevel: { anyWarning: CallMetrics; highOnly: CallMetrics }
  byLanguage: Record<string, { anyWarning: CallMetrics; highOnly: CallMetrics }>
  byFraudType: Record<string, { n: number; high: number; caution: number; none: number }>
  eventLevel: { samples: number; refEvents: number; matched: Rate; predEvents: number; precision: Rate; perCategory: Record<string, { recall: Rate; precision: Rate }>; confusion: Record<string, Record<string, number>> } | null
  asr: { perLanguage: Record<string, { samples: number; wer: ErrorCount & { rate: number }; cer: ErrorCount & { rate: number } }>; perSample: { id: string; language: string; wer: number; cer: number }[] } | null
  diarization: { samples: number; wordAccuracy: Rate; unknownWordRate: Rate; der: { value: number; refFrames: number } | null; roleAccuracy: Rate | null } | null
  timing: { recordings: number; audioSeconds: number; wallSeconds: number; rtf: number; stageSeconds: Record<string, number> }
}

async function buildReport(set: SetName, rows: Row[]): Promise<SetReport> {
  const flagged = (r: Row, high: boolean) => (high ? r.result.final.level === 'high' : r.result.final.level !== 'none')
  const cm = (rs: Row[], high: boolean) => callMetrics(rs.map((r) => ({ id: r.sample.id, fraud: r.sample.label === 'fraud', flagged: flagged(r, high) })))

  const byLanguage: SetReport['byLanguage'] = {}
  for (const lang of [...new Set(rows.map((r) => r.sample.language))].sort()) {
    const rs = rows.filter((r) => r.sample.language === lang)
    byLanguage[lang] = { anyWarning: cm(rs, false), highOnly: cm(rs, true) }
  }
  const byFraudType: SetReport['byFraudType'] = {}
  for (const r of rows) {
    const k = r.sample.label === 'fraud' ? (r.sample.fraudType ?? 'unknown') : 'legitimate'
    const e = (byFraudType[k] ??= { n: 0, high: 0, caution: 0, none: 0 })
    e.n++; e[r.result.final.level as 'high' | 'caution' | 'none']++
  }

  // Event level, ASR and diarization need a reference transcript with turn times.
  let evSamples = 0, refEvents = 0, matched = 0, predEvents = 0, correct = 0
  const confusion: Record<string, Record<string, number>> = {}
  const perCat: Record<string, { ref: number; hit: number; pred: number; ok: number }> = {}
  const asrLang: Record<string, { samples: number; w: ErrorCount; c: ErrorCount }> = {}
  const perSample: { id: string; language: string; wer: number; cer: number }[] = []
  let dSamples = 0, dCorrect = 0, dScored = 0, dUnknown = 0, dWords = 0, derErr = 0, derFrames = 0, roleOk = 0, roleN = 0
  for (const r of rows) {
    const ref = await reference(r.sample)
    if (!ref?.turns?.length) continue
    // Events: annotated scripts (v2) carry expectedCategories; legitimate references count every warning as false.
    const annotated = ref.turns.some((t) => t.expectedCategories) || r.sample.label === 'legitimate'
    if (annotated) {
      const preds = warningEvents(r.result.warnings ?? [])
      const ev = eventMatch(ref.turns, preds)
      evSamples++; refEvents += ev.refEvents; matched += ev.matchedRef; predEvents += ev.predEvents; correct += ev.correctPred
      mergeConfusion(confusion, ev.confusion)
      for (const c of CATEGORIES) {
        const one = eventMatch(ref.turns.map((t) => ({ ...t, expectedCategories: t.expectedCategories?.filter((x) => x === c) })), preds.filter((p) => p.category === c))
        const e = (perCat[c] ??= { ref: 0, hit: 0, pred: 0, ok: 0 })
        e.ref += one.refEvents; e.hit += one.matchedRef; e.pred += one.predEvents; e.ok += one.correctPred
      }
    }
    const refText = ref.turns.map((t) => t.text).join(' ')
    const w = wer(refText, r.result.transcript.text), c = cer(refText, r.result.transcript.text)
    const a = (asrLang[r.sample.language] ??= { samples: 0, w: { errors: 0, length: 0 }, c: { errors: 0, length: 0 } })
    a.samples++; a.w.errors += w.errors; a.w.length += w.length; a.c.errors += c.errors; a.c.length += c.length
    perSample.push({ id: r.sample.id, language: r.sample.language, wer: w.errors / w.length, cer: c.errors / c.length })

    const words = (r.result.transcript.segments ?? []).flatMap((s) => s.words ?? [])
    const hasSpeakers = (r.result.speakers?.length ?? 0) > 0 || words.some((x) => x.speakerId !== undefined)
    if (hasSpeakers) {
      dSamples++
      const sa = speakerAssignment(ref.turns, words)
      dCorrect += sa.correct; dScored += sa.scored; dUnknown += sa.unknown; dWords += sa.words
      const hyp = (r.result.speakers ?? []).flatMap((s) => (s.intervals ?? []).map((i) => ({ speakerId: s.speakerId, start: i.startSeconds, end: i.endSeconds })))
      if (hyp.length) { const d = der(ref.turns, hyp); derErr += d.miss + d.falseAlarm + d.confusion; derFrames += d.refFrames }
      for (const seg of r.result.transcript.segments ?? []) {
        if (!seg.speakerRole || seg.speakerRole === 'unknown') continue
        const mid = (seg.startSeconds + seg.endSeconds) / 2
        const t = ref.turns.find((x) => mid >= x.start && mid <= x.end)
        const refRole = t?.role ?? (t && ref.callerLabel ? (t.speaker === ref.callerLabel ? 'caller' : 'recipient') : undefined)
        if (!refRole) continue
        roleN++; if (refRole === seg.speakerRole) roleOk++
      }
    }
  }
  const mk = rate
  const stage = (k: string) => rows.reduce((s, r) => s + ((r.result.timings as Record<string, number> | undefined)?.[k] ?? 0), 0) / 1000
  const audioSeconds = rows.reduce((s, r) => s + (r.result.source?.durationSeconds ?? 0), 0)
  const wallSeconds = rows.reduce((s, r) => s + (r.wallMs ?? 0), 0) / 1000
  return {
    set,
    generatedAt: new Date().toISOString(),
    n: { total: rows.length, fraud: rows.filter((r) => r.sample.label === 'fraud').length, legitimate: rows.filter((r) => r.sample.label === 'legitimate').length },
    callLevel: { anyWarning: cm(rows, false), highOnly: cm(rows, true) },
    byLanguage,
    byFraudType,
    eventLevel: evSamples
      ? {
          samples: evSamples, refEvents, matched: mk(matched, refEvents), predEvents, precision: mk(correct, predEvents),
          perCategory: Object.fromEntries(Object.entries(perCat).map(([c, e]) => [c, { recall: mk(e.hit, e.ref), precision: mk(e.ok, e.pred) }])),
          confusion,
        }
      : null,
    asr: perSample.length
      ? { perLanguage: Object.fromEntries(Object.entries(asrLang).map(([l, a]) => [l, { samples: a.samples, wer: { ...a.w, rate: a.w.errors / a.w.length }, cer: { ...a.c, rate: a.c.errors / a.c.length } }])), perSample }
      : null,
    diarization: dSamples
      ? { samples: dSamples, wordAccuracy: mk(dCorrect, dScored), unknownWordRate: mk(dUnknown, dWords), der: derFrames ? { value: derErr / derFrames, refFrames: derFrames } : null, roleAccuracy: roleN ? mk(roleOk, roleN) : null }
      : null,
    timing: {
      recordings: rows.length, audioSeconds, wallSeconds, rtf: audioSeconds ? wallSeconds / audioSeconds : NaN,
      stageSeconds: Object.fromEntries(['preparing', 'transcribing', 'understanding', 'evaluating'].map((k) => [k, stage(k)])),
    },
  }
}

function cmLine(name: string, m: CallMetrics) {
  return [
    `**${name}**: TP=${m.tp} FP=${m.fp} TN=${m.tn} FN=${m.fn} (n=${m.n})`,
    `- precision ${fmtRate(m.precision)}`,
    `- recall ${fmtRate(m.recall)}`,
    `- F1 ${pct(m.f1)}`,
    `- false-positive call rate ${fmtRate(m.falsePositiveRate)}`,
    `- false-negative call rate ${fmtRate(m.falseNegativeRate)}`,
    ...(m.falseNegatives.length ? [`- missed: ${m.falseNegatives.join(', ')}`] : []),
    ...(m.falsePositives.length ? [`- false warnings: ${m.falsePositives.join(', ')}`] : []),
  ].join('\n')
}

function markdown(r: SetReport): string {
  const L: string[] = []
  L.push(`# Evaluation report: ${r.set} set`, '')
  L.push(`Generated ${r.generatedAt} by \`npx tsx scripts/evaluate.ts report --set ${r.set}\` from stored pipeline results.`, '')
  L.push(`> ${SET_NOTE[r.set]}`, '')
  if (r.set !== 'regression') L.push('> Synthetic MMS-TTS speech from scripts written for ClearCall (telephone-sim entries are a synthetic FFmpeg channel simulation, not real calls). Small sample: read the confidence intervals, not the point estimates. Not production evidence.', '')
  L.push(`Recordings: ${r.n.total} (${r.n.fraud} scam, ${r.n.legitimate} legitimate).`, '')
  const h = r.callLevel.highOnly
  L.push('## Call level', '', `- **High-risk false-positive rate** ${fmtRate(h.falsePositiveRate)} (legitimate calls rated High)`, `- **High-risk scam recall** ${fmtRate(h.recall)} (scams rated High)`, '')
  L.push(cmLine('Any warning (caution or high)', r.callLevel.anyWarning), '', cmLine('High risk only', r.callLevel.highOnly), '')
  L.push('## By language (any warning)', '', '| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate | High recall | High FP rate |', '|---|---|---|---|---|---|---|---|---|---|---|---|')
  for (const [l, m] of Object.entries(r.byLanguage)) {
    const a = m.anyWarning, hi = m.highOnly
    L.push(`| ${l} | ${a.n} | ${a.tp} | ${a.fp} | ${a.tn} | ${a.fn} | ${fmtRate(a.precision)} | ${fmtRate(a.recall)} | ${fmtRate(a.falsePositiveRate)} | ${fmtRate(a.falseNegativeRate)} | ${fmtRate(hi.recall)} | ${fmtRate(hi.falsePositiveRate)} |`)
  }
  const thin = Object.entries(r.byLanguage).filter(([, m]) => m.anyWarning.n < MIN_LANG_N).map(([l, m]) => `${l} (n=${m.anyWarning.n})`)
  if (thin.length) L.push('', `**Insufficient examples** (fewer than ${MIN_LANG_N} recordings) for: ${thin.join(', ')}. Do not draw per-language conclusions for these.`)
  L.push('', '## Final level by fraud type / topic', '', '| type | n | high | caution | none |', '|---|---|---|---|---|')
  for (const [t, e] of Object.entries(r.byFraudType).sort()) L.push(`| ${t} | ${e.n} | ${e.high} | ${e.caution} | ${e.none} |`)
  L.push('', '## Event level', '')
  if (!r.eventLevel) L.push('No sample in this set has turn-level references; event-level metrics not computed.')
  else {
    const e = r.eventLevel
    L.push(`An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: ${e.samples}.`, '')
    L.push(`- event recall ${fmtRate(e.matched)}`, `- event precision ${fmtRate(e.precision)} (${e.predEvents} warning events)`, '')
    L.push('| category | recall | precision |', '|---|---|---|')
    for (const [c, m] of Object.entries(e.perCategory)) if (m.recall.n || m.precision.n) L.push(`| ${c} | ${fmtRate(m.recall)} | ${fmtRate(m.precision)} |`)
    const cols = ['none', ...CATEGORIES]
    L.push('', '### Category confusion matrix', '', 'Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).', '')
    L.push(`| expected \\ warned | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`)
    for (const row of cols) if (e.confusion[row]) L.push(`| ${row} | ${cols.map((c) => e.confusion[row][c] ?? 0).join(' | ')} |`)
  }
  L.push('', '## Speech recognition', '')
  if (!r.asr) L.push('No reference transcripts in this set.')
  else {
    L.push('Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.', '', '| language | samples | WER | CER |', '|---|---|---|---|')
    for (const [l, a] of Object.entries(r.asr.perLanguage)) L.push(`| ${l} | ${a.samples} | ${pct(a.wer.rate)} (${a.wer.errors}/${a.wer.length} words) | ${pct(a.cer.rate)} (${a.cer.errors}/${a.cer.length} chars) |`)
  }
  L.push('', '## Diarization', '')
  if (!r.diarization) L.push('No speaker information in these results (diarization off or v1 results); not computed.')
  else {
    const d = r.diarization
    L.push(`Samples with speakers and reference turns: ${d.samples}.`, '', `- word speaker assignment accuracy ${fmtRate(d.wordAccuracy)} (unknown words count as wrong)`, `- unknown attribution rate ${fmtRate(d.unknownWordRate)}`)
    if (d.der) L.push(`- frame DER (10 ms, no collar) ${pct(d.der.value)} over ${(d.der.refFrames / 100).toFixed(0)} s of reference speech`)
    if (d.roleAccuracy) L.push(`- caller/recipient role accuracy on role-labelled segments ${fmtRate(d.roleAccuracy)}`)
  }
  const t = r.timing
  L.push('', '## Processing time', '', `${t.recordings} recordings, ${t.audioSeconds.toFixed(0)} s audio, ${t.wallSeconds.toFixed(0)} s wall (RTF ${t.rtf.toFixed(2)}). Stage totals: ${Object.entries(t.stageSeconds).map(([k, v]) => `${k} ${v.toFixed(1)} s`).join(', ')}. Timings depend on what else used the GPU.`, '')
  return L.join('\n')
}

async function report() {
  const only = setArg()
  const sets = guardSets('report', only, flags())
  await mkdir(REPORTS, { recursive: true })
  let any = false
  for (const set of sets) {
    const rows = await load(set)
    if (!rows?.length) { console.log(`${set}: no results (run \`scripts/evaluate.ts run --set ${set}\` first)`); continue }
    any = true
    const r = await buildReport(set, rows)
    await writeFile(path.join(REPORTS, `${set}.json`), JSON.stringify(r, null, 1))
    await writeFile(path.join(REPORTS, `${set}.md`), markdown(r))
    const a = r.callLevel.anyWarning
    console.log(`${set}: n=${r.n.total} TP=${a.tp} FP=${a.fp} TN=${a.tn} FN=${a.fn} P=${pct(a.precision.value)} R=${pct(a.recall.value)} FPR=${pct(a.falsePositiveRate.value)} → evaluation/reports/${set}.md`)
  }
  if (!any) process.exitCode = 1
}

// ---------------- sweep (validation only) ----------------

type Overrides = { global: Record<string, number>; perCategory: Record<string, Record<string, number>> }

function parseKV(spec: string): [string[], number[]] {
  const [k, v] = spec.split('=')
  if (!k || v === undefined) throw new Error(`bad threshold "${spec}", expected key=value or category.key=value`)
  const vals = v.split(',').map(Number)
  if (vals.some(Number.isNaN)) throw new Error(`bad number in "${spec}"`)
  return [k.split('.'), vals]
}

function applyKV(o: Overrides, key: string[], v: number) {
  if (key.length === 1) o.global[key[0]] = v
  else if (key.length === 2 && (CATEGORIES as readonly string[]).includes(key[0])) (o.perCategory[key[0]] ??= {})[key[1]] = v
  else throw new Error(`unknown threshold key ${key.join('.')}`)
}

async function sweep() {
  const set = setArg() ?? 'validation'
  guardSets('sweep', set, flags())
  if (set !== 'validation') throw new Error(`sweep is restricted to the validation set (got --set ${set})`)
  const rows = await load('validation')
  if (!rows?.length) throw new Error('no validation results: run `scripts/evaluate.ts run --set validation` first')
  // Loaded lazily so `report` keeps working while the engine is being changed.
  const { assessRecording, DEFAULT_THRESHOLDS } = await import('../src/engine/fusion')
  const { LOCALES } = await import('../src/i18n')
  const { localeForTranscript } = await import('../server/detection/risk-engine')

  const base: Overrides = { global: {}, perCategory: {} }
  for (const s of argValues('--th')) { const [k, [v]] = parseKV(s); applyKV(base, k, v) }
  const grid = argValues('--grid').map(parseKV)
  let combos: Overrides[] = [base]
  for (const [k, vals] of grid) combos = combos.flatMap((c) => vals.map((v) => { const n = structuredClone(c); applyKV(n, k, v); return n }))

  console.log(`Validation set: ${rows.length} recordings, ${combos.length} threshold combination(s)`)
  const lines: { label: string; any: CallMetrics; high: CallMetrics }[] = []
  for (const o of combos) {
    const th = { ...DEFAULT_THRESHOLDS, ...o.global, ...(Object.keys(o.perCategory).length ? { perCategory: o.perCategory } : {}) }
    const level = (r: Row) => {
      const res = r.result
      const lang = localeForTranscript(res.transcript.segments)
      // Extra v2 fields are passed through for an engine that reads them; an older engine ignores them.
      const input = { segments: res.transcript.segments, windows: res.windows ?? [], segmentScores: res.segmentScores ?? {}, segmentIntents: res.segmentIntents, speakers: res.speakers, locale: LOCALES[lang], english: LOCALES.en, thresholds: th }
      return assessRecording(input as Parameters<typeof assessRecording>[0]).final.level
    }
    const levels = rows.map((r) => ({ r, l: level(r) }))
    const any = callMetrics(levels.map(({ r, l }) => ({ id: r.sample.id, fraud: r.sample.label === 'fraud', flagged: l !== 'none' })))
    const high = callMetrics(levels.map(({ r, l }) => ({ id: r.sample.id, fraud: r.sample.label === 'fraud', flagged: l === 'high' })))
    const label = [...Object.entries(o.global).map(([k, v]) => `${k}=${v}`), ...Object.entries(o.perCategory).flatMap(([c, kv]) => Object.entries(kv).map(([k, v]) => `${c}.${k}=${v}`))].join(' ') || 'defaults'
    lines.push({ label, any, high })
    console.log(`${label.padEnd(48)} any: P=${pct(any.precision.value)} R=${pct(any.recall.value)} FP=${any.fp}/${any.fp + any.tn} FN=${any.fn}/${any.fn + any.tp} | high: R=${pct(high.recall.value)} FP=${high.fp}/${high.fp + high.tn}`)
  }
  await mkdir(REPORTS, { recursive: true })
  await writeFile(path.join(REPORTS, 'validation-sweep.json'), JSON.stringify(lines.map((l) => ({ thresholds: l.label, anyWarning: l.any, highOnly: l.high })), null, 1))
}

const SET_NOTE: Record<SetName, string> = {
  regression: 'Regression/development set: every recording was inspected during development. These numbers are **not** a fresh holdout.',
  validation: 'Dev validation set: used for tuning thresholds and policy. Not a holdout.',
  'dev-test': 'Dev-test (EXPOSED): the v2 held-out set. Its results were inspected after v2 and it is now diagnostic data only, **not** an untouched test set.',
  'holdout-2.1': 'Holdout-2.1 (final): authored fresh for v2.1 and run once with frozen code. Never used for tuning.',
  'holdout-next': 'Holdout-next: reserved for the next release. If you are reading this, the holdout has been consumed.',
}

const cmd = process.argv[2] ?? 'report'
const fn = ({ run, sweep, report } as Record<string, () => Promise<void>>)[cmd]
if (!fn) throw new Error(`unknown command ${cmd}: use run, report or sweep`)
await fn()
