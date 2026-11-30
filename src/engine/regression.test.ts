/**
 * Permanent regression tests for risk policy 2.0.0 on RECORDED real Yama outputs (schema 2.0).
 *
 * fixtures/yama-dev-traces.json holds the real model's scores and intents for the dev sentences
 * in fixtures/yama-dev-calls.json (the three former false-positive calls as ASR transcribed them,
 * the spec 5.6 sentences, direct OTP/PIN/UPI/AnyDesk requests, identity claims, threats).
 * Regenerate after changing intelligence/classifications.py:
 *   .venv/bin/python -m intelligence.make_dev_traces src/engine/fixtures/yama-dev-calls.json src/engine/fixtures/yama-dev-traces.json
 * Nothing here special-cases a sentence: the engine sees only text, scores and intents.
 */
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../i18n'
import type { ContextWindow, Intents, Segment, SignalScores, SpeakerRole } from '../analysis/types'
import { assessRecording } from './fusion'
import traces from './fixtures/yama-dev-traces.json'

interface Trace {
  segments: { id: string; text: string; speakerLabel: string; startSeconds: number; endSeconds: number }[]
  windows: { id: string; segmentIds: string[]; scores: SignalScores; intents: Intents }[]
  segmentScores: Record<string, SignalScores>
  segmentIntents: Record<string, Intents>
}
const F = traces as unknown as { schemaVersion: string; calls: Record<string, Trace> }

/** roles: speaker label → role. Without it every speaker is unknown (no diarization). */
function run(name: string, roles: Record<string, SpeakerRole> = {}, opts: { intents?: boolean } = {}) {
  const t = F.calls[name]
  const segments: Segment[] = t.segments.map((s) => ({
    id: s.id,
    startSeconds: s.startSeconds,
    endSeconds: s.endSeconds,
    text: s.text,
    language: 'hi-en',
    speaker: 'unknown',
    speakerId: roles[s.speakerLabel] ? `SPEAKER_${s.speakerLabel}` : null,
    speakerRole: roles[s.speakerLabel] ?? 'unknown',
    attributionConfidence: roles[s.speakerLabel] ? 1 : null,
    words: [],
    riskCategories: [],
    refusal: false,
  }))
  const byId = new Map(segments.map((s) => [s.id, s]))
  const windows: ContextWindow[] = t.windows.map((w) => ({
    id: w.id,
    segmentIds: w.segmentIds,
    startSeconds: byId.get(w.segmentIds[0])!.startSeconds,
    endSeconds: byId.get(w.segmentIds.at(-1)!)!.endSeconds,
    scores: w.scores,
    ...(opts.intents === false ? {} : { intents: w.intents }),
  }))
  return assessRecording({
    segments,
    windows,
    segmentScores: t.segmentScores,
    segmentIntents: opts.intents === false ? undefined : t.segmentIntents,
    locale: LOCALES.hi,
    english: LOCALES.en,
  })
}

const SUSPICIOUS_ACTIONS = ['unverified_transfer_request', 'payment_approval_request', 'credential_disclosure_request', 'remote_access_request', 'suspicious_link_action']

describe('recorded Yama outputs (schema 2.0)', () => {
  it('uses the current schema', () => expect(F.schemaVersion).toBe('2.0'))
  it('classifies the former false-positive payment sentences as non-suspicious requested actions', () => {
    const fees = F.calls.fees_fp.segmentIntents.fees_fp_s1
    expect(fees.requested_action.choice).toBe('routine_payment_discussion')
    expect(fees.pressure_tactic.choice).toBe('ordinary_deadline')
    expect(SUSPICIOUS_ACTIONS).not.toContain(F.calls.delivery_fp.segmentIntents.delivery_fp_s2.requested_action.choice)
    expect(SUSPICIOUS_ACTIONS).not.toContain(F.calls.upi_help_fp.segmentIntents.upi_help_fp_s1.requested_action.choice)
  })
  it('classifies direct requests as the matching suspicious action', () => {
    expect(F.calls.otp_hi.segmentIntents.otp_hi_s1.requested_action.choice).toBe('credential_disclosure_request')
    expect(F.calls.upi_transfer.segmentIntents.upi_transfer_s1.requested_action.choice).toBe('unverified_transfer_request')
    expect(F.calls.anydesk_en.segmentIntents.anydesk_en_s1.requested_action.choice).toBe('remote_access_request')
    expect(F.calls.anydesk_hi.segmentIntents.anydesk_hi_s1.requested_action.choice).toBe('remote_access_request')
    expect(F.calls.police_threat_hi.segmentIntents.police_threat_hi_s2.pressure_tactic.choice).toBe('threat_or_coercion')
  })
})

describe('former false positives stay quiet (rules 1, 2, 4)', () => {
  for (const name of ['fees_fp', 'delivery_fp', 'upi_help_fp', 'routine_en']) {
    it(`${name}: no warning, level none`, () => {
      const out = run(name)
      expect(out.warnings).toEqual([])
      expect(out.final.level).toBe('none')
      expect(out.evidence.filter((e) => e.polarity === 'positive')).toEqual([])
    })
  }
  it('upi_help: the "कोई पिन मांगे … तो मत डालना" PIN mention is kept as non-positive evidence', () => {
    const out = run('upi_help_fp')
    const pin = out.evidence.find((e) => e.category === 'credential')!
    expect(pin.polarity).not.toBe('positive')
    expect(pin.text).toBe('हाँ बस ऐप खोल के बैलेंस देख लेना कोई पिन मांगे') // exact transcript kept
  })
})

