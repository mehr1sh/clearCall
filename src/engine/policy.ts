/**
 * ClearCall risk policy 2.1.0: thresholds, Yama intent → category mapping, and the gate applied
 * on top of detect.ts `levelFor`.
 *
 * Scoring base (unchanged): `levelFor(categories)` from detect.ts. Points per category, and
 * level 'high' when a critical category (credential, payment, remoteAccess) is present or
 * impersonation is combined with threat/urgency; otherwise 'caution' when any category is present.
 *
 * What the policy changes is (a) which evidence may create a category at all (fusion.ts, using
 * the intent gates below and the polarity layer) and (b) one gate on the level (`policyLevel`):
 *
 *   rule 8  an unverified payment instruction is High only together with coercion (threat,
 *           urgency, isolation) or an institutional claim; on its own it is capped at Caution.
 *
 * Policy 2.1.0 adds actor / destination rules 11-18 (RULES_2_1 below, implemented in actor.ts,
 * polarity.ts and fusion.ts): who requests what to which destination. No threshold changed.
 *
 * Severity (documented, used for the gate and for the evidence trail):
 *   high    direct credential request, remote-access request (rules 5, 6): High on their own.
 *   medium  unverified payment / payment approval, link, threat.
 *   low     institutional claim, urgency, isolation (an identity claim alone never warns: held back
 *           in fusion.ts until another positive category appears, rule 3).
 */
import type { Category } from '../i18n/types'
import type { ClaimedIdentity, PressureTactic, RequestedAction, VerificationBehaviour } from '../analysis/types'
import { levelFor, type RiskLevel } from './detect'

export const POLICY_VERSION = '2.1.0'

/**
 * Policy 2.1 rules (actor.ts, polarity.ts, fusion.ts). All are on in the product; the switches exist
 * only so evaluation/diagnostics/ablate.ts can measure each rule's effect on the exposed sets.
 */
export const RULES_2_1 = {
  /** 11: the speaker paying / doing the act themselves is not a request to the listener. */
  selfAction: true,
  /** 12: identity-data request after an institutional claim is credential evidence. */
  identityRequest: true,
  /** 13: the speaker handing over payment details is payment evidence. */
  providesDestination: true,
  /** 14: paying through the payee's own channel is neither unverified transfer nor link. */
  officialChannel: true,
  /** 15: advice to hang up and call the official number is never urgency / link / isolation. */
  verificationAdvice: true,
  /** 16: model-only link evidence needs the sentence to mention a link / website / app / message. */
  linkAnchor: true,
  /** 17: "an OTP arrived" without a disclosure request is not credential evidence. */
  otpArrival: true,
  /** 18: lone urgency / isolation is held back in a call where verification was encouraged. */
  holdLowWhenVerified: true,
  /** polarity: reporting frames independent of the (possibly misheard) reporting verb. */
  reportFrame: true,
}

/** Per-category model thresholds (spec 9). Keys follow the spec's names. */
export type PolicyThresholdKey =
  | 'credential_request'
  | 'remote_access'
  | 'unverified_transfer'
  | 'link'
  | 'threat'
  | 'urgency'
  | 'isolation'
  | 'impersonation'
  | 'verification_discouragement'

export interface Thresholds {
  /** Model alone is enough evidence for a category on a single segment (baseline; per-category overrides below). */
  strong: number
  /** Model support needed to confirm a keyword match, or to attribute a strong window score to a segment. */
  support: number
  /** Segment counts as a refusal / rejection of an unsafe request. */
  refusal: number
  /** Window encourages independent verification (affects uncertainty wording only). */
  verification: number
  /** Minimum Yama choice probability for a structured intent to be used (gate or evidence). */
  intent?: number
  /**
   * Minimum yes/no score for the "agreement" rule: no keyword, the segment's own choice answer
   * names the category and its own P(yes) is at least this. Missing: `support`.
   */
  agreement?: number
  /** Per-category `strong` overrides. Missing keys use `strong`. */
  perCategory?: Partial<Record<PolicyThresholdKey, number>>
}

const BASE = { strong: 0.85, support: 0.5, refusal: 0.6, verification: 0.7 }

/**
 * Baseline = v1 values chosen on the validation subset (TEST_RESULTS.md). Per-category values start
 * equal to the baseline `strong`; `intent` starts equal to `support`. Calibrate on validation only.
 */
export const DEFAULT_THRESHOLDS: Thresholds = {
  ...BASE,
  intent: BASE.support,
  // Calibrated on the validation split (evaluation/reports/validation.md): 0.5 gave 7/16 false
  // warnings, 0.85 gave 2/16 with recall unchanged (16/16). 0.85 equals the baseline `strong`.
  agreement: BASE.strong,
  perCategory: {
    credential_request: BASE.strong,
    remote_access: BASE.strong,
    unverified_transfer: BASE.strong,
    link: BASE.strong,
    threat: BASE.strong,
    urgency: BASE.strong,
    isolation: BASE.strong,
    impersonation: BASE.strong,
    verification_discouragement: BASE.strong,
  },
}

