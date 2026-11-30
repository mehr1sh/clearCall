/**
 * Offline re-scoring of stored v2 evaluation results (datasets/eval/<set>/results.json) with the
 * current engine. Uses the stored transcript segments, speaker roles, Yama scores and intents
 * exactly as the model service returned them; only the rule engine (src/engine) is re-run.
 *
 *   npx tsx evaluation/diagnostics/rescore.ts            # summary counts per set
 *   npx tsx evaluation/diagnostics/rescore.ts --list     # plus one line per changed / flagged case
 *
 * These are DEVELOPMENT numbers: all three sets have been inspected during development.
 */
import { readFileSync, existsSync } from 'node:fs'
import { evaluate } from '../../server/detection/risk-engine'
import type { Lang } from '../../src/i18n/types'

export const SETS = ['regression', 'validation', 'test'] as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = { sample: any; result: any }

export function load(set: string): Row[] {
  const p = `datasets/eval/${set}/results.json`
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Row[]) : []
}

export function rescore(r: Row) {
  const res = r.result
  const hint: Lang | undefined = res.transcript?.language === 'en' ? 'en' : res.transcript?.language === 'hi' ? 'hi' : undefined
  return evaluate(res.transcript.segments, res.windows ?? [], res.segmentScores ?? {}, hint, undefined, res.segmentIntents ?? undefined)
}

export function isScam(r: Row): boolean {
  return r.sample.label !== 'legitimate'
}

function main() {
  const list = process.argv.includes('--list')
  for (const set of SETS) {
    const rows = load(set).filter((r) => r.result && r.result.transcript)
    const c = { legit: 0, legitAny: 0, legitHigh: 0, scam: 0, scamAny: 0, scamHigh: 0, oldLegitAny: 0, oldLegitHigh: 0, oldScamAny: 0, oldScamHigh: 0 }
    for (const r of rows) {
      const out = rescore(r)
      const lvl = out.final.level
      const old = r.result.final?.level ?? 'none'
      if (isScam(r)) {
        c.scam++
        if (lvl !== 'none') c.scamAny++
        if (lvl === 'high') c.scamHigh++
        if (old !== 'none') c.oldScamAny++
        if (old === 'high') c.oldScamHigh++
      } else {
        c.legit++
        if (lvl !== 'none') c.legitAny++
        if (lvl === 'high') c.legitHigh++
        if (old !== 'none') c.oldLegitAny++
        if (old === 'high') c.oldLegitHigh++
      }
      if (list && (lvl !== old || (!isScam(r) && lvl !== 'none') || (isScam(r) && lvl === 'none')))
        console.log(`  ${set.padEnd(10)} ${r.sample.id.padEnd(45)} ${r.sample.label.padEnd(10)} stored=${old.padEnd(7)} now=${lvl.padEnd(7)} ${out.final.categories.join('+')}`)
    }
    console.log(
      `${set.padEnd(10)} legit n=${c.legit} any-warning ${c.oldLegitAny} -> ${c.legitAny}, High ${c.oldLegitHigh} -> ${c.legitHigh} | scam n=${c.scam} recall ${c.oldScamAny} -> ${c.scamAny}, High ${c.oldScamHigh} -> ${c.scamHigh}`,
    )
  }
}

if (process.argv[1]?.endsWith('rescore.ts')) main()
