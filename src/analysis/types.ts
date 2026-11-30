/**
 * Contract shared by the Node API (server/) and the React app for recorded-call analysis.
 * Every value here comes from the real pipeline: FFmpeg → SraVaani → Yama → risk engine.
 */
import type { Category } from '../i18n/types'
import type { RiskLevel } from '../engine/detect'

/** Real processing stages, in order. The API emits one event per transition. */
export const STAGES = ['uploading', 'validating', 'preparing', 'transcribing', 'understanding', 'evaluating', 'guidance'] as const
export type Stage = (typeof STAGES)[number]
export type SessionState = Stage | 'done' | 'error'

/** Questions asked of Yama for each context window (see intelligence/classifications.py). */
export const SIGNALS = [
  'impersonation',
  'threat',
  'urgency',
  'isolation',
  'credential',
  'payment',
  'remoteAccess',
  'link',
  'verification',
  'refusal',
] as const
export type Signal = (typeof SIGNALS)[number]
export type SignalScores = Record<Signal, number>

/** Contract version. Bump on any breaking change; see docs/CONTRACT.md. */
export const CONTRACT_VERSION = '2.0.0'

/**
 * Legacy display label kept for compatibility: 'speaker1'/'speaker2' only for separate stereo
 * call legs. New code uses speakerId / speakerRole.
 */
export type Speaker = 'unknown' | 'speaker1' | 'speaker2'

/** Who a speaker is in the call. Never set to caller/recipient without a roleSource other than 'unknown'. */
export const SPEAKER_ROLES = ['caller', 'recipient', 'unknown'] as const
export type SpeakerRole = (typeof SPEAKER_ROLES)[number]
export const ROLE_SOURCES = ['dataset_annotation', 'user_selected', 'channel_mapping', 'unknown'] as const
export type RoleSource = (typeof ROLE_SOURCES)[number]

export interface Word {
  word: string
  start: number
  end: number
  /** Anonymous speaker ('SPEAKER_00', 'CHANNEL_0') or null when attribution is uncertain. */
  speakerId?: string | null
}

export interface TimeInterval {
  startSeconds: number
  endSeconds: number
}

/** One anonymous speaker found in the recording, and its role if (and only if) there is evidence for it. */
export interface SpeakerInfo {
  speakerId: string
  /** Display order: 1 for the first speaker heard. The UI shows "Speaker 1". */
  index: number
  role: SpeakerRole
  roleSource: RoleSource
  /** Confidence in the role mapping, when the source provides one. */
  confidence: number | null
  intervals: TimeInterval[]
  totalSeconds: number
}

export interface DiarizationInfo {
  /**
   * ok: pyannote ran on the mono mix. channels: separate stereo call legs gave the speakers.
   * unavailable: service not running or model not accessible. failed: it ran and errored.
   * skipped: disabled by configuration.
   */
  status: 'ok' | 'channels' | 'unavailable' | 'failed' | 'skipped'
  model: string | null
  device: string | null
  error?: string
  /** Seconds where two or more speakers overlap. */
  overlapSeconds: number
  /** Share of transcript words (0..1) left without a speaker because overlap or coverage was too low. */
  unknownWordRate: number
}

/* ---------- Yama structured intents (multi-axis choice questions, schema v2) ---------- */

export const REQUESTED_ACTIONS = [
  'no_request',
  'routine_payment_discussion',
  'routine_service_payment',
  'payment_status_or_refund',
  'known_beneficiary_payment',
  'unverified_transfer_request',
  'payment_approval_request',
  'credential_disclosure_request',
  'remote_access_request',
  'suspicious_link_action',
  'unclear',
] as const
export type RequestedAction = (typeof REQUESTED_ACTIONS)[number]

export const PRESSURE_TACTICS = ['none', 'ordinary_deadline', 'urgency', 'threat_or_coercion', 'isolation_or_secrecy', 'discouraging_verification', 'unclear'] as const
export type PressureTactic = (typeof PRESSURE_TACTICS)[number]

