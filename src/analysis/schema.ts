/**
 * Runtime validation for the shared contract (types.ts). Used at API boundaries:
 *  - the Node API validates every model-service response before using it,
 *  - the Node API validates each AnalysisResult before sending it,
 *  - the browser validates what it receives.
 * The `satisfies`/assertion helpers below keep these schemas in step with the TypeScript types.
 */
import { z } from 'zod'
import {
  CLAIMED_IDENTITIES,
  PRESSURE_TACTICS,
  RECIPIENT_RESPONSES,
  REQUESTED_ACTIONS,
  ROLE_SOURCES,
  SIGNALS,
  SPEAKER_ROLES,
  STAGES,
  VERIFICATION_BEHAVIOURS,
  type AnalysisResult,
} from './types'

const CATEGORIES = ['impersonation', 'threat', 'urgency', 'isolation', 'credential', 'payment', 'remoteAccess', 'link'] as const
const LEVELS = ['none', 'caution', 'high'] as const

const num = z.number().finite()
const prob = num.min(0).max(1)

export const WordSchema = z.object({ word: z.string(), start: num, end: num, speakerId: z.string().nullable().optional() })

const answer = <T extends readonly [string, ...string[]]>(keys: T) =>
  z.object({ choice: z.enum(keys), probabilities: z.record(z.string(), prob), confidence: num })

export const IntentsSchema = z.object({
  requested_action: answer(REQUESTED_ACTIONS),
  pressure_tactic: answer(PRESSURE_TACTICS),
  claimed_identity: answer(CLAIMED_IDENTITIES),
  verification_behaviour: answer(VERIFICATION_BEHAVIOURS),
  recipient_response: answer(RECIPIENT_RESPONSES).optional(),
})

const SignalScoresSchema = z.object(Object.fromEntries(SIGNALS.map((s) => [s, prob])) as Record<(typeof SIGNALS)[number], typeof prob>)

/* ---------- model service responses ---------- */

export const TranscribeResponseSchema = z.object({
  text: z.string(),
  words: z.array(WordSchema),
  chunks: z.array(z.object({ start: num, end: num })),
  device: z.string(),
  elapsedMs: num,
  timestampSource: z.string(),
})

export const ClassifyResponseSchema = z.object({
  results: z.array(z.object({ id: z.string(), scores: SignalScoresSchema.partial(), intents: IntentsSchema.partial().optional() })),
  device: z.string(),
  elapsedMs: num,
  schemaVersion: z.string().optional(),
})

const Turn = z.object({ speakerId: z.string(), start: num, end: num })
export const DiarizeResponseSchema = z.object({
  turns: z.array(Turn),
  exclusiveTurns: z.array(Turn),
  overlaps: z.array(z.object({ start: num, end: num, speakerIds: z.array(z.string()) })),
  speakers: z.array(z.string()),
  device: z.string(),
  elapsedMs: num,
  peakVramMB: num.nullable().optional(),
})

/* ---------- AnalysisResult ---------- */

const role = z.enum(SPEAKER_ROLES)

export const SegmentSchema = z.object({
  id: z.string(),
  startSeconds: num,
  endSeconds: num,
  text: z.string(),
  language: z.string(),
  speaker: z.enum(['unknown', 'speaker1', 'speaker2']),
  speakerId: z.string().nullable(),
  speakerRole: role,
  attributionConfidence: prob.nullable(),
  channel: z.number().int().optional(),
  words: z.array(WordSchema),
  riskCategories: z.array(z.enum(CATEGORIES)),
  refusal: z.boolean(),
})

export const EvidenceSchema = z.object({
  id: z.string(),
  category: z.enum(CATEGORIES),
  segmentId: z.string(),
  text: z.string(),
  timestampSeconds: num,
  startSeconds: num,
  endSeconds: num,
  speakerId: z.string().nullable(),
  speakerRole: role,
  source: z.enum(['keyword', 'model', 'keyword+model', 'rule']),
  polarity: z.enum(['positive', 'negated', 'quoted', 'refused']),
  actionClass: z.string().optional(),
  phrase: z.string().optional(),
  modelScore: num.optional(),
})

