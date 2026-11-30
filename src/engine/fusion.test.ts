import { describe, expect, it } from 'vitest'
import { LOCALES } from '../i18n'
import { SIGNALS, type ContextWindow, type Segment, type SignalScores } from '../analysis/types'
import { assessRecording, DEFAULT_THRESHOLDS, isNegated, segmentEvidence, warningId } from './fusion'
import { guidanceFor } from './guidance'
import { levelAt, warningsHeard } from '../analysis/playback'

const EN = LOCALES.en
const HI = LOCALES.hi
const zero = (): SignalScores => Object.fromEntries(SIGNALS.map((s) => [s, 0.02])) as SignalScores
const sc = (p: Partial<SignalScores>): SignalScores => ({ ...zero(), ...p })

let n = 0
function seg(text: string, start: number, end = start + 3): Segment {
  n += 1
  return { id: `s${n}`, startSeconds: start, endSeconds: end, text, language: 'en', speaker: 'unknown', speakerId: null, speakerRole: 'unknown', attributionConfidence: null, words: [], riskCategories: [], refusal: false }
}
function win(id: string, segs: Segment[], scores: Partial<SignalScores>): ContextWindow {
  return { id, segmentIds: segs.map((s) => s.id), startSeconds: segs[0].startSeconds, endSeconds: segs[segs.length - 1].endSeconds, scores: sc(scores) }
}

describe('negation and refusal', () => {
  it('detects refusals in English, Hinglish and Hindi', () => {
    expect(isNegated('I will never share my OTP with anyone')).toBe(true)
    expect(isNegated("I won't give you my PIN")).toBe(true)
    expect(isNegated('Main OTP nahi dunga')).toBe(true)
    expect(isNegated('मैं अपना ओटीपी नहीं बताऊँगा')).toBe(true)
    expect(isNegated('Please tell me the OTP you just received')).toBe(false)
  })

  it('does not flag the listener refusing to share an OTP', () => {
    const s = seg('I will never share my OTP with you.', 0)
    const r = segmentEvidence(s, sc({ credential: 0.9, refusal: 0.95 }), {}, EN, EN, DEFAULT_THRESHOLDS)
    expect(r.refusal).toBe(true)
    expect(r.evidence).toEqual([])
  })

  it('flags the caller request but not the reply in the same window', () => {
    const ask = seg('Tell me the OTP you have just received.', 0)
    const no = seg('No, I will not share my OTP.', 4)
    const out = assessRecording({
      segments: [ask, no],
      windows: [win('w1', [ask, no], { credential: 0.95 })],
      segmentScores: { [ask.id]: sc({ credential: 0.97 }), [no.id]: sc({ credential: 0.6, refusal: 0.9 }) },
      locale: EN,
      english: EN,
    })
    expect(out.warnings).toHaveLength(1)
    expect(out.warnings[0].evidence[0].segmentId).toBe(ask.id)
    expect(out.segments.find((x) => x.id === no.id)!.riskCategories).toEqual([])
    expect(out.segments.find((x) => x.id === no.id)!.refusal).toBe(true)
  })
})

describe('combining keyword and model evidence', () => {
  it('does not flag a keyword the model does not support (mentioning a bank or OTP is not a scam)', () => {
    const s = seg('The bank said they will never ask for your OTP.', 0)
    const r = segmentEvidence(s, sc({ credential: 0.1, verification: 0.9 }), { credential: 0.2 }, EN, EN, DEFAULT_THRESHOLDS)
    expect(r.evidence).toEqual([])
  })

  it('accepts keyword + model support and labels the source', () => {
    const s = seg('Share the OTP now.', 0)
    const r = segmentEvidence(s, sc({ credential: 0.7 }), {}, EN, EN, DEFAULT_THRESHOLDS)
    expect(r.evidence.map((e) => [e.category, e.source])).toContainEqual(['credential', 'keyword+model'])
  })

  it('accepts a strong model score without a keyword (paraphrase in Hindi)', () => {
    const s = seg('जो छह अंकों का नंबर आया है वो मुझे पढ़कर सुनाइए', 0)
    const r = segmentEvidence(s, sc({ credential: 0.93 }), {}, HI, EN, DEFAULT_THRESHOLDS)
    expect(r.evidence[0]).toMatchObject({ category: 'credential', source: 'model' })
  })

  it('uses window context when the segment alone is weaker', () => {
    const s = seg('Do it within ten minutes.', 0)
    const r = segmentEvidence(s, sc({ urgency: 0.55 }), { urgency: 0.92 }, EN, EN, DEFAULT_THRESHOLDS)
    expect(r.evidence.map((e) => e.category)).toContain('urgency')
  })
})

