/**
 * Turns SraVaani word timestamps into utterance segments, then into overlapping context windows
 * for Yama. Segments break at real pauses; windows hold 3–6 consecutive utterances so the
 * classifier sees intent, not isolated fragments, while staying under its 512-token limit.
 */
import type { ContextWindow, Segment, Speaker, Word } from '../../src/analysis/types'

export interface SegmentOptions {
  /** Pause between words that ends an utterance. */
  pauseSeconds: number
  /** Hard cap so one long monologue still gets several timestamps. */
  maxSegmentSeconds: number
  /** Very short fragments are merged into the previous segment. */
  minWords: number
}

export const DEFAULT_SEGMENT: SegmentOptions = { pauseSeconds: 0.3, maxSegmentSeconds: 12, minWords: 2 }

const DEVANAGARI = /[ऀ-ॿ]/
const LATIN = /[A-Za-z]/
const OTHER_INDIC = /[ঀ-෿]/

/** Script-based language guess. SraVaani does not report a language, so this is labelled a guess. */
export function guessLanguage(text: string): string {
  const deva = (text.match(new RegExp(DEVANAGARI, 'g')) ?? []).length
  const lat = (text.match(new RegExp(LATIN, 'g')) ?? []).length
  const other = (text.match(new RegExp(OTHER_INDIC, 'g')) ?? []).length
  const total = deva + lat + other
  if (total === 0) return 'und'
  if (other / total > 0.5) return 'indic-other'
  if (deva / total > 0.85) return 'hi'
  if (lat / total > 0.85) return 'en'
  return 'hi-en'
}

export function segmentWords(words: Word[], speaker: Speaker = 'unknown', channel?: number, opts: SegmentOptions = DEFAULT_SEGMENT, idPrefix = 'segment'): Segment[] {
  const groups: Word[][] = []
  for (const w of words) {
    const cur = groups[groups.length - 1]
    const prev = cur?.[cur.length - 1]
    const brk = !cur || w.start - prev!.end >= opts.pauseSeconds || w.end - cur[0].start > opts.maxSegmentSeconds
    if (brk) groups.push([w])
    else cur.push(w)
  }
  // Merge tiny fragments (e.g. a lone "हाँ") into the previous utterance when close in time.
  const merged: Word[][] = []
  for (const g of groups) {
    const prev = merged[merged.length - 1]
    if (prev && g.length < opts.minWords && g[0].start - prev[prev.length - 1].end < opts.pauseSeconds * 2) prev.push(...g)
    else merged.push(g)
  }
  return merged.map((g, i) => {
    const text = g.map((w) => w.word).join(' ')
    return {
      id: `${idPrefix}_${String(i + 1).padStart(3, '0')}`,
      startSeconds: g[0].start,
      endSeconds: g[g.length - 1].end,
      text,
      language: guessLanguage(text),
      speaker,
      ...(channel === undefined ? {} : { channel }),
      words: g,
      riskCategories: [],
      refusal: false,
    }
  })
}

export interface WindowOptions {
  size: number
  stride: number
  /** Rough character budget (≈ tokens × 3) so question + options + text fit in 512 tokens. */
  maxChars: number
}

export const DEFAULT_WINDOW: WindowOptions = { size: 4, stride: 2, maxChars: 700 }

/**
 * Rolling windows over segments in time order. A window is trimmed from the front (never the
 * newest utterance) when it exceeds the character budget. Every segment appears in at least one
 * window, and the last window always ends at the final segment.
 */
export function buildWindows(segments: Segment[], opts: WindowOptions = DEFAULT_WINDOW): { id: string; segmentIds: string[]; text: string; startSeconds: number; endSeconds: number }[] {
  const segs = [...segments].sort((a, b) => a.startSeconds - b.startSeconds)
  if (segs.length === 0) return []
  const out: { id: string; segmentIds: string[]; text: string; startSeconds: number; endSeconds: number }[] = []
  const starts: number[] = []
  for (let s = 0; s < segs.length; s += opts.stride) {
    starts.push(s)
    if (s + opts.size >= segs.length) break
  }
  starts.forEach((s, i) => {
    let slice = segs.slice(s, s + opts.size)
    while (slice.length > 1 && slice.map((x) => x.text).join(' ').length > opts.maxChars) slice = slice.slice(1)
    out.push({
      id: `window_${String(i + 1).padStart(3, '0')}`,
      segmentIds: slice.map((x) => x.id),
      text: slice.map((x) => x.text).join('\n'),
      startSeconds: slice[0].startSeconds,
      endSeconds: slice[slice.length - 1].endSeconds,
    })
  })
  return out
}

export type WindowWithScores = ContextWindow
