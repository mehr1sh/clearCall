/**
 * Server entry to ClearCall's TypeScript risk engine (src/engine). The scoring rules live in
 * detect.ts; policy.ts (risk policy 2.1.0) gates them; fusion.ts adds Yama noul scores and
 * structured intents, the negation/quotation layer, the actor/destination rules (actor.ts), speaker
 * roles and chronological deduplication.
 */
import { LOCALES } from '../../src/i18n'
import type { Lang } from '../../src/i18n/types'
import type { ContextWindow, Intents, PolicyInfo, Segment, SignalScores } from '../../src/analysis/types'
import { assessRecording } from '../../src/engine/fusion'
import { DEFAULT_THRESHOLDS, policyInfo, type Thresholds } from '../../src/engine/policy'

/** Keyword dictionary used for a transcript. Hindi also checks English phrases (code-switching). */
export function localeForTranscript(segments: Segment[], hint?: Lang): Lang {
  if (hint && hint in LOCALES) return hint
  const devanagari = segments.some((s) => s.language === 'hi' || s.language === 'hi-en')
  return devanagari ? 'hi' : 'en'
}

/**
 * Segments carry speakerId / speakerRole (from server/speakers); windows may carry `intents`.
 * Returns the assessment plus `policy` = {version, thresholds} for AnalysisResult.policy.
 */
export function evaluate(
  segments: Segment[],
  windows: ContextWindow[],
  segmentScores: Record<string, SignalScores>,
  hint?: Lang,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
  segmentIntents?: Record<string, Intents>,
) {
  const lang = localeForTranscript(segments, hint)
  const policy: PolicyInfo = policyInfo(thresholds)
  return { lang, policy, ...assessRecording({ segments, windows, segmentScores, segmentIntents, locale: LOCALES[lang], english: LOCALES.en, thresholds }) }
}
