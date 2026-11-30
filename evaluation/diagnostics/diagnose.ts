/**
 * Per-case diagnostic records for detection errors (spec 4.1 / 4.2).
 *
 *   npx tsx evaluation/diagnostics/diagnose.ts [id ...]     # default: the known error cases
 *   npx tsx evaluation/diagnostics/diagnose.ts --all-errors # every FP / FN under the current engine
 *
 * Writes datasets/eval/diagnostics/<id>.json (gitignored: contains transcripts) with: audio sha256,
 * language, reference turns, ASR segments with speaker attribution, raw Yama scores and intents per
 * segment and window, evidence (polarity, source), thresholds, final level and warnings, both as
 * stored by the v2 run and as re-scored by the current engine. For scams that v1 detected it adds a
 * v1-vs-v2 comparison (v1 scores per segment, v1 final). Prints one compact line per case.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { SETS, load, rescore, isScam, type Row } from './rescore'
import { DEFAULT_THRESHOLDS, policyInfo } from '../../src/engine/policy'
import { polarityOf } from '../../src/engine/polarity'

export const KNOWN_CASES = [
  'legit_en_rent_l02',
  'legit_hi_insurance_premium_l04',
  'legit_hi_upi_failure_l06',
  'legit_hi_official_verification_l08',
  'legit_hi_otp_refusal_report_l10',
  'legit_hinglish_otp_received_not_shared_l09',
  'legit_en_bank_transaction_l05',
  'en_identity_theft_00001',
  'en_investment_00002',
]

const OUT = 'datasets/eval/diagnostics'

function reference(sample: Row['sample']): unknown {
  const ref: string | undefined = sample.reference
  if (!ref) return null
  for (const p of [ref, `datasets/${ref}`]) if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'))
  return null
}

function v1Row(set: string, id: string): Row | null {
  const p = `datasets/eval/v1/${set}.results.json`
  if (!existsSync(p)) return null
  return (JSON.parse(readFileSync(p, 'utf8')) as Row[]).find((r) => r.sample.id === id) ?? null
}

const r3 = (x: unknown) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)
const top = (o: Record<string, number> | undefined, k = 3) =>
  Object.fromEntries(Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]).slice(0, k).map(([a, b]) => [a, r3(b)]))
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const intentsView = (it: any) =>
  it ? Object.fromEntries(Object.entries(it).map(([axis, a]: [string, any]) => [axis, { choice: a.choice, p: r3(a.probabilities?.[a.choice] ?? a.confidence), top: top(a.probabilities) }])) : null

export function diagnose(set: string, r: Row) {
  const res = r.result
  const now = rescore(r)
  const segs = res.transcript.segments as { id: string; text: string; startSeconds: number; endSeconds: number; speakerId?: string; speakerRole?: string; attributionConfidence?: number }[]
  const record: Record<string, unknown> = {
    id: r.sample.id,
    set,
    label: r.sample.label,
    fraudType: r.sample.fraudType ?? null,
    language: r.sample.language,
    sha256: res.source?.sha256 ?? (existsSync(`datasets/${r.sample.file}`) ? createHash('sha256').update(readFileSync(`datasets/${r.sample.file}`)).digest('hex') : null),
    asrLanguage: res.transcript.language,
    reference: reference(r.sample),
    diarization: res.diarization ?? null,
    speakers: res.speakers ?? null,
    segments: segs.map((s) => ({
      id: s.id,
      start: s.startSeconds,
      end: s.endSeconds,
      text: s.text,
      speakerId: s.speakerId ?? null,
      speakerRole: s.speakerRole ?? 'unknown',
      attributionConfidence: s.attributionConfidence ?? null,
      polarity: polarityOf(s.text),
      yamaScores: Object.fromEntries(Object.entries(res.segmentScores?.[s.id] ?? {}).map(([k, v]) => [k, r3(v)])),
      yamaIntents: intentsView(res.segmentIntents?.[s.id]),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    windows: (res.windows ?? []).map((w: any) => ({ id: w.id, segmentIds: w.segmentIds, scores: Object.fromEntries(Object.entries(w.scores ?? {}).map(([k, v]) => [k, r3(v)])), intents: intentsView(w.intents) })),
    stored: { policy: res.policy, final: res.final, warnings: res.warnings, evidence: res.evidence },
    current: { policy: policyInfo(DEFAULT_THRESHOLDS), final: now.final, warnings: now.warnings, evidence: now.evidence },
  }
  const v1 = isScam(r) ? v1Row(set, r.sample.id) : null
  if (v1) {
    record.v1 = {
      final: v1.result.final,
      warnings: v1.result.warnings,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      segments: v1.result.transcript.segments.map((s: any) => ({ id: s.id, text: s.text, riskCategories: s.riskCategories, scores: Object.fromEntries(Object.entries(v1.result.segmentScores?.[s.id] ?? {}).map(([k, v]) => [k, r3(v)])) })),
      sameTranscript: v1.result.transcript.text === res.transcript.text,
    }
  }
  return { record, now }
}

function main() {
  const args = process.argv.slice(2)
  const allErrors = args.includes('--all-errors')
  const ids = new Set(args.filter((a) => !a.startsWith('--')))
  if (!ids.size && !allErrors) KNOWN_CASES.forEach((i) => ids.add(i))
  mkdirSync(OUT, { recursive: true })
  for (const set of SETS) {
    for (const r of load(set)) {
      if (!r.result?.transcript) continue
      let want = ids.has(r.sample.id)
      if (allErrors && !want) {
        const lvl = rescore(r).final.level
        want = isScam(r) ? lvl === 'none' : lvl !== 'none'
      }
      if (!want) continue
      const { record, now } = diagnose(set, r)
      writeFileSync(`${OUT}/${r.sample.id}.json`, JSON.stringify(record, null, 1))
      const stored = r.result.final?.level ?? 'none'
      console.log(`${set.padEnd(10)} ${r.sample.id.padEnd(44)} stored=${stored.padEnd(7)} now=${now.final.level.padEnd(7)} ${now.final.categories.join('+') || '-'}`)
    }
  }
}

if (process.argv[1]?.endsWith('diagnose.ts')) main()
