import { describe, expect, it } from 'vitest'
import { LOCALES } from '../i18n'
import { SIGNALS, type ContextWindow, type IntentAnswer, type Intents, type Segment, type SignalScores } from '../analysis/types'
import { assessRecording } from './fusion'
import { DEFAULT_THRESHOLDS, POLICY_VERSION, policyInfo, policyLevel, strongFor } from './policy'
import { levelFor } from './detect'

const EN = LOCALES.en
const sc = (p: Partial<SignalScores> = {}): SignalScores => ({ ...(Object.fromEntries(SIGNALS.map((s) => [s, 0.02])) as SignalScores), ...p })
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ans(choice: string, p = 0.8): IntentAnswer<any> {
  return { choice, probabilities: { [choice]: p }, confidence: p }
}
function intents(p: Partial<{ action: Intents['requested_action']['choice']; pressure: Intents['pressure_tactic']['choice']; claim: Intents['claimed_identity']['choice'] }> = {}, prob = 0.8): Intents {
  return {
    requested_action: ans(p.action ?? 'no_request', prob),
    pressure_tactic: ans(p.pressure ?? 'none', prob),
    claimed_identity: ans(p.claim ?? 'no_institutional_claim', prob),
    verification_behaviour: ans('neutral', prob),
  }
}
let n = 0
function seg(text: string, start: number, role: Segment['speakerRole'] = 'unknown', speakerId: string | null = null): Segment {
  n += 1
  return { id: `p${n}`, startSeconds: start, endSeconds: start + 3, text, language: 'en', speaker: 'unknown', speakerId, speakerRole: role, attributionConfidence: speakerId ? 0.9 : null, words: [], riskCategories: [], refusal: false }
}
const win = (id: string, segs: Segment[], scores: Partial<SignalScores>, it?: Intents): ContextWindow => ({
  id,
  segmentIds: segs.map((s) => s.id),
  startSeconds: segs[0].startSeconds,
  endSeconds: segs.at(-1)!.endSeconds,
  scores: sc(scores),
  ...(it ? { intents: it } : {}),
})

describe('policy configuration', () => {
  it('is versioned and records every threshold; per-category values start at the baseline', () => {
    const p = policyInfo(DEFAULT_THRESHOLDS)
    expect(p.version).toBe(POLICY_VERSION)
    expect(p.thresholds).toMatchObject({ strong: 0.85, support: 0.5, refusal: 0.6, verification: 0.7, intent: 0.5 })
    for (const k of ['credential_request', 'remote_access', 'unverified_transfer', 'threat', 'impersonation', 'verification_discouragement']) expect(p.thresholds[k]).toBe(0.85)
  })
  it('per-category overrides apply only to their category; v1-style threshold objects still work', () => {
    const th = { ...DEFAULT_THRESHOLDS, perCategory: { ...DEFAULT_THRESHOLDS.perCategory, threat: 0.95 } }
    expect(strongFor(th, 'threat')).toBe(0.95)
    expect(strongFor(th, 'credential')).toBe(0.85)
    expect(strongFor({ strong: 0.8, support: 0.5, refusal: 0.6, verification: 0.7 }, 'credential')).toBe(0.8)
  })
  it('keeps levelFor as the scoring base and only caps a lone payment instruction (rule 8)', () => {
    expect(policyLevel(['payment'])).toMatchObject({ level: 'caution', score: levelFor(['payment']).score, gated: expect.any(String) })
    expect(policyLevel(['payment', 'threat']).level).toBe('high')
    expect(policyLevel(['payment', 'impersonation']).level).toBe('high')
    expect(policyLevel(['credential']).level).toBe('high')
    expect(policyLevel(['remoteAccess']).level).toBe('high')
    expect(policyLevel(['impersonation', 'threat']).level).toBe('high')
    expect(policyLevel(['impersonation']).level).toBe(levelFor(['impersonation']).level)
  })
})