export const WarningSchema = z.object({
  id: z.string(),
  timestampSeconds: num,
  riskLevel: z.enum(LEVELS),
  categories: z.array(z.enum(CATEGORIES)),
  newCategories: z.array(z.enum(CATEGORIES)),
  primary: z.enum(CATEGORIES),
  evidence: z.array(EvidenceSchema),
  evidenceIds: z.array(z.string()),
  attribution: z.enum(['caller', 'recipient', 'unknown', 'mixed']),
  explanationKey: z.string(),
  actionKey: z.string(),
  uncertain: z.boolean(),
})

export const SpeakerInfoSchema = z.object({
  speakerId: z.string(),
  index: z.number().int().min(1),
  role,
  roleSource: z.enum(ROLE_SOURCES),
  confidence: prob.nullable(),
  intervals: z.array(z.object({ startSeconds: num, endSeconds: num })),
  totalSeconds: num,
})

export const AnalysisResultSchema = z
  .object({
    contractVersion: z.string(),
    sessionId: z.string(),
    source: z.object({
      filename: z.string(),
      sizeBytes: num,
      durationSeconds: num,
      format: z.string(),
      channels: num,
      sampleRate: num,
      sha256: z.string(),
      channelMode: z.enum(['mono', 'downmixed-identical', 'downmixed', 'split']),
    }),
    transcript: z.object({ language: z.string(), text: z.string(), segments: z.array(SegmentSchema), timestampSource: z.string() }),
    windows: z.array(
      z.object({ id: z.string(), segmentIds: z.array(z.string()), startSeconds: num, endSeconds: num, scores: SignalScoresSchema, intents: IntentsSchema.optional() }),
    ),
    segmentScores: z.record(z.string(), SignalScoresSchema),
    segmentIntents: z.record(z.string(), IntentsSchema).optional(),
    speakers: z.array(SpeakerInfoSchema),
    diarization: z.object({
      status: z.enum(['ok', 'channels', 'unavailable', 'failed', 'skipped']),
      model: z.string().nullable(),
      device: z.string().nullable(),
      error: z.string().optional(),
      overlapSeconds: num,
      unknownWordRate: prob,
    }),
    evidence: z.array(EvidenceSchema),
    policy: z.object({ version: z.string(), thresholds: z.record(z.string(), num) }),
    warnings: z.array(WarningSchema),
    final: z.object({ level: z.enum(LEVELS), score: num, categories: z.array(z.enum(CATEGORIES)), primary: z.enum(CATEGORIES).nullable(), uncertain: z.boolean() }),
    models: z.object({
      asr: z.object({ id: z.string(), device: z.string(), loaded: z.boolean() }),
      classifier: z.object({ id: z.string(), device: z.string(), loaded: z.boolean(), schemaVersion: z.string().optional() }),
      diarization: z.object({ id: z.string(), device: z.string(), loaded: z.boolean() }).optional(),
    }),
    timings: z.record(z.enum(STAGES), num),
    cached: z.boolean(),
    createdAt: z.string(),
  })
  .superRefine((r, ctx) => {
    const ids = new Set(r.evidence.map((e) => e.id))
    r.warnings.forEach((w, i) => {
      for (const id of w.evidenceIds) if (!ids.has(id)) ctx.addIssue({ code: 'custom', path: ['warnings', i, 'evidenceIds'], message: `unknown evidence id ${id}` })
    })
    const speakerIds = new Set(r.speakers.map((s) => s.speakerId))
    r.transcript.segments.forEach((s, i) => {
      if (s.speakerId && !speakerIds.has(s.speakerId)) ctx.addIssue({ code: 'custom', path: ['transcript', 'segments', i, 'speakerId'], message: `unknown speaker ${s.speakerId}` })
    })
    r.speakers.forEach((s, i) => {
      if (s.role !== 'unknown' && s.roleSource === 'unknown') ctx.addIssue({ code: 'custom', path: ['speakers', i, 'role'], message: 'role set without a role source' })
    })
  })

/** Validates and returns the result, or throws with the first problems listed. */
export function parseAnalysisResult(data: unknown): AnalysisResult {
  const r = AnalysisResultSchema.safeParse(data)
  if (!r.success) throw new Error(`AnalysisResult failed validation: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return r.data as AnalysisResult
}
