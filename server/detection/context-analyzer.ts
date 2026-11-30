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
      // Filled by speaker alignment (server/speakers) when diarization or channels are available.
      speakerId: null,
      speakerRole: 'unknown' as const,
      attributionConfidence: null,
      ...(channel === undefined ? {} : { channel }),
      words: g,
      riskCategories: [],
      refusal: false,
    }
  })
}

export interface WindowOptions {
  /** Target number of utterances per window (3–6 recommended). */
  size: number
  /** Step between window starts; size − stride segments overlap for continuity. */
  stride: number
  /** Fewest utterances a window keeps when trimming for length (unless one utterance is longer). */
  minSize: number
  /**
   * Hard character budget for a window. Yama's text budget is 512 − (longest question head) ≈ 272
   * tokens with every choice axis asked (measured with the tokenizer, intelligence/yama_service.py);
   * the densest dev transcripts were 2.9 chars/token, so 700 chars ≈ 241 tokens fits. The service
   * still trims from the front if a single utterance is longer.
   */
  maxChars: number
}

export const DEFAULT_WINDOW: WindowOptions = { size: 4, stride: 2, minSize: 3, maxChars: 700 }

export interface WindowText {
  id: string
  segmentIds: string[]
  text: string
  startSeconds: number
  endSeconds: number
}

/** Index of the first segment of the speaker turn that contains segment i (same non-null speakerId). */
function turnStart(segs: Segment[], i: number, floor: number): number {
  const id = segs[i].speakerId
  if (id == null) return i
  let j = i
  while (j > floor && segs[j - 1].speakerId === id) j--
  return j
}

/**
 * Rolling windows over segments in time order (default 4 utterances, at least 3 and at most 6, overlapping by size − stride).
 * Turn-aware: when speakers are known, a window start moves back to the beginning of the speaker
 * turn it falls in (within the window size), so a turn is not cut in half. A window is trimmed
 * from the front (never the newest utterance) when it exceeds the character budget. Every segment
 * appears in at least one window, the last window ends at the final segment, and identical
 * windows are not repeated.
 */
export function buildWindows(segments: Segment[], opts: WindowOptions = DEFAULT_WINDOW): WindowText[] {
  const segs = [...segments].sort((a, b) => a.startSeconds - b.startSeconds)
  if (segs.length === 0) return []
  const ranges: [number, number][] = []
  for (let s = 0; s < segs.length; s += opts.stride) {
    const end = Math.min(segs.length, s + opts.size)
    let start = Math.max(turnStart(segs, s, Math.max(0, end - 6)), end - 6)
    if (end - start < opts.minSize) start = Math.max(0, end - opts.minSize)
    ranges.push([start, end])
    if (end >= segs.length) break
  }
  const out: WindowText[] = []
  const seen = new Set<string>()
  for (const [s, e] of ranges) {
    let slice = segs.slice(s, e)
    while (slice.length > 1 && slice.map((x) => x.text).join('\n').length > opts.maxChars) slice = slice.slice(1)
    const key = slice.map((x) => x.id).join(',')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id: `window_${String(out.length + 1).padStart(3, '0')}`,
      segmentIds: slice.map((x) => x.id),
      text: slice.map((x) => x.text).join('\n'),
      startSeconds: slice[0].startSeconds,
      endSeconds: slice[slice.length - 1].endSeconds,
    })
  }
  return out
}

export type WindowWithScores = ContextWindow
