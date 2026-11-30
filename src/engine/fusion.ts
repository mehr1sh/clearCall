/**
 * Recorded-call assessment: combines the existing keyword engine (detect.ts) with Yama's
 * contextual classifications, then walks the conversation in time order to produce
 * deduplicated, escalating warnings. Pure and deterministic: same inputs, same output.
 *
 * Scoring is unchanged: categories found here are scored by `levelFor` from detect.ts.
 */
import type { Category, Locale } from '../i18n/types'
import type { AnalysisWarning, AudioEvidence, ContextWindow, EvidenceSource, Segment, SignalScores } from '../analysis/types'
import { CRITICAL, levelFor, matchLine, type RiskLevel } from './detect'
import { normalise } from './match'

export const RISK_CATEGORIES: Category[] = ['impersonation', 'threat', 'urgency', 'isolation', 'credential', 'payment', 'remoteAccess', 'link']
const PRIORITY: Category[] = ['credential', 'remoteAccess', 'payment', 'link', 'impersonation', 'threat', 'isolation', 'urgency']

export interface Thresholds {
  /** Model alone is enough evidence for a category on a single segment. */
  strong: number
  /** Model support needed to confirm a keyword match, or to attribute a strong window score to a segment. */
  support: number
  /** Segment counts as a refusal / rejection of an unsafe request. */
  refusal: number
  /** Window encourages independent verification (affects uncertainty wording only). */
  verification: number
}

/** Defaults chosen on the validation subset; see TEST_RESULTS.md ("Threshold selection"). */
export const DEFAULT_THRESHOLDS: Thresholds = { strong: 0.85, support: 0.5, refusal: 0.6, verification: 0.7 }

/**
 * Negation / refusal phrasing, per script. A keyword inside such a sentence (e.g. "I will never
 * share my OTP", "OTP nahi dunga") is not treated as a request. Model refusal scores are also used.
 */
