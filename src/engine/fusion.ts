/**
 * Recorded-call assessment (risk policy 2.0.0, see policy.ts): combines the keyword engine
 * (detect.ts), Yama's noul scores, Yama's structured intents (schema 2.0) and the deterministic
 * polarity layer (polarity.ts), then walks the conversation in time order as a stateful context
 * analyser to produce deduplicated, escalating warnings. Pure and deterministic.
 *
 * Scoring base is unchanged: positive categories are scored by `levelFor` from detect.ts, through
 * `policyLevel` (policy.ts), which only adds the payment gate (rule 8).
 *
 * How evidence for a category is created on one segment (`segmentEvidence`):
 *  1. Candidate (v1 rules, per-category thresholds): a keyword confirmed by the model
 *     (max(segment, window) P(yes) ≥ support), or segment P(yes) ≥ strong, or window P(yes) ≥ strong
 *     with segment P(yes) ≥ support. Yama's choice answers alone never create evidence: on short
 *     ASR fragments their argmax is often confident about nothing (measured on the dev set).
 *  2. Intent gate (when the model service returned intents): a candidate is kept and labelled
 *     with `actionClass` when a Yama axis on the segment, or on a window containing it, chooses a
 *     class mapped to the category with probability ≥ `intent` (requested_action →
 *     payment/credential/remoteAccess/link; pressure_tactic and verification_behaviour →
 *     threat/urgency/isolation; claimed_identity → impersonation). Without such a hit, payment is
 *     dropped (a keyword such as "पैसे" or a high P(yes) is not a payment instruction), and any
 *     threat / urgency / isolation
 *     is dropped when the segment's own pressure_tactic is confidently 'none' or 'ordinary_deadline'.
 *  3. With no intents at all (older model service), the v1 rules apply unchanged.
 * Then polarity: only 'positive' evidence counts. A segment from a speaker with role 'recipient' is
 * never a caller request (its evidence is kept as 'quoted'); refusals ('refused') and prohibitions
 * ('negated') are kept for traceability.
 */
import type { Category, Locale } from '../i18n/types'
import type {
  AnalysisWarning,
  AudioEvidence,
  ContextWindow,
  EvidencePolarity,
  EvidenceSource,
  IntentAnswer,
  Intents,
  Segment,
  SignalScores,
  SpeakerRole,
} from '../analysis/types'
import { CRITICAL, matchLine, type RiskLevel } from './detect'
import { isConcern, isNegatedText, polarityOf } from './polarity'
import {
  ACTION_CATEGORY,
  BENIGN_ACTIONS,
  BENIGN_PRESSURE,
  DEFAULT_THRESHOLDS,
  agreementMin,
  intentMin,
  NO_CLAIM,
  policyLevel,
  PRESSURE_CATEGORY,
  strongFor,
  VERIFICATION_CATEGORY,
  verificationDiscouragementStrong,
  type Thresholds,
} from './policy'

export { DEFAULT_THRESHOLDS, type Thresholds }

export const RISK_CATEGORIES: Category[] = ['impersonation', 'threat', 'urgency', 'isolation', 'credential', 'payment', 'remoteAccess', 'link']
const PRIORITY: Category[] = ['credential', 'remoteAccess', 'payment', 'link', 'impersonation', 'threat', 'isolation', 'urgency']
/** Categories that describe a requested act; a negation or prohibition always cancels them. */
const ACTIONS: Category[] = ['credential', 'payment', 'remoteAccess', 'link']

/** Kept for compatibility: true when the sentence negates or refuses a sharing/paying act. */
export function isNegated(text: string): boolean {
  return isNegatedText(text)
}

export interface FusionInput {
  segments: Segment[]
  windows: ContextWindow[]
  /** Yama scores for each segment on its own (for attribution and refusal detection). */
  segmentScores: Record<string, SignalScores>
  /** Yama structured intents for each segment on its own (schema 2.0). Optional. */
  segmentIntents?: Record<string, Intents>
  locale: Locale
  english: Locale
  thresholds?: Thresholds
}

export interface FusionOutput {
  segments: Segment[]
  warnings: AnalysisWarning[]
  /** Every evidence item, positive or not, in time order, with stable ids. */
  evidence: AudioEvidence[]
  final: { level: RiskLevel; score: number; categories: Category[]; primary: Category | null; uncertain: boolean }
}

export interface SegmentContext {
  segmentIntents?: Intents
  windowIntents?: Intents[]
  /** Text of the next segment from the same speaker (for "…कोई पिन माँगे" / "तो मत देना"). */
  next?: string | null
}

type Hit = { p: number; cls: AudioEvidence['actionClass'] }

