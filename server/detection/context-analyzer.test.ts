import { describe, expect, it } from 'vitest'
import type { Segment } from '../../src/analysis/types'
import { buildWindows, DEFAULT_WINDOW, segmentWords } from './context-analyzer'
import { evaluate } from './risk-engine'
import { POLICY_VERSION } from '../../src/engine/policy'

function seg(i: number, text: string, speakerId: string | null = null): Segment {
  return { id: `segment_${String(i).padStart(3, '0')}`, startSeconds: i * 3, endSeconds: i * 3 + 2, text, language: 'en', speaker: 'unknown', speakerId, speakerRole: 'unknown', attributionConfidence: null, words: [], riskCategories: [], refusal: false }
}

describe('segmentWords speaker defaults', () => {
  it('fills speakerId null, speakerRole unknown and attributionConfidence null', () => {
    const s = segmentWords([{ word: 'Tell', start: 0, end: 0.3 }, { word: 'me', start: 0.3, end: 0.5 }])
    expect(s[0]).toMatchObject({ speakerId: null, speakerRole: 'unknown', attributionConfidence: null })
  })
})

describe('buildWindows', () => {
  it('holds 3–6 utterances, covers every segment, ends at the last, and never repeats a window', () => {
    const segs = Array.from({ length: 11 }, (_, i) => seg(i + 1, `sentence ${i + 1}.`))
    const wins = buildWindows(segs)
    expect(wins.every((w) => w.segmentIds.length >= 3 && w.segmentIds.length <= 6)).toBe(true)
    expect(new Set(wins.flatMap((w) => w.segmentIds)).size).toBe(segs.length)
    expect(wins.at(-1)!.segmentIds.at(-1)).toBe(segs.at(-1)!.id)
    expect(new Set(wins.map((w) => w.segmentIds.join())).size).toBe(wins.length)
  })
  it('respects the hard character budget, dropping the oldest utterances first', () => {
    const long = 'x'.repeat(300)
    const segs = [seg(1, long), seg(2, long), seg(3, long), seg(4, 'Tell me the OTP.')]
    const wins = buildWindows(segs)
    for (const w of wins) expect(w.text.length <= DEFAULT_WINDOW.maxChars || w.segmentIds.length === 1).toBe(true)
    expect(wins.at(-1)!.segmentIds.at(-1)).toBe('segment_004')
  })
  it('is turn-aware: a window starts at the beginning of the speaker turn it falls in', () => {
    const ids = ['A', 'B', 'B', 'B', 'A', 'A', 'B', 'B']
    const segs = ids.map((s, i) => seg(i + 1, `u${i + 1}.`, `SPEAKER_0${s === 'A' ? 0 : 1}`))
    const wins = buildWindows(segs)
    // the window that would start mid-turn at u3 starts at u2, where SPEAKER_01's turn begins
    expect(wins[1].segmentIds[0]).toBe('segment_002')
    expect(new Set(wins.flatMap((w) => w.segmentIds)).size).toBe(segs.length)
  })
})

describe('risk-engine evaluate', () => {
  it('returns the policy version and every threshold used', () => {
    const r = evaluate([seg(1, 'Hello, how are you?')], [], {})
    expect(r.policy.version).toBe(POLICY_VERSION)
    expect(r.policy.thresholds).toMatchObject({ strong: 0.85, support: 0.5, refusal: 0.6, verification: 0.7 })
    expect(r.final.level).toBe('none')
    expect(r.evidence).toEqual([])
  })
})