export const CLAIMED_IDENTITIES = [
  'no_institutional_claim',
  'bank_or_financial_institution',
  'police_or_investigation_authority',
  'government_department',
  'payment_provider',
  'customer_support',
  'other_institution',
  'unclear',
] as const
export type ClaimedIdentity = (typeof CLAIMED_IDENTITIES)[number]

export const VERIFICATION_BEHAVIOURS = [
  'encourages_independent_verification',
  'neutral',
  'discourages_verification',
  'insists_on_secrecy',
  'demands_immediate_compliance',
  'unclear',
] as const
export type VerificationBehaviour = (typeof VERIFICATION_BEHAVIOURS)[number]

export const RECIPIENT_RESPONSES = ['complies', 'asks_for_clarification', 'refuses', 'expresses_concern', 'repeats_or_quotes_caller', 'unclear'] as const
export type RecipientResponse = (typeof RECIPIENT_RESPONSES)[number]

export interface IntentAnswer<T extends string> {
  choice: T
  /** Softmax over the options, from Yama. A signal for the policy, not a fraud probability. */
  probabilities: Record<T, number>
  confidence: number
}

export interface Intents {
  requested_action: IntentAnswer<RequestedAction>
  pressure_tactic: IntentAnswer<PressureTactic>
  claimed_identity: IntentAnswer<ClaimedIdentity>
  verification_behaviour: IntentAnswer<VerificationBehaviour>
  /** Only asked for text attributed to a known recipient (or a reliable turn of the other party). */
  recipient_response?: IntentAnswer<RecipientResponse>
}

export interface Segment {
  id: string
  startSeconds: number
  endSeconds: number
  /** Original language and script, exactly as transcribed. */
  text: string
  /** Script-based language guess for this segment ('hi', 'en' or 'hi-en' for mixed). */
  language: string
  speaker: Speaker
  /** Anonymous speaker id from diarization or channel split; null when unknown or mixed. */
  speakerId: string | null
  speakerRole: SpeakerRole
  /** Share of this segment's words that belong to speakerId (0..1); null without diarization. */
  attributionConfidence: number | null
  /** Source channel when stereo channels were transcribed separately. */
  channel?: number
  words: Word[]
  /** Categories this segment provided evidence for (filled in by the risk engine). */
  riskCategories: Category[]
  /** True when this segment refuses or rejects an unsafe request. */
  refusal: boolean
}

export interface ContextWindow {
  id: string
  segmentIds: string[]
  startSeconds: number
  endSeconds: number
  scores: SignalScores
  /** Structured intents for this window (schema v2). Absent if the model service is older. */
  intents?: Intents
}

/** 'model' means Yama. 'rule' is the deterministic policy (e.g. a combination of tactics). */
export type EvidenceSource = 'keyword' | 'model' | 'keyword+model' | 'rule'

/**
 * positive: the speaker is making the request / using the tactic.
 * negated: "I will not share my OTP", "never tell anyone your PIN".
 * quoted: reporting someone else ("the caller asked me for my OTP").
 * refused: the listener refusing a request.
 * Only 'positive' evidence counts towards risk; the rest is kept for traceability.
 */
export type EvidencePolarity = 'positive' | 'negated' | 'quoted' | 'refused'

export interface AudioEvidence {
  /** Stable within one result: 'evidence_001'. */
  id: string
  category: Category
  segmentId: string
  /** Exact transcript text (the quote). Never rewritten by alias normalisation. */
  text: string
  /** End of the evidence: playback time at which it has been fully heard. */
  timestampSeconds: number
  startSeconds: number
  endSeconds: number
  speakerId: string | null
  speakerRole: SpeakerRole
  source: EvidenceSource
  polarity: EvidencePolarity
  /** The Yama intent class behind this evidence, when there is one. */
  actionClass?: RequestedAction | PressureTactic | ClaimedIdentity | VerificationBehaviour
  phrase?: string
  /** Yama score (P(yes) or choice probability) that supports this evidence. */
  modelScore?: number
}

