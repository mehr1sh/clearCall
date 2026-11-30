/**
 * Pure alignment of diarization turns with ASR word timestamps (docs/CONTRACT.md, "Speakers").
 * No I/O. Speaker ids are anonymous; roles are assigned separately (roles.ts).
 */
import type { SpeakerInfo, TimeInterval, Word } from '../../src/analysis/types'

export interface DiarTurn {
  speakerId: string
  start: number
  end: number
}

export interface DiarOverlap {
  start: number
  end: number
  speakerIds: string[]
}

export interface AlignOptions {
  /** Minimum share of the word's duration that one speaker must cover. Default 0.5. */
  minOverlap?: number
}

function intersect(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
}

/**
 * Give each word the speaker whose exclusive turns cover the largest part of it, if that part is
 * >= minOverlap of the word. Words that overlap overlapped speech by >= minOverlap (or whose
 * best speaker is too weak) get null. Zero-length words use their midpoint.
 */
export function alignWords<W extends Word>(
  words: readonly W[],
  exclusiveTurns: readonly DiarTurn[],
  overlaps: readonly DiarOverlap[] = [],
  opts: AlignOptions = {},
): (W & { speakerId: string | null })[] {
  const minOverlap = opts.minOverlap ?? 0.5
  return words.map((w) => {
    const start = Math.min(w.start, w.end)
    const end = Math.max(w.start, w.end)
    const len = end - start
    const cover = (s: number, e: number) =>
      len > 0 ? intersect(start, end, s, e) / len : start >= s && start < e ? 1 : 0

    let overlapped = 0
    for (const o of overlaps) overlapped += cover(o.start, o.end)
    if (overlaps.length && overlapped >= minOverlap) return { ...w, speakerId: null }

    const bySpeaker = new Map<string, number>()
    for (const t of exclusiveTurns) {
      const c = cover(t.start, t.end)
      if (c > 0) bySpeaker.set(t.speakerId, (bySpeaker.get(t.speakerId) ?? 0) + c)
    }
    let best: string | null = null
    let bestCover = 0
    for (const [id, c] of bySpeaker) {
      if (c > bestCover) {
        best = id
        bestCover = c
      }
    }
    return { ...w, speakerId: best !== null && bestCover >= minOverlap ? best : null }
  })
}

export interface AttributableSegment {
  words: readonly Word[]
  speakerId?: string | null
  attributionConfidence?: number | null
}

/**
 * Segment speaker = the speaker of >= 50 % of its words (null words count against it), else null.
 * attributionConfidence = share of the segment's words that belong to the chosen (or most common)
 * speaker; null when the segment has no words.
 */
export function attributeSegments<S extends AttributableSegment>(
  segments: readonly S[],
  opts: { minShare?: number } = {},
): (S & { speakerId: string | null; attributionConfidence: number | null })[] {
  const minShare = opts.minShare ?? 0.5
  return segments.map((seg) => {
    const n = seg.words.length
    if (n === 0) return { ...seg, speakerId: null, attributionConfidence: null }
    const counts = new Map<string, number>()
    for (const w of seg.words) if (w.speakerId) counts.set(w.speakerId, (counts.get(w.speakerId) ?? 0) + 1)
    let best: string | null = null
    let bestN = 0
    for (const [id, c] of counts) {
      if (c > bestN) {
        best = id
        bestN = c
      }
    }
    const share = bestN / n
    return { ...seg, speakerId: best !== null && share >= minShare ? best : null, attributionConfidence: share }
  })
}

/** SpeakerInfo[] from diarization turns: index by first appearance, role unknown. */
export function speakersFromTurns(turns: readonly DiarTurn[]): SpeakerInfo[] {
  const sorted = [...turns].filter((t) => t.end > t.start).sort((a, b) => a.start - b.start || a.end - b.end)
  const map = new Map<string, SpeakerInfo>()
  for (const t of sorted) {
    let info = map.get(t.speakerId)
    if (!info) {
      info = {
        speakerId: t.speakerId,
        index: map.size + 1,
        role: 'unknown',
        roleSource: 'unknown',
        confidence: null,
        intervals: [],
        totalSeconds: 0,
      }
      map.set(t.speakerId, info)
    }
    const iv: TimeInterval = { startSeconds: t.start, endSeconds: t.end }
    const last = info.intervals[info.intervals.length - 1]
    if (last && iv.startSeconds <= last.endSeconds) {
      last.endSeconds = Math.max(last.endSeconds, iv.endSeconds)
    } else {
      info.intervals.push(iv)
    }
  }
  for (const info of map.values()) {
    info.totalSeconds = Math.round(info.intervals.reduce((s, i) => s + (i.endSeconds - i.startSeconds), 0) * 1000) / 1000
  }
  return [...map.values()]
}

/** Seconds of overlapped speech (union of overlap intervals). */
export function overlapSeconds(overlaps: readonly DiarOverlap[]): number {
  const s = [...overlaps].sort((a, b) => a.start - b.start)
  let total = 0
  let cs = -Infinity
  let ce = -Infinity
  for (const o of s) {
    if (o.start > ce) {
      if (ce > cs) total += ce - cs
      cs = o.start
      ce = o.end
    } else ce = Math.max(ce, o.end)
  }
  if (ce > cs) total += ce - cs
  return Math.round(total * 1000) / 1000
}

/** Share (0..1) of words with speakerId null; 0 for no words. */
export function unknownWordRate(words: readonly Word[]): number {
  if (!words.length) return 0
  return words.filter((w) => !w.speakerId).length / words.length
}