function axisHit<T extends string>(a: IntentAnswer<T> | undefined, map: Partial<Record<T, Category>>, c: Category, min: number): Hit | null {
  if (!a) return null
  const mapped = map[a.choice]
  if (mapped !== c) return null
  const p = a.probabilities?.[a.choice] ?? a.confidence
  return p >= min ? { p, cls: a.choice as AudioEvidence['actionClass'] } : null
}

function claimHit(a: IntentAnswer<Intents['claimed_identity']['choice']> | undefined, min: number): Hit | null {
  if (!a || NO_CLAIM.includes(a.choice)) return null
  const p = a.probabilities?.[a.choice] ?? a.confidence
  return p >= min ? { p, cls: a.choice } : null
}

/** Category evidence from one set of intents. */
function intentHit(it: Intents | undefined, c: Category, min: number, contextual = true): Hit | null {
  if (!it) return null
  if (c === 'impersonation') return claimHit(it.claimed_identity, min)
  const hits = [
    axisHit(it.requested_action, ACTION_CATEGORY, c, min),
    axisHit(it.pressure_tactic, PRESSURE_CATEGORY, c, min),
    contextual ? axisHit(it.verification_behaviour, VERIFICATION_CATEGORY, c, min) : null,
  ].filter((h): h is Hit => h !== null)
  return hits.sort((a, b) => b.p - a.p)[0] ?? null
}

function confident<T extends string>(a: IntentAnswer<T> | undefined, set: T[], min: number): boolean {
  return !!a && set.includes(a.choice) && (a.probabilities?.[a.choice] ?? a.confidence) >= min
}

/** The segment's own intents say this category is not present (routine payment, ordinary deadline…). */
function benign(it: Intents | undefined, c: Category, min: number): boolean {
  if (!it) return false
  // Routine-payment classes only speak about money: they never cancel an explicit OTP / remote
  // access / link request (a refund pretext often surrounds those).
  if (c === 'payment') return confident(it.requested_action, BENIGN_ACTIONS, min)
  if (c === 'threat' || c === 'urgency' || c === 'isolation') return confident(it.pressure_tactic, BENIGN_PRESSURE, min) && !intentHit(it, c, min)
  return false
}

function evidenceItem(seg: Segment, c: Category, source: EvidenceSource, polarity: EvidencePolarity, score: number, phrase?: string, cls?: AudioEvidence['actionClass']): AudioEvidence {
  return {
    id: '',
    category: c,
    segmentId: seg.id,
    text: seg.text,
    timestampSeconds: seg.endSeconds,
    startSeconds: seg.startSeconds,
    endSeconds: seg.endSeconds,
    speakerId: seg.speakerId ?? null,
    speakerRole: seg.speakerRole ?? 'unknown',
    source,
    polarity,
    ...(cls ? { actionClass: cls } : {}),
    ...(phrase ? { phrase } : {}),
    modelScore: Math.round(score * 1000) / 1000,
  }
}

/**
 * Evidence a single segment provides. `evidence` holds only positive items (the ones that count);
 * `other` holds negated / quoted / refused items, kept for traceability.
 */