const NEGATION: RegExp[] = [
  /\b(never|not|won'?t|will not|don'?t|do not|cannot|can'?t|refuse|no way)\b[^.?!]{0,40}\b(share|give|tell|send|enter|install|pay|transfer)/,
  /\b(nahi|nahin|nhi|mat|kabhi nahi|bilkul nahi)\b/,
  /(नहीं|नही|मत|कभी नहीं|बिल्कुल नहीं)/,
]

export function isNegated(text: string): boolean {
  const n = normalise(text)
  return NEGATION.some((re) => re.test(n))
}

export interface FusionInput {
  segments: Segment[]
  windows: ContextWindow[]
  /** Yama scores for each segment on its own (for attribution and refusal detection). */
  segmentScores: Record<string, SignalScores>
  locale: Locale
  english: Locale
  thresholds?: Thresholds
}

export interface FusionOutput {
  segments: Segment[]
  warnings: AnalysisWarning[]
  evidence: AudioEvidence[]
  final: { level: RiskLevel; score: number; categories: Category[]; primary: Category | null; uncertain: boolean }
}

/** Evidence a single segment provides, combining keyword and model signals. */
export function segmentEvidence(
  seg: Segment,
  segScores: SignalScores | undefined,
  windowMax: Partial<SignalScores>,
  locale: Locale,
  english: Locale,
  th: Thresholds,
): { evidence: AudioEvidence[]; refusal: boolean } {
  const refusal = (segScores?.refusal ?? 0) >= th.refusal || isNegated(seg.text)
  const keyword = new Map(matchLine(seg.text, locale, english).map((m) => [m.category, m.phrase]))
  const evidence: AudioEvidence[] = []
  if (refusal) return { evidence, refusal }
  for (const c of RISK_CATEGORIES) {
    const pSeg = segScores?.[c] ?? 0
    const pWin = windowMax[c] ?? 0
    const phrase = keyword.get(c)
    const modelSupport = Math.max(pSeg, pWin)
    let source: EvidenceSource | null = null
    if (phrase && modelSupport >= th.support) source = 'keyword+model'
    else if (pSeg >= th.strong) source = 'model'
    else if (pWin >= th.strong && pSeg >= th.support) source = 'model'
    if (!source) continue
    evidence.push({
      category: c,
      segmentId: seg.id,
      text: seg.text,
      timestampSeconds: seg.endSeconds,
      source,
      phrase,
      modelScore: Math.round(modelSupport * 1000) / 1000,
    })
  }
  return { evidence, refusal }
}

function primaryOf(cats: Category[]): Category {
  return PRIORITY.find((c) => cats.includes(c)) ?? cats[0]
}

const RANK: Record<RiskLevel, number> = { none: 0, caution: 1, high: 2 }

export function warningId(level: RiskLevel, categories: Category[]): string {
  return `w_${level}_${[...categories].sort().join('+')}`
}

/**
 * Walk segments chronologically. A warning is emitted only when the risk level rises, or a new
 * critical category (a new unsafe action) appears. Repeated evidence never re-announces.
 */
export function assessRecording(input: FusionInput): FusionOutput {
  const th = input.thresholds ?? DEFAULT_THRESHOLDS
  const windowsBySeg = new Map<string, ContextWindow[]>()
  for (const w of input.windows) for (const id of w.segmentIds) windowsBySeg.set(id, [...(windowsBySeg.get(id) ?? []), w])

  const segments = [...input.segments].sort((a, b) => a.startSeconds - b.startSeconds)
  const allEvidence: AudioEvidence[] = []
  const warnings: AnalysisWarning[] = []
  const seen = new Set<Category>()
  const announced = new Set<string>()
  /**
   * An institutional claim on its own ("this is your bank") is normal in legitimate calls. It is
   * held back and counted only once another suspicious tactic appears, with its original evidence.
   */
  const heldImpersonation: AudioEvidence[] = []
  let level: RiskLevel = 'none'
  let verificationSeen = false

  const outSegments = segments.map((seg) => {
    const wins = windowsBySeg.get(seg.id) ?? []
    const windowMax: Partial<SignalScores> = {}
    for (const w of wins) {
      for (const [k, v] of Object.entries(w.scores) as [keyof SignalScores, number][]) windowMax[k] = Math.max(windowMax[k] ?? 0, v)
    }
    if ((windowMax.verification ?? 0) >= th.verification) verificationSeen = true
    const { evidence, refusal } = segmentEvidence(seg, input.segmentScores[seg.id], windowMax, input.locale, input.english, th)
    const others = evidence.filter((e) => e.category !== 'impersonation')
    const claim = evidence.filter((e) => e.category === 'impersonation')
    const otherSeen = others.length > 0 || [...seen].some((c) => c !== 'impersonation')
    if (claim.length && !otherSeen) heldImpersonation.push(...claim)
    const released = otherSeen && heldImpersonation.length ? heldImpersonation.splice(0) : []
    const counted = [...released, ...others, ...(otherSeen ? claim : [])]
    allEvidence.push(...counted)

    const fresh = [...new Set(counted.map((e) => e.category))].filter((c) => !seen.has(c))
    fresh.forEach((c) => seen.add(c))
    const cats = RISK_CATEGORIES.filter((c) => seen.has(c))
    const next = levelFor(cats).level
    const newCritical = fresh.some((c) => CRITICAL.includes(c))
    const rises = RANK[next] > RANK[level]
    if (fresh.length > 0 && next !== 'none' && (rises || newCritical)) {
      const id = warningId(next, cats)
      if (!announced.has(id)) {
        announced.add(id)
        const prim = primaryOf(fresh.some((c) => CRITICAL.includes(c)) ? fresh : cats)
        const ev = allEvidence.filter((e) => cats.includes(e.category))
        // First piece of evidence per category keeps the warning focused on what caused it.
        const firstPer = cats.map((c) => ev.find((e) => e.category === c)!).filter(Boolean)
        warnings.push({
          id,
          timestampSeconds: seg.endSeconds,
          riskLevel: next,
          categories: cats,
          newCategories: fresh,
          primary: prim,
          evidence: firstPer,
          explanationKey: `categories.${prim}.reason`,
          actionKey: `categories.${prim}.action`,
          uncertain: isUncertain(firstPer, next, verificationSeen, th),
        })
      }
    }
    level = RANK[next] > RANK[level] ? next : level
    return { ...seg, refusal, riskCategories: counted.filter((e) => e.segmentId === seg.id).map((e) => e.category) }
  })

  const categories = RISK_CATEGORIES.filter((c) => seen.has(c))
  const { level: finalLevel, score } = levelFor(categories)
  const last = warnings[warnings.length - 1]
  return {
    segments: outSegments,
    warnings,
    evidence: allEvidence,
    final: {
      level: finalLevel,
      score,
      categories,
      primary: categories.length ? primaryOf(categories) : null,
      uncertain: last ? last.uncertain : false,
    },
  }
}

/**
 * Evidence is uncertain when nothing is confirmed by both a phrase and the model and the model
 * is not strongly confident, or when the caller also pointed to official verification channels
 * while the risk is only "caution".
 */
function isUncertain(ev: AudioEvidence[], level: RiskLevel, verificationSeen: boolean, th: Thresholds): boolean {
  const confirmed = ev.some((e) => e.source === 'keyword+model' || (e.modelScore ?? 0) >= Math.max(th.strong, 0.9))
  if (!confirmed) return true
  return level === 'caution' && verificationSeen
}
