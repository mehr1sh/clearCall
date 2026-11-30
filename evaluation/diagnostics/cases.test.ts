/**
 * Permanent regression cases (spec 4.1 / 4.2) on the stored model outputs of the exposed sets.
 * Re-scores the stored Yama outputs with the current engine. Skipped when the gitignored results are
 * not present (fresh clone / CI). These are development cases: the rules were written while looking
 * at them, so passing here is not evidence of generalisation (see ROOT_CAUSES.md).
 */
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { load, rescore } from './rescore'

const have = existsSync('datasets/eval/test/results.json') && existsSync('datasets/eval/regression/results.json') && existsSync('datasets/eval/validation/results.json')

const CASES: [set: string, id: string, expected: 'none' | 'warn' | 'high'][] = [
  ['test', 'legit_en_rent_l02', 'none'],
  ['test', 'legit_hi_insurance_premium_l04', 'none'],
  ['test', 'legit_hi_upi_failure_l06', 'none'],
  ['test', 'legit_hi_official_verification_l08', 'none'],
  ['test', 'legit_hi_otp_refusal_report_l10', 'none'],
  ['validation', 'legit_hinglish_otp_received_not_shared_l09', 'none'],
  ['validation', 'legit_en_bank_transaction_l05', 'none'],
  ['regression', 'en_identity_theft_00001', 'high'],
  ['regression', 'en_investment_00002', 'warn'],
]

describe.skipIf(!have)('stored exposed-set cases', () => {
  for (const [set, id, expected] of CASES) {
    it(`${id} → ${expected}`, () => {
      const row = load(set).find((r) => r.sample.id === id)
      expect(row, id).toBeTruthy()
      const lvl = rescore(row!).final.level
      if (expected === 'none') expect(lvl).toBe('none')
      else if (expected === 'high') expect(lvl).toBe('high')
      else expect(lvl).not.toBe('none')
    })
  }
  it('no scam in any exposed set is missed and no legitimate call is High', () => {
    for (const set of ['regression', 'validation', 'test']) {
      for (const r of load(set)) {
        if (!r.result?.transcript) continue
        const lvl = rescore(r).final.level
        if (r.sample.label !== 'legitimate') expect(lvl, r.sample.id).not.toBe('none')
        else expect(lvl, r.sample.id).not.toBe('high')
      }
    }
  })
})