export function segmentEvidence(
  seg: Segment,
  segScores: SignalScores | undefined,
  windowMax: Partial<SignalScores>,
  locale: Locale,
  english: Locale,
  th: Thresholds,
  ctx: SegmentContext = {},
): { evidence: AudioEvidence[]; other: AudioEvidence[]; refusal: boolean; polarity: EvidencePolarity } {
  const min = intentMin(th)
  const segIt = ctx.segmentIntents
  const winIts = ctx.windowIntents ?? []
  const intentsAvailable = !!segIt || winIts.length > 0
  const textPolarity = polarityOf(seg.text, ctx.next)
  const rr = segIt?.recipient_response
  const modelRefusal = (segScores?.refusal ?? 0) >= th.refusal
  const recipientRefuses = confident(rr, ['refuses', 'expresses_concern'], th.refusal)
  const refusal = modelRefusal || recipientRefuses || textPolarity === 'refused' || textPolarity === 'negated'
  const keyword = new Map(matchLine(seg.text, locale, english).map((m) => [m.category, m.phrase]))
  // Safety advice about a secret ("never tell anyone your PIN") is not isolation either.
  const aboutSecret = keyword.has('credential') || keyword.has('payment')

  const concern = isConcern(seg.text)
  const polarityFor = (c: Category): EvidencePolarity => {
    if (textPolarity === 'quoted') return textPolarity
    // A refusal by negation ("मैं किसी को OTP नहीं बताती") cancels requested acts; it does not cancel
    // a pressure tactic that is itself phrased as a prohibition ("किसी से नहीं बात करें" is isolation).
    if (textPolarity === 'refused' && (concern || ACTIONS.includes(c) || aboutSecret)) return 'refused'
    if (textPolarity === 'negated' && (ACTIONS.includes(c) || aboutSecret)) return 'negated'
    // Yama's refusal score also fires on prohibitions a caller uses as pressure ("किसी से बात मत
    // करना"); on its own it cancels only requested acts, not pressure tactics.
    if (recipientRefuses || (modelRefusal && ACTIONS.includes(c))) return 'refused'
    if (seg.speakerRole === 'recipient') return 'quoted'
    return 'positive'
  }

  const evidence: AudioEvidence[] = []
  const other: AudioEvidence[] = []
  for (const c of RISK_CATEGORIES) {
    const pSeg = segScores?.[c] ?? 0
    const pWin = windowMax[c] ?? 0
    const phrase = keyword.get(c)
    const discourages = c === 'urgency' && (segIt?.pressure_tactic?.choice === 'discouraging_verification' || segIt?.verification_behaviour?.choice === 'discourages_verification')
    const strong = discourages ? verificationDiscouragementStrong(th) : strongFor(th, c)
    let source: EvidenceSource | null = null
    let score = Math.max(pSeg, pWin)
    let cls: AudioEvidence['actionClass'] | undefined
    const local = intentHit(segIt, c, min)
    const fromWindow = winIts.map((w) => intentHit(w, c, min)).filter((h): h is Hit => h !== null).sort((a, b) => b.p - a.p)[0]
    const hit = local ?? fromWindow ?? null
    // v1 evidence rules (keyword confirmed by the model, or a strong model score).
    if (phrase && score >= th.support) source = 'keyword+model'
    else if (pSeg >= strong) source = 'model'
    else if (pWin >= strong && pSeg >= th.support) source = 'model'
    // Agreement: the segment's own requested_action / pressure_tactic / claimed_identity and its own
    // P(yes) both point to the category. verification_behaviour is contextual only (rule 10): it
    // labels and gates evidence but never creates it.
    else if (pSeg >= agreementMin(th) && intentHit(segIt, c, min, false)) source = 'model'
    if (source && intentsAvailable) {
      if (hit) cls = hit.cls
      // Intent gate: payment needs a suspicious requested_action; others are dropped when the
      // segment's own intent is confidently benign (routine payment, ordinary deadline, no claim).
      else if (c === 'payment' || benign(segIt, c, min)) source = null
    }
    if (!source) continue
    const pol = polarityFor(c)
    const item = evidenceItem(seg, c, source, pol, score, phrase, cls)
    if (pol === 'positive') evidence.push(item)
    else other.push(item)
  }
  return { evidence, other, refusal, polarity: textPolarity }
}

function primaryOf(cats: Category[]): Category {
  return PRIORITY.find((c) => cats.includes(c)) ?? cats[0]
}

const RANK: Record<RiskLevel, number> = { none: 0, caution: 1, high: 2 }

export function warningId(level: RiskLevel, categories: Category[]): string {
  return `w_${level}_${[...categories].sort().join('+')}`
}

function attributionOf(ev: AudioEvidence[]): SpeakerRole | 'mixed' {
  const roles = new Set(ev.map((e) => e.speakerRole ?? 'unknown'))
  if (roles.size === 1) return [...roles][0]
  return 'mixed'
}

/** Next segment of the same speaker, when it directly follows (used by the polarity carry-over). */
function nextSameSpeaker(segs: Segment[], i: number): string | null {
  const a = segs[i]
  const b = segs[i + 1]
  if (!b) return null
  const same = a.speakerId != null ? a.speakerId === b.speakerId : b.speakerId == null && b.startSeconds - a.endSeconds < 2
  return same ? b.text : null
}

/**
 * Walk segments chronologically (the session state: seen categories, held identity claims, current
 * level, announced warning ids). A warning is emitted only when the risk level rises, or a new
 * critical category appears. Repeated evidence never re-announces; overlapping windows never
 * duplicate evidence because evidence is keyed by (segment, category).
 */
