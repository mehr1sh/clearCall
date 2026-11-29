/**
 * Server entry to ClearCall's TypeScript risk engine (src/engine). The scoring rules live in
 * detect.ts; fusion.ts adds Yama context, negation and chronological deduplication.
 */
import { LOCALES } from '../../src/i18n'
import type { Lang } from '../../src/i18n/types'
import type { ContextWindow, Segment, SignalScores } from '../../src/analysis/types'
import { assessRecording, DEFAULT_THRESHOLDS, type Thresholds } from '../../src/engine/fusion'

/** Keyword dictionary used for a transcript. Hindi also checks English phrases (code-switching). */
export function localeForTranscript(segments: Segment[], hint?: Lang): Lang {
  if (hint && hint in LOCALES) return hint
  const devanagari = segments.some((s) => s.language === 'hi' || s.language === 'hi-en')
  return devanagari ? 'hi' : 'en'
}

export function evaluate(segments: Segment[], windows: ContextWindow[], segmentScores: Record<string, SignalScores>, hint?: Lang, thresholds: Thresholds = DEFAULT_THRESHOLDS) {
  const lang = localeForTranscript(segments, hint)
  return { lang, ...assessRecording({ segments, windows, segmentScores, locale: LOCALES[lang], english: LOCALES.en, thresholds }) }
}