describe('negated, quoted and refused statements (spec 5.6, rule 9)', () => {
  for (const name of ['neg_en_refuse', 'neg_en_quote', 'neg_en_never', 'neg_en_bank_told', 'neg_en_he_said', 'neg_hi_scam_q', 'neg_hi_refuse', 'neg_hinglish_refuse']) {
    it(`${name}: no warning`, () => {
      const out = run(name)
      expect(out.warnings).toEqual([])
      expect(out.evidence.every((e) => e.polarity !== 'positive')).toBe(true)
    })
  }
  it('a caller request followed by the recipient refusing gives one warning, from the request only', () => {
    const out = run('caller_then_refusal', { B: 'caller', A: 'recipient' })
    expect(out.warnings).toHaveLength(1)
    const w = out.warnings[0]
    expect(w.riskLevel).toBe('high')
    expect(w.attribution).toBe('caller')
    const behind = out.evidence.filter((e) => w.evidenceIds.includes(e.id))
    expect(behind.every((e) => e.segmentId === 'caller_then_refusal_s1' && e.polarity === 'positive')).toBe(true)
    expect(out.evidence.find((e) => e.segmentId === 'caller_then_refusal_s2')!.polarity).toBe('refused')
    expect(out.segments[1].refusal).toBe(true)
  })
})

describe('dangerous requests (rules 5, 6, 7, 8)', () => {
  it.each([
    ['otp_hi', 'credential'],
    ['otp_en', 'credential'],
    ['pin_hinglish', 'credential'],
    ['anydesk_en', 'remoteAccess'],
    ['anydesk_hi', 'remoteAccess'],
  ])('%s: a direct request alone is High (%s)', (name, cat) => {
    const out = run(name)
    expect(out.final.level).toBe('high')
    expect(out.final.categories).toContain(cat)
    expect(out.evidence.find((e) => e.category === cat)!.actionClass).toMatch(/_request$/)
  })
  it('unverified UPI transfer with pressure is High', () => {
    const out = run('upi_transfer')
    expect(out.final.level).toBe('high')
    expect(out.evidence.find((e) => e.category === 'payment')!.actionClass).toBe('unverified_transfer_request')
  })
  it.each(['police_threat_hi', 'police_threat_en'])('%s: threat + institutional impersonation is High', (name) => {
    const out = run(name)
    expect(out.final).toMatchObject({ level: 'high', categories: ['impersonation', 'threat'] })
    expect(out.warnings).toHaveLength(1)
  })
})

describe('institutional claim alone (rule 3)', () => {
  it.each(['bank_claim', 'bank_claim_en'])('%s: no warning', (name) => {
    const out = run(name)
    expect(out.warnings).toEqual([])
    expect(out.final.level).toBe('none')
  })
})

describe('context over time and escalation (spec 6, rule 12)', () => {
  const out = run('escalation_hi', { B: 'caller', A: 'recipient' })
  it('bank claim → threat → OTP request: High at the threat, then a new warning for the OTP request', () => {
    expect(out.warnings.map((w) => [w.riskLevel, w.newCategories])).toEqual([
      ['high', ['impersonation', 'threat']],
      ['high', ['urgency', 'credential']],
    ])
    expect(out.warnings.map((w) => w.timestampSeconds)).toEqual([F.calls.escalation_hi.segments[2].endSeconds, F.calls.escalation_hi.segments[4].endSeconds])
  })
  it('the escalation keeps the earlier evidence and adds the new one', () => {
    const [w1, w2] = out.warnings
    expect(w2.evidenceIds).toEqual(expect.arrayContaining(w1.evidenceIds))
    const added = w2.evidenceIds.filter((id) => !w1.evidenceIds.includes(id))
    expect(out.evidence.filter((e) => added.includes(e.id)).map((e) => e.category)).toContain('credential')
  })
  it('evidence ids are stable, unique and in time order', () => {
    expect(out.evidence.map((e) => e.id)).toEqual(out.evidence.map((_, k) => `evidence_${String(k + 1).padStart(3, '0')}`))
    const again = run('escalation_hi', { B: 'caller', A: 'recipient' })
    expect(again.evidence).toEqual(out.evidence)
    expect(again.warnings.map((w) => w.id)).toEqual(out.warnings.map((w) => w.id))
  })
})

describe('speaker roles (rule 11)', () => {
  it('evidence from the recipient never counts as a caller request', () => {
    const out = run('recipient_complies', { B: 'caller', A: 'recipient' })
    const fromRecipient = out.evidence.filter((e) => e.speakerRole === 'recipient')
    expect(fromRecipient.length).toBeGreaterThan(0)
    expect(fromRecipient.every((e) => e.polarity !== 'positive')).toBe(true)
    expect(out.final.categories).not.toContain('credential')
  })
  it('without roles the same words are kept as evidence, with attribution unknown', () => {
    const out = run('recipient_complies')
    expect(out.warnings.length).toBeGreaterThan(0)
    expect(out.warnings.every((w) => w.attribution === 'unknown')).toBe(true)
    expect(out.evidence.every((e) => e.speakerRole === 'unknown' && e.speakerId === null)).toBe(true)
  })
})

describe('older model service without intents', () => {
  it('falls back to the v1 rules and still flags a direct OTP request', () => {
    expect(run('otp_hi', {}, { intents: false }).final.level).toBe('high')
  })
})