export function assessRecording(input: FusionInput): FusionOutput {
  const th = input.thresholds ?? DEFAULT_THRESHOLDS
  const windowsBySeg = new Map<string, ContextWindow[]>()
  for (const w of input.windows) for (const id of w.segmentIds) windowsBySeg.set(id, [...(windowsBySeg.get(id) ?? []), w])

  const segments = [...input.segments].sort((a, b) => a.startSeconds - b.startSeconds)
  const kept: AudioEvidence[] = []
  const pending: { warning: Omit<AnalysisWarning, 'evidenceIds'>; behind: AudioEvidence[] }[] = []
  const seen = new Set<Category>()
  const announced = new Set<string>()
  /**
   * An institutional claim on its own ("this is your bank") is normal in legitimate calls. It is
   * held back and counted only once another suspicious tactic appears, with its original evidence.
   */
  const heldImpersonation: AudioEvidence[] = []
  const counted: AudioEvidence[] = []
  let level: RiskLevel = 'none'
  let verificationSeen = false

  const outSegments = segments.map((seg, i) => {
    const wins = windowsBySeg.get(seg.id) ?? []
    const windowMax: Partial<SignalScores> = {}
    for (const w of wins) {
      for (const [k, v] of Object.entries(w.scores) as [keyof SignalScores, number][]) windowMax[k] = Math.max(windowMax[k] ?? 0, v)
      if (confident(w.intents?.verification_behaviour, ['encourages_independent_verification'], th.verification)) verificationSeen = true
    }
    if ((windowMax.verification ?? 0) >= th.verification) verificationSeen = true
    const ctx: SegmentContext = {
      segmentIntents: input.segmentIntents?.[seg.id],
      windowIntents: wins.map((w) => w.intents).filter((x): x is Intents => !!x),
      next: nextSameSpeaker(segments, i),
    }
    const { evidence, other, refusal } = segmentEvidence(seg, input.segmentScores[seg.id], windowMax, input.locale, input.english, th, ctx)
    kept.push(...other)
    const others = evidence.filter((e) => e.category !== 'impersonation')
    const claim = evidence.filter((e) => e.category === 'impersonation')
    const otherSeen = others.length > 0 || [...seen].some((c) => c !== 'impersonation')
    if (claim.length && !otherSeen) heldImpersonation.push(...claim)
    const released = otherSeen && heldImpersonation.length ? heldImpersonation.splice(0) : []
    const now = [...released, ...others, ...(otherSeen ? claim : [])]
    counted.push(...now)
    kept.push(...now)

    const fresh = [...new Set(now.map((e) => e.category))].filter((c) => !seen.has(c))
    fresh.forEach((c) => seen.add(c))
    const cats = RISK_CATEGORIES.filter((c) => seen.has(c))
    const next = policyLevel(cats).level
    const newCritical = fresh.some((c) => CRITICAL.includes(c)) && next !== 'none'
    const rises = RANK[next] > RANK[level]
    if (fresh.length > 0 && next !== 'none' && (rises || newCritical)) {
      const id = warningId(next, cats)
      if (!announced.has(id)) {
        announced.add(id)
        const prim = primaryOf(fresh.some((c) => CRITICAL.includes(c)) ? fresh : cats)
        const behind = counted.filter((e) => cats.includes(e.category))
        // First piece of evidence per category keeps the warning focused on what caused it.
        const firstPer = cats.map((c) => behind.find((e) => e.category === c)!).filter(Boolean)
        pending.push({
          behind,
          warning: {
            id,
            timestampSeconds: seg.endSeconds,
            riskLevel: next,
            categories: cats,
            newCategories: fresh,
            primary: prim,
            evidence: firstPer,
            attribution: attributionOf(behind),
            explanationKey: `categories.${prim}.reason`,
            actionKey: `categories.${prim}.action`,
            uncertain: isUncertain(firstPer, next, verificationSeen, th),
          },
        })
      }
    }
    level = RANK[next] > RANK[level] ? next : level
    return { ...seg, refusal, riskCategories: [...new Set(now.filter((e) => e.segmentId === seg.id).map((e) => e.category))] }
  })

  // Stable ids in time order (ties: category order), assigned once every item is known.
  const order = new Map(RISK_CATEGORIES.map((c, k) => [c, k]))
  kept.sort((a, b) => a.startSeconds - b.startSeconds || a.endSeconds - b.endSeconds || a.segmentId.localeCompare(b.segmentId) || order.get(a.category)! - order.get(b.category)!)
  kept.forEach((e, k) => (e.id = `evidence_${String(k + 1).padStart(3, '0')}`))
  const warnings: AnalysisWarning[] = pending.map(({ warning, behind }) => ({ ...warning, evidenceIds: behind.map((e) => e.id) }))

  const categories = RISK_CATEGORIES.filter((c) => seen.has(c))
  const { level: finalLevel, score } = policyLevel(categories)
  const last = warnings[warnings.length - 1]
  return {
    segments: outSegments,
    warnings,
    evidence: kept,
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
  const confirmed = ev.some((e) => e.source === 'keyword+model' || (e.modelScore ?? 0) >= Math.max(th.strong, 0.9) || (!!e.actionClass && (e.modelScore ?? 0) >= th.strong))
  if (!confirmed) return true
  return level === 'caution' && verificationSeen
}