describe('chronological accumulation and deduplication', () => {
  const a = seg('This is Inspector Sharma from Cyber Crime police.', 0)
  const b = seg('Your account will be blocked and you will be arrested.', 5)
  const c = seg('Again, I am a police officer, this is serious.', 10)
  const d = seg('Install AnyDesk so I can fix it.', 15)
  const segmentScores = {
    [a.id]: sc({ impersonation: 0.95 }),
    [b.id]: sc({ threat: 0.96 }),
    [c.id]: sc({ impersonation: 0.94 }),
    [d.id]: sc({ remoteAccess: 0.97 }),
  }
  const out = assessRecording({ segments: [d, c, b, a], windows: [win('w1', [a, b, c, d], { impersonation: 0.9, threat: 0.9 })], segmentScores, locale: EN, english: EN })

  it('holds a lone institutional claim, escalates when a threat joins it, then announces a new unsafe action', () => {
    expect(out.warnings.map((w) => [w.riskLevel, w.newCategories])).toEqual([
      ['high', ['impersonation', 'threat']],
      ['high', ['remoteAccess']],
    ])
    // The held claim keeps its original evidence sentence.
    expect(out.warnings[0].evidence.find((e) => e.category === 'impersonation')!.segmentId).toBe(a.id)
  })
  it('gives no warning for an institutional claim alone (e.g. a genuine bank)', () => {
    const only = assessRecording({ segments: [a], windows: [], segmentScores: { [a.id]: sc({ impersonation: 0.95 }) }, locale: EN, english: EN })
    expect(only.warnings).toEqual([])
    expect(only.final.level).toBe('none')
  })
  it('does not repeat a warning for repeated evidence', () => {
    expect(out.warnings.some((w) => w.newCategories.includes('impersonation') && w.timestampSeconds === c.endSeconds)).toBe(false)
  })
  it('times each warning at the end of the evidence segment, in order', () => {
    expect(out.warnings.map((w) => w.timestampSeconds)).toEqual([b.endSeconds, d.endSeconds])
  })
  it('gives stable warning ids', () => {
    expect(out.warnings[0].id).toBe(warningId('high', ['impersonation', 'threat']))
    const again = assessRecording({ segments: [a, b, c, d], windows: [], segmentScores, locale: EN, english: EN })
    expect(again.warnings.map((w) => w.id)).toEqual(out.warnings.map((w) => w.id))
  })
  it('keeps evidence for every category and uses the existing scoring rules', () => {
    expect(out.final).toMatchObject({ level: 'high', score: 9, categories: ['impersonation', 'threat', 'remoteAccess'], primary: 'remoteAccess' })
    expect(out.warnings[1].evidence.map((e) => e.category)).toEqual(['impersonation', 'threat', 'remoteAccess'])
  })
})

describe('legitimate conversations', () => {
  it('produces no warning and a "none" level for an ordinary call', () => {
    const s1 = seg('Hi Mum, did the electricity bill come this month?', 0)
    const s2 = seg('Yes, I will pay it at the counter on Monday.', 4)
    const out = assessRecording({
      segments: [s1, s2],
      windows: [win('w', [s1, s2], { payment: 0.3 })],
      segmentScores: { [s1.id]: sc({ payment: 0.2 }), [s2.id]: sc({ payment: 0.35 }) },
      locale: EN,
      english: EN,
    })
    expect(out.warnings).toEqual([])
    expect(out.final.level).toBe('none')
  })
})

describe('guidance', () => {
  it('selects localized text by key, with uncertainty wording when needed', () => {
    const w = { riskLevel: 'caution' as const, primary: 'urgency' as const, explanationKey: 'categories.urgency.reason', actionKey: 'categories.urgency.action', uncertain: true }
    for (const l of [EN, HI, LOCALES.ta, LOCALES.ml]) {
      const g = guidanceFor(w, l)
      expect(g.reason).toBe(l.categories.urgency.reason)
      expect(g.action).toBe(l.categories.urgency.action)
      expect(g.uncertainty).toBe(l.ui.uncertainNote)
      expect(g.spoken).toContain(g.action)
    }
  })
  it('marks model-only, moderately confident evidence as uncertain', () => {
    const s = seg('Do this quickly please.', 0)
    const noKw = { ...EN, keywords: { ...EN.keywords, urgency: [] } }
    const out = assessRecording({ segments: [s], windows: [], segmentScores: { [s.id]: sc({ urgency: 0.86 }) }, locale: noKw, english: noKw })
    expect(out.warnings[0].uncertain).toBe(true)
  })
})

describe('playback synchronisation', () => {
  const warnings = [
    { id: 'a', timestampSeconds: 10, riskLevel: 'caution' as const },
    { id: 'b', timestampSeconds: 30, riskLevel: 'high' as const },
  ]
  it('reveals warnings only after their timestamp', () => {
    expect(warningsHeard(warnings, 5)).toEqual([])
    expect(warningsHeard(warnings, 10).map((w) => w.id)).toEqual(['a'])
    expect(levelAt(warnings, 29)).toBe('caution')
    expect(levelAt(warnings, 31)).toBe('high')
  })
})

describe('prohibitions used as pressure (validation-split finding)', () => {
  it('counts "do not talk to anyone" from the caller as isolation, not as a refusal', () => {
    const s = seg('अच्छा हम आपको बताएंगे कहाँ लाना है याद रखिए किसी से नहीं बात करें', 0)
    const scores = sc({ isolation: 0.95 })
    const r = segmentEvidence(s, scores, {}, LOCALES.hi, LOCALES.en, DEFAULT_THRESHOLDS)
    expect(r.evidence.map((e) => [e.category, e.polarity])).toContainEqual(['isolation', 'positive'])
  })
  it('a refusal by negation still cancels a credential request', () => {
    const s = seg('हाँ आया है पर मैं किसी को ओटीपी नहीं बताती', 0)
    const scores = sc({ credential: 0.95 })
    const r = segmentEvidence(s, scores, {}, LOCALES.hi, LOCALES.en, DEFAULT_THRESHOLDS)
    expect(r.evidence.filter((e) => e.category === 'credential')).toEqual([])
  })
})