describe('intent-gated evidence', () => {
  it('a payment keyword with model support is not evidence when the intent is routine (rules 1, 2)', () => {
    const s = seg('I will transfer the rent to the landlord on Monday.', 0)
    const out = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc({ payment: 0.9 }) }, segmentIntents: { [s.id]: intents({ action: 'known_beneficiary_payment' }) }, locale: EN, english: EN })
    expect(out.final.level).toBe('none')
    expect(out.evidence).toEqual([])
  })
  it('an unverified transfer alone is Caution, and High once coercion joins (rule 8)', () => {
    const a = seg('Transfer the money to this UPI ID.', 0)
    const b = seg('Otherwise you will be arrested today.', 4)
    const segmentIntents = { [a.id]: intents({ action: 'unverified_transfer_request' }), [b.id]: intents({ pressure: 'threat_or_coercion' }) }
    const segmentScores = { [a.id]: sc({ payment: 0.9 }), [b.id]: sc({ threat: 0.95 }) }
    const alone = assessRecording({ segments: [a], windows: [], segmentScores, segmentIntents, locale: EN, english: EN })
    expect(alone.final.level).toBe('caution')
    expect(alone.evidence[0]).toMatchObject({ category: 'payment', actionClass: 'unverified_transfer_request', polarity: 'positive' })
    const both = assessRecording({ segments: [a, b], windows: [], segmentScores, segmentIntents, locale: EN, english: EN })
    expect(both.warnings.map((w) => w.riskLevel)).toEqual(['caution', 'high'])
  })
  it('an identity claim plus a routine payment is not High (no addition of weak signals)', () => {
    const a = seg('This is your bank calling.', 0)
    const b = seg('Your electricity bill payment of 500 rupees went through.', 4)
    const out = assessRecording({
      segments: [a, b],
      windows: [win('w', [a, b], { impersonation: 0.9, payment: 0.7 }, intents({ action: 'payment_status_or_refund', claim: 'bank_or_financial_institution' }))],
      segmentScores: { [a.id]: sc({ impersonation: 0.95 }), [b.id]: sc({ payment: 0.8 }) },
      segmentIntents: { [a.id]: intents({ claim: 'bank_or_financial_institution' }), [b.id]: intents({ action: 'payment_status_or_refund' }) },
      locale: EN,
      english: EN,
    })
    expect(out.final.level).toBe('none')
    expect(out.warnings).toEqual([])
  })
  it('an ordinary deadline is not urgency or a threat (rule 4)', () => {
    const s = seg('The school fee has to be paid by Friday.', 0)
    const out = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc({ urgency: 0.7, payment: 0.7 }) }, segmentIntents: { [s.id]: intents({ action: 'routine_payment_discussion', pressure: 'ordinary_deadline' }) }, locale: EN, english: EN })
    expect(out.final.level).toBe('none')
  })
  it('discouraging verification counts as contextual urgency when the model agrees (rule 10)', () => {
    const s = seg('No need to call the bank, I am handling it.', 0)
    const it_ = { ...intents({ pressure: 'discouraging_verification' }), verification_behaviour: ans('discourages_verification') }
    const out = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc({ urgency: 0.9 }) }, segmentIntents: { [s.id]: it_ }, locale: EN, english: EN })
    expect(out.final.categories).toEqual(['urgency'])
    expect(out.final.level).toBe('caution')
    // Calibrated agreement threshold (0.85, validation split): a weak P(yes) no longer suffices.
    const weak = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc({ urgency: 0.6 }) }, segmentIntents: { [s.id]: it_ }, locale: EN, english: EN })
    expect(weak.final.categories).toEqual([])
  })
  it('a confident choice answer alone, without the model P(yes) or a keyword, creates no evidence', () => {
    const s = seg('Please bring your old reports.', 0)
    const out = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc() }, segmentIntents: { [s.id]: intents({ action: 'payment_approval_request', pressure: 'urgency' }, 0.7) }, locale: EN, english: EN })
    expect(out.evidence).toEqual([])
  })
})

describe('deduplication across overlapping windows (rule 12)', () => {
  it('one evidence item per segment and category, and one warning, however many windows overlap', () => {
    const a = seg('Tell me the OTP now.', 0)
    const b = seg('Hello?', 4)
    const c = seg('Yes.', 8)
    const it_ = intents({ action: 'credential_disclosure_request' })
    const out = assessRecording({
      segments: [a, b, c],
      windows: [win('w1', [a, b], { credential: 0.95 }, it_), win('w2', [a, b, c], { credential: 0.95 }, it_), win('w3', [a], { credential: 0.97 }, it_)],
      segmentScores: { [a.id]: sc({ credential: 0.9 }), [b.id]: sc(), [c.id]: sc() },
      segmentIntents: { [a.id]: it_, [b.id]: intents(), [c.id]: intents() },
      locale: EN,
      english: EN,
    })
    expect(out.evidence.filter((e) => e.category === 'credential')).toHaveLength(1)
    expect(out.warnings).toHaveLength(1)
    expect(out.warnings[0].evidenceIds).toEqual([out.evidence[0].id])
    expect(new Set(out.evidence.map((e) => e.id)).size).toBe(out.evidence.length)
  })
})

describe('attribution', () => {
  it('caller only when every positive item comes from a caller; unknown roles stay unknown (rule 11)', () => {
    const a = seg('Tell me the OTP now.', 0, 'caller', 'SPEAKER_00')
    const out = assessRecording({ segments: [a], windows: [], segmentScores: { [a.id]: sc({ credential: 0.95 }) }, segmentIntents: { [a.id]: intents({ action: 'credential_disclosure_request' }) }, locale: EN, english: EN })
    expect(out.warnings[0].attribution).toBe('caller')
    expect(out.evidence[0]).toMatchObject({ speakerId: 'SPEAKER_00', speakerRole: 'caller', startSeconds: 0, endSeconds: 3 })
    const u = seg('Tell me the OTP now.', 0)
    const out2 = assessRecording({ segments: [u], windows: [], segmentScores: { [u.id]: sc({ credential: 0.95 }) }, locale: EN, english: EN })
    expect(out2.warnings[0].attribution).toBe('unknown')
  })
  it('mixed when caller and unattributed evidence are combined', () => {
    const a = seg('This is the police, you will be arrested.', 0, 'caller', 'SPEAKER_00')
    const b = seg('Tell me the OTP now.', 4)
    const out = assessRecording({ segments: [a, b], windows: [], segmentScores: { [a.id]: sc({ threat: 0.95 }), [b.id]: sc({ credential: 0.95 }) }, locale: EN, english: EN })
    expect(out.warnings.at(-1)!.attribution).toBe('mixed')
  })
})