export interface AnalysisWarning {
  /** Stable id: derived from the risk level and categories, so re-analysis gives the same id. */
  id: string
  /** Playback time at which the evidence has been fully heard. */
  timestampSeconds: number
  riskLevel: RiskLevel
  categories: Category[]
  /** New categories that caused this warning (vs. the previous one). */
  newCategories: Category[]
  primary: Category
  evidence: AudioEvidence[]
  /** Ids of every evidence item this warning rests on (subset of AnalysisResult.evidence). */
  evidenceIds: string[]
  /** Whose words triggered it. 'unknown' means attribution could not be established. */
  attribution: SpeakerRole | 'mixed'
  /** Translation keys into locale.categories / locale.ui. */
  explanationKey: string
  actionKey: string
  /** Evidence is incomplete or contradictory: use uncertainty-aware wording. */
  uncertain: boolean
}

export interface SourceInfo {
  filename: string
  sizeBytes: number
  durationSeconds: number
  format: string
  channels: number
  sampleRate: number
  sha256: string
  /** How channels were handled before transcription. */
  channelMode: 'mono' | 'downmixed-identical' | 'downmixed' | 'split'
}

export interface ModelInfo {
  asr: { id: string; device: string; loaded: boolean }
  classifier: { id: string; device: string; loaded: boolean; schemaVersion?: string }
  diarization?: { id: string; device: string; loaded: boolean }
}

/** Versioned risk policy used for this result. Thresholds are recorded so results are reproducible. */
export interface PolicyInfo {
  version: string
  thresholds: Record<string, number>
}

export interface AnalysisResult {
  contractVersion: string
  sessionId: string
  source: SourceInfo
  transcript: {
    language: string
    text: string
    segments: Segment[]
    /** 'model-word-timestamps': SraVaani emission frames, offset by silence-split chunk start. */
    timestampSource: string
  }
  windows: ContextWindow[]
  /** Yama scores for each segment on its own (used for evidence attribution and refusals). */
  segmentScores: Record<string, SignalScores>
  /** Structured intents for each segment on its own (schema v2). */
  segmentIntents?: Record<string, Intents>
  speakers: SpeakerInfo[]
  diarization: DiarizationInfo
  /** Every evidence item (positive and non-positive), in time order. Warnings reference these ids. */
  evidence: AudioEvidence[]
  policy: PolicyInfo
  warnings: AnalysisWarning[]
  final: {
    level: RiskLevel
    score: number
    categories: Category[]
    primary: Category | null
    uncertain: boolean
  }
  models: ModelInfo
  /** Milliseconds spent in each stage of the run that produced this result. */
  timings: Partial<Record<Stage, number>>
  /** True when served from the explicit demo cache (same file hash); timings are from the original run. */
  cached: boolean
  createdAt: string
}

export interface SessionStatus {
  sessionId: string
  state: SessionState
  stage?: Stage
  error?: { code: string; message: string }
}

/**
 * A bundled demo recording. The server sends only neutral details: no label, and a neutral
 * filename and title, so the expected result is never revealed before analysis.
 */
export interface SampleInfo {
  id: string
  /** Neutral, e.g. 'sample-call-2.mp3'. */
  filename: string
  language: string
  /** Neutral, e.g. 'Sample call 2'. */
  title: string
  durationSeconds: number
  sizeBytes: number
}

export interface ReadinessInfo {
  backend: 'ok'
  apiBase: string
  ml: { reachable: boolean; asr: ModelInfo['asr'] | null; classifier: ModelInfo['classifier'] | null; error?: string }
  /**
   * Optional speaker diarization. 'disabled': not configured (DIARIZE_URL empty). 'unavailable':
   * configured but not reachable or not loaded. Never includes paths, tokens or URLs.
   */
  diarization: { status: 'ok' | 'disabled' | 'unavailable'; device: string | null; model: string | null }
  ffmpeg: boolean
  /** Number of active analysis sessions (no ids or content). */
  activeSessions: number
}
