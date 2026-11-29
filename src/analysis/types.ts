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

/** Speaker labels. 'unknown' unless the recording gives reliable evidence (e.g. one speaker per channel). */
export type Speaker = 'unknown' | 'speaker1' | 'speaker2'

export interface Word {
  word: string
  start: number
  end: number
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
}

export type EvidenceSource = 'keyword' | 'model' | 'keyword+model'

export interface AudioEvidence {
  category: Category
  segmentId: string
  /** Exact transcript text. */
  text: string
  timestampSeconds: number
  source: EvidenceSource
  phrase?: string
  /** Yama P(yes) for this category on the window or segment that supports it. */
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
  classifier: { id: string; device: string; loaded: boolean }
}

export interface AnalysisResult {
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

export interface SampleInfo {
  id: string
  filename: string
  language: string
  label: 'fraud' | 'legitimate'
  title: string
  durationSeconds: number
  sizeBytes: number
}

export interface ReadinessInfo {
  backend: 'ok'
  apiBase: string
  ml: { reachable: boolean; asr: ModelInfo['asr'] | null; classifier: ModelInfo['classifier'] | null; error?: string }
  ffmpeg: boolean
}