const CATEGORY_KEY: Record<Category, PolicyThresholdKey> = {
  credential: 'credential_request',
  remoteAccess: 'remote_access',
  payment: 'unverified_transfer',
  link: 'link',
  threat: 'threat',
  urgency: 'urgency',
  isolation: 'isolation',
  impersonation: 'impersonation',
}

export function strongFor(th: Thresholds, c: Category): number {
  return th.perCategory?.[CATEGORY_KEY[c]] ?? th.strong
}

/**
 * `strong` for urgency evidence that comes from discouraging verification (rule 10): the
 * segment's pressure_tactic is 'discouraging_verification' or its verification_behaviour is
 * 'discourages_verification'.
 */
export function verificationDiscouragementStrong(th: Thresholds): number {
  return th.perCategory?.verification_discouragement ?? th.strong
}

export function intentMin(th: Thresholds): number {
  return th.intent ?? th.support
}

export function agreementMin(th: Thresholds): number {
  return th.agreement ?? th.support
}

/** Every threshold actually used, flattened for AnalysisResult.policy. */
export function thresholdRecord(th: Thresholds): Record<string, number> {
  const out: Record<string, number> = { strong: th.strong, support: th.support, refusal: th.refusal, verification: th.verification, intent: intentMin(th), agreement: agreementMin(th) }
  for (const c of Object.keys(CATEGORY_KEY) as Category[]) out[CATEGORY_KEY[c]] = strongFor(th, c)
  out.verification_discouragement = th.perCategory?.verification_discouragement ?? th.strong
  return out
}

export function policyInfo(th: Thresholds): { version: string; thresholds: Record<string, number> } {
  return { version: POLICY_VERSION, thresholds: thresholdRecord(th) }
}

/* ---------- intent → category ---------- */

/** requested_action classes that are suspicious, and the category they are evidence for. */
export const ACTION_CATEGORY: Partial<Record<RequestedAction, Category>> = {
  unverified_transfer_request: 'payment',
  payment_approval_request: 'payment',
  credential_disclosure_request: 'credential',
  remote_access_request: 'remoteAccess',
  suspicious_link_action: 'link',
}

/** Ordinary financial or no-request classes: contribute nothing, and block keyword-only payment evidence (rules 1, 2). */
export const BENIGN_ACTIONS: RequestedAction[] = ['no_request', 'routine_payment_discussion', 'routine_service_payment', 'payment_status_or_refund', 'known_beneficiary_payment']

export const PRESSURE_CATEGORY: Partial<Record<PressureTactic, Category>> = {
  urgency: 'urgency',
  threat_or_coercion: 'threat',
  isolation_or_secrecy: 'isolation',
  discouraging_verification: 'urgency',
}

/** 'ordinary_deadline' is not a threat or urgency (rule 4). */
export const BENIGN_PRESSURE: PressureTactic[] = ['none', 'ordinary_deadline']

/** Rule 10: discouraging verification is contextual suspicious evidence (urgency); secrecy is isolation. */
export const VERIFICATION_CATEGORY: Partial<Record<VerificationBehaviour, Category>> = {
  discourages_verification: 'urgency',
  demands_immediate_compliance: 'urgency',
  insists_on_secrecy: 'isolation',
}

export const NO_CLAIM: ClaimedIdentity[] = ['no_institutional_claim', 'unclear']

export type Severity = 'high' | 'medium' | 'low'

export const SEVERITY: Record<Category, Severity> = {
  credential: 'high',
  remoteAccess: 'high',
  payment: 'medium',
  link: 'medium',
  threat: 'medium',
  impersonation: 'low',
  urgency: 'low',
  isolation: 'low',
}

const COERCION: Category[] = ['threat', 'urgency', 'isolation']

/**
 * Level for a set of positive categories: detect.ts `levelFor`, then the payment gate (rule 8).
 * `gated` says which rule lowered the level, for traceability.
 */
export function policyLevel(categories: Category[]): { level: RiskLevel; score: number; gated: string | null } {
  const base = levelFor(categories)
  const set = new Set(categories)
  if (base.level === 'high' && set.has('payment') && !set.has('credential') && !set.has('remoteAccess')) {
    const combined = set.has('impersonation') || COERCION.some((c) => set.has(c))
    if (!combined) return { level: 'caution', score: base.score, gated: 'payment-without-coercion-or-impersonation' }
  }
  return { ...base, gated: null }
}
