/**
 * Rule ablation on the exposed sets (development numbers, spec 5): re-scores stored model outputs
 * with all policy 2.1 rules on, with each rule switched off in turn, and with all of them off
 * (= policy 2.0 behaviour). Prints raw counts per set.
 *
 *   npx tsx evaluation/diagnostics/ablate.ts
 */
import { RULES_2_1 } from '../../src/engine/policy'
import { SETS, load, rescore, isScam } from './rescore'

type Key = keyof typeof RULES_2_1
const keys = Object.keys(RULES_2_1) as Key[]

function counts() {
  const out: string[] = []
  const flips: string[] = []
  for (const set of SETS) {
    const c = { l: 0, la: 0, lh: 0, s: 0, sa: 0, sh: 0 }
    for (const r of load(set)) {
      if (!r.result?.transcript) continue
      const lvl = rescore(r).final.level
      if (isScam(r)) { c.s++; if (lvl !== 'none') c.sa++; else flips.push(`FN ${r.sample.id}`); if (lvl === 'high') c.sh++ }
      else { c.l++; if (lvl !== 'none') { c.la++; flips.push(`FP(${lvl}) ${r.sample.id}`) } if (lvl === 'high') c.lh++ }
    }
    out.push(`${set}: legit FP ${c.la}/${c.l} (High ${c.lh}/${c.l}); scam recall ${c.sa}/${c.s} (High ${c.sh}/${c.s})`)
  }
  return { line: out.join(' | '), flips }
}

function setAll(v: boolean) { for (const k of keys) RULES_2_1[k] = v }

setAll(true)
const all = counts()
console.log(`ALL RULES ON      ${all.line}`)
setAll(false)
const none = counts()
console.log(`ALL OFF (2.0)     ${none.line}`)
for (const k of keys) {
  setAll(true)
  RULES_2_1[k] = false
  const r = counts()
  const diff = r.flips.filter((f) => !all.flips.includes(f))
  console.log(`without ${k.padEnd(20)} ${r.line}${diff.length ? `\n     newly wrong: ${diff.join(', ')}` : ''}`)
}
setAll(true)
