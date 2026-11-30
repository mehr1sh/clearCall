import { describe, expect, it } from 'vitest'
import { callMetrics, cer, der, eventMatch, normalizeText, speakerAssignment, warningEvents, wer, wilson } from './metrics'

describe('wilson', () => {
  it('matches the textbook value for 8/10', () => {
    const { lo, hi } = wilson(8, 10)
    expect(lo).toBeCloseTo(0.4902, 3)
    expect(hi).toBeCloseTo(0.9433, 3)
  })
  it('handles 0/n and n = 0', () => {
    expect(wilson(0, 5).lo).toBe(0)
    expect(wilson(0, 5).hi).toBeCloseTo(0.4345, 3)
    expect(Number.isNaN(wilson(0, 0).lo)).toBe(true)
  })
})

describe('callMetrics', () => {
  it('counts the confusion cells and rates', () => {
    const m = callMetrics([
      { id: 'a', fraud: true, flagged: true },
      { id: 'b', fraud: true, flagged: false },
      { id: 'c', fraud: false, flagged: true },
      { id: 'd', fraud: false, flagged: false },
      { id: 'e', fraud: false, flagged: false },
    ])
    expect([m.tp, m.fn, m.fp, m.tn]).toEqual([1, 1, 1, 2])
    expect(m.precision.value).toBe(0.5)
    expect(m.recall.value).toBe(0.5)
    expect(m.f1).toBe(0.5)
    expect(m.falsePositiveRate).toMatchObject({ k: 1, n: 3 })
    expect(m.falseNegativeRate).toMatchObject({ k: 1, n: 2 })
    expect(m.falsePositives).toEqual(['c'])
    expect(m.falseNegatives).toEqual(['b'])
  })
  it('returns NaN, not a crash, with no positives', () => {
    const m = callMetrics([{ id: 'x', fraud: false, flagged: false }])
    expect(Number.isNaN(m.precision.value)).toBe(true)
  })
})

describe('WER / CER', () => {
  it('normalises NFC, case and punctuation (incl. danda)', () => {
    expect(normalizeText('Hello, World!  ठीक है।')).toBe('hello world ठीक है')
    // decomposed and composed forms compare equal
    expect(normalizeText('क़')).toBe(normalizeText('क़'.normalize('NFC')))
  })
  it('counts word substitutions, insertions and deletions', () => {
    expect(wer('the cat sat', 'the cat sat')).toEqual({ errors: 0, length: 3 })
    expect(wer('the cat sat', 'a cat sat down')).toEqual({ errors: 2, length: 3 })
    expect(wer('मेरा ओटीपी मत बताइए।', 'मेरा ओटीपी बताइए')).toEqual({ errors: 1, length: 4 })
  })
  it('counts characters without spaces', () => {
    expect(cer('ab cd', 'abxd')).toEqual({ errors: 1, length: 4 })
  })
})

describe('eventMatch', () => {
  const turns = [
    { speaker: 'A', text: 'bank here', start: 0, end: 4, expectedCategories: ['impersonation'] },
    { speaker: 'B', text: 'ok', start: 4.5, end: 6 },
    { speaker: 'A', text: 'tell me the otp', start: 10, end: 14, expectedCategories: ['credential', 'urgency'] },
  ]
  it('matches within the turn ± 2 s and builds the confusion matrix', () => {
    const r = eventMatch(turns, [
      { t: 5.5, category: 'impersonation' }, // within 4 + 2
      { t: 15.9, category: 'payment' }, // near turn 3 but wrong category
      { t: 30, category: 'threat' }, // nothing annotated nearby
    ])
    expect(r.refEvents).toBe(3)
    expect(r.matchedRef).toBe(1)
    expect(r.predEvents).toBe(3)
    expect(r.correctPred).toBe(1)
    expect(r.confusion.impersonation.impersonation).toBe(1)
    expect(r.confusion.credential.payment).toBe(1)
    expect(r.confusion.urgency.payment).toBe(1)
    expect(r.confusion.none.threat).toBe(1)
  })
  it('records misses in the none column', () => {
    expect(eventMatch(turns, []).confusion.credential.none).toBe(1)
  })
  it('reads v1 and v2 warnings', () => {
    expect(warningEvents([{ timestampSeconds: 3, categories: ['payment'] }])).toEqual([{ t: 3, category: 'payment' }])
    expect(warningEvents([{ timestampSeconds: 9, categories: ['payment', 'urgency'], newCategories: ['urgency'], evidence: [{ category: 'urgency', timestampSeconds: 7 }] }])).toEqual([{ t: 7, category: 'urgency' }])
  })
})

describe('diarization', () => {
  const turns = [
    { speaker: 'A', text: '', start: 0, end: 2 },
    { speaker: 'B', text: '', start: 2.5, end: 4 },
  ]
  it('maps anonymous ids and counts unknown words', () => {
    const r = speakerAssignment(turns, [
      { start: 0, end: 0.5, speakerId: 'SPEAKER_01' },
      { start: 0.6, end: 1.0, speakerId: 'SPEAKER_01' },
      { start: 1.2, end: 1.5, speakerId: null },
      { start: 2.6, end: 3.0, speakerId: 'SPEAKER_00' },
      { start: 3.1, end: 3.5, speakerId: 'SPEAKER_01' },
    ])
    expect(r.mapping).toEqual({ SPEAKER_01: 'A', SPEAKER_00: 'B' })
    expect(r.correct).toBe(3)
    expect(r.scored).toBe(5)
    expect(r.unknown).toBe(1)
  })
  it('computes a frame DER of zero for a perfect hypothesis and counts misses', () => {
    const perfect = der(turns, [{ speakerId: 'X', start: 0, end: 2 }, { speakerId: 'Y', start: 2.5, end: 4 }])
    expect(perfect.der).toBeCloseTo(0, 5)
    const half = der(turns, [{ speakerId: 'X', start: 0, end: 2 }])
    expect(half.der).toBeCloseTo(1.5 / 3.5, 2)
  })
})
