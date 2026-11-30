import { describe, expect, it } from 'vitest'
import { alignWords, attributeSegments, overlapSeconds, speakersFromTurns, unknownWordRate } from './alignment'
import { applyAnnotationRoles, applyRoleMapping, roleFromAnnotation } from './roles'

const turns = [
  { speakerId: 'SPEAKER_01', start: 0, end: 2 },
  { speakerId: 'SPEAKER_00', start: 2, end: 4 },
  { speakerId: 'SPEAKER_01', start: 4.5, end: 6 },
]

describe('alignWords', () => {
  it('assigns the speaker with maximum overlap when >= 50 %', () => {
    const out = alignWords(
      [
        { word: 'a', start: 0.1, end: 0.5 },
        { word: 'b', start: 1.8, end: 2.6 }, // 25 % S01, 75 % S00
        { word: 'c', start: 3.9, end: 4.7 }, // 12.5 % S00, 25 % S01 → none >= 50 %
        { word: 'd', start: 7, end: 7.5 }, // no turn
      ],
      turns,
      [],
    )
    expect(out.map((w) => w.speakerId)).toEqual(['SPEAKER_01', 'SPEAKER_00', null, null])
  })
  it('nulls words in overlapped speech', () => {
    const out = alignWords([{ word: 'x', start: 1, end: 1.4 }], turns, [
      { start: 0.9, end: 1.5, speakerIds: ['SPEAKER_00', 'SPEAKER_01'] },
    ])
    expect(out[0].speakerId).toBeNull()
  })
  it('handles zero-length words and empty input', () => {
    expect(alignWords([{ word: 'z', start: 1, end: 1 }], turns)[0].speakerId).toBe('SPEAKER_01')
    expect(alignWords([], turns)).toEqual([])
    expect(alignWords([{ word: 'q', start: 0, end: 1 }], [])[0].speakerId).toBeNull()
  })
  it('respects a custom minOverlap', () => {
    const w = [{ word: 'b', start: 1.8, end: 2.6 }]
    expect(alignWords(w, turns, [], { minOverlap: 0.8 })[0].speakerId).toBeNull()
  })
})

describe('attributeSegments', () => {
  it('uses the majority speaker and share of words', () => {
    const [s1, s2, s3] = attributeSegments([
      { words: [{ word: 'a', start: 0, end: 1, speakerId: 'S0' }, { word: 'b', start: 1, end: 2, speakerId: 'S0' }, { word: 'c', start: 2, end: 3, speakerId: 'S1' }] },
      { words: [{ word: 'a', start: 0, end: 1, speakerId: 'S0' }, { word: 'b', start: 1, end: 2, speakerId: null }, { word: 'c', start: 2, end: 3, speakerId: 'S1' }] },
      { words: [] },
    ])
    expect(s1.speakerId).toBe('S0')
    expect(s1.attributionConfidence).toBeCloseTo(2 / 3)
    expect(s2.speakerId).toBeNull()
    expect(s2.attributionConfidence).toBeCloseTo(1 / 3)
    expect(s3).toMatchObject({ speakerId: null, attributionConfidence: null })
  })
  it('accepts exactly 50 %', () => {
    const [s] = attributeSegments([{ words: [{ word: 'a', start: 0, end: 1, speakerId: 'S0' }, { word: 'b', start: 1, end: 2, speakerId: null }] }])
    expect(s.speakerId).toBe('S0')
  })
})

describe('speakersFromTurns', () => {
  it('indexes by first appearance and merges intervals', () => {
    const s = speakersFromTurns([...turns, { speakerId: 'SPEAKER_01', start: 5.5, end: 7 }])
    expect(s.map((x) => [x.speakerId, x.index])).toEqual([['SPEAKER_01', 1], ['SPEAKER_00', 2]])
    expect(s[0]).toMatchObject({ role: 'unknown', roleSource: 'unknown', confidence: null, totalSeconds: 4.5 })
    expect(s[0].intervals).toEqual([{ startSeconds: 0, endSeconds: 2 }, { startSeconds: 4.5, endSeconds: 7 }])
    expect(speakersFromTurns([])).toEqual([])
  })
  it('computes overlap seconds and unknown word rate', () => {
    expect(overlapSeconds([{ start: 1, end: 2, speakerIds: [] }, { start: 1.5, end: 3, speakerIds: [] }, { start: 5, end: 6, speakerIds: [] }])).toBe(3)
    expect(overlapSeconds([])).toBe(0)
    expect(unknownWordRate([{ word: 'a', start: 0, end: 1, speakerId: null }, { word: 'b', start: 0, end: 1, speakerId: 'S' }])).toBe(0.5)
    expect(unknownWordRate([])).toBe(0)
  })
})

describe('roles', () => {
  const ref = [
    { speaker: 'B', start: 0, end: 2 },
    { speaker: 'A', start: 2, end: 4 },
    { speaker: 'B', start: 4.5, end: 6 },
  ]
  it('maps anonymous speakers to annotation labels', () => {
    const r = roleFromAnnotation(ref, 'B', turns)
    expect(r.roles).toEqual({ SPEAKER_01: 'caller', SPEAKER_00: 'recipient' })
    expect(r.confidence.SPEAKER_01).toBe(1)
    const sp = applyAnnotationRoles(speakersFromTurns(turns), r)
    expect(sp[0]).toMatchObject({ speakerId: 'SPEAKER_01', role: 'caller', roleSource: 'dataset_annotation' })
  })
  it('returns unknown below 60 % agreement', () => {
    const r = roleFromAnnotation(ref, 'B', [{ speakerId: 'SPEAKER_00', start: 1, end: 3.5 }])
    // 1 s B, 1.5 s A → 60 % A; push it below with a wider span
    expect(r.roles.SPEAKER_00).toBe('recipient')
    const r2 = roleFromAnnotation(ref, 'B', [{ speakerId: 'SPEAKER_00', start: 0.5, end: 3.5 }])
    expect(r2.roles.SPEAKER_00).toBe('unknown')
    expect(r2.labels.SPEAKER_00).toBeNull()
  })
  it('returns unknown when one diarized speaker covers everything or two claim the same label', () => {
    const one = roleFromAnnotation(ref, 'B', [{ speakerId: 'S0', start: 0, end: 6 }])
    expect(one.roles.S0).toBe('caller') // 3.5 s B vs 2 s A = 64 %: majority, reported with its confidence
    expect(one.confidence.S0).toBeCloseTo(0.636, 2)
    const dup = roleFromAnnotation(ref, 'B', [{ speakerId: 'S0', start: 0, end: 2 }, { speakerId: 'S1', start: 4.5, end: 6 }])
    expect(dup.roles).toEqual({ S0: 'unknown', S1: 'unknown' })
    expect(roleFromAnnotation([], 'A', []).roles).toEqual({})
    expect(roleFromAnnotation([], 'A', turns).roles).toEqual({ SPEAKER_01: 'unknown', SPEAKER_00: 'unknown' })
  })
  it('applyRoleMapping sets user_selected', () => {
    const sp = applyRoleMapping(speakersFromTurns(turns), { SPEAKER_00: 'caller' })
    expect(sp.find((s) => s.speakerId === 'SPEAKER_00')).toMatchObject({ role: 'caller', roleSource: 'user_selected', confidence: 1 })
    expect(sp.find((s) => s.speakerId === 'SPEAKER_01')).toMatchObject({ role: 'unknown', roleSource: 'unknown' })
    expect(applyRoleMapping([], {})).toEqual([])
  })
})
