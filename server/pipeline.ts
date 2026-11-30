/**
 * The recorded-call pipeline. Each stage transition is emitted to the client as it happens.
 *   validate → FFmpeg normalise → SraVaani → segments/windows → Yama → risk engine → guidance
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { config } from './config'
import { validateAudio } from './audio/validation'
import { normalise } from './audio/normalization'
import { buildWindows, guessLanguage, segmentWords } from './detection/context-analyzer'
import { evaluate } from './detection/risk-engine'
import { verifyGuidanceKeys } from './detection/guidance'
import { CancelledError, ml, type DiarizeResult } from './ml-client'
import { finish, setStage, type Session } from './sessions/session-manager'
import { alignWords, attributeSegments, overlapSeconds, speakersFromTurns, unknownWordRate } from './speakers/alignment'
import { applyAnnotationRoles, applyRoleMapping, roleFromAnnotation, type ReferenceTurn } from './speakers/roles'
import { CONTRACT_VERSION } from '../src/analysis/types'
import type { AnalysisResult, ContextWindow, DiarizationInfo, Intents, Segment, SignalScores, SourceInfo, SpeakerInfo, SpeakerRole, Stage } from '../src/analysis/types'
import { parseAnalysisResult } from '../src/analysis/schema'
import { DEFAULT_THRESHOLDS } from '../src/engine/policy'
import type { Lang } from '../src/i18n/types'

/** Yama choice axes asked for every window and segment (recipient_response is added for recipient text). */
const AXES = ['requested_action', 'pressure_tactic', 'claimed_identity', 'verification_behaviour']
const DIARIZATION_MODEL = 'pyannote/speaker-diarization-community-1'

export interface PipelineInput {
  filePath: string
  filename: string
  sizeBytes: number
  head: Buffer
  languageHint?: Lang
  /** Only bundled demo samples may use the cache. */
  allowCache: boolean
  /** Dataset speaker-turn annotation (demo samples only): maps diarized speakers to caller/recipient. */
  annotation?: { turns: ReferenceTurn[]; callerLabel: string }
}

/** Copy each segment's role from its speaker; segments without a speaker stay unknown. */
export function withRoles(segments: Segment[], speakers: SpeakerInfo[]): Segment[] {
  const role = new Map(speakers.map((x) => [x.speakerId, x.role]))
  return segments.map((seg) => ({ ...seg, speakerRole: (seg.speakerId && role.get(seg.speakerId)) || 'unknown' }))
}

/** Re-run the (pure, deterministic) risk policy on a stored result, e.g. after the user marks the caller. */
export function reassess(result: AnalysisResult, hint?: Lang): AnalysisResult {
  const segments = withRoles(result.transcript.segments, result.speakers)
  const a = evaluate(segments, result.windows, result.segmentScores, hint, DEFAULT_THRESHOLDS, result.segmentIntents)
  verifyGuidanceKeys(a.warnings)
  return parseAnalysisResult({
    ...result,
    transcript: { ...result.transcript, segments: a.segments },
    evidence: a.evidence,
    warnings: a.warnings,
    final: a.final,
    policy: a.policy,
  })
}

/** Apply a user's speaker-role choice and re-evaluate. Throws on an unknown speakerId. */
export function setSpeakerRole(result: AnalysisResult, speakerId: string, role: SpeakerRole, hint?: Lang): AnalysisResult {
  if (!result.speakers.some((x) => x.speakerId === speakerId)) throw new Error('unknown_speaker')
  return reassess({ ...result, speakers: applyRoleMapping(result.speakers, { [speakerId]: role }) }, hint)
}

export async function sha256File(file: string): Promise<string> {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

export async function runPipeline(s: Session, input: PipelineInput): Promise<AnalysisResult> {
  const timings: Partial<Record<Stage, number>> = {}
  let t = Date.now()
  const cancel = s.abort.signal
  const mark = (next: Stage | null, done: Stage) => {
    // A deleted (cancelled, ended or expired) session stops between stages; nothing more is sent.
    if (cancel.aborted) throw new CancelledError()
    timings[done] = Date.now() - t
    t = Date.now()
    if (next) setStage(s, next)
  }

  setStage(s, 'validating')
  const v = await validateAudio(input.head, input.filePath, input.sizeBytes)
  const sha256 = await sha256File(input.filePath)

  if (input.allowCache && config.demoCache) {
    const cached = await readCache(sha256)
    if (cached) {
      const result: AnalysisResult = { ...cached, sessionId: s.id, cached: true }
      finish(s, result)
      return result
    }
  }
  mark('preparing', 'validating')

  const norm = await normalise(input.filePath, s.dir, v.channels)
  mark('transcribing', 'preparing')

  // Separate channels are transcribed separately; each channel is one anonymous speaker.
  // Mixed mono audio goes to the optional diarization service, run in parallel with ASR.
  let segments: Segment[]
  let text: string
  let asrDevice = 'unknown'
  let speakers: SpeakerInfo[] = []
  let diarization: DiarizationInfo = { status: 'skipped', model: null, device: null, overlapSeconds: 0, unknownWordRate: 1 }
  if (norm.channelMode === 'split') {
    const parts = await Promise.all(norm.channels.map((f) => ml.transcribe(f, cancel)))
    asrDevice = parts[0].device
    segments = parts
      .flatMap((p, c) =>
        segmentWords(p.words.map((w) => ({ ...w, speakerId: `CHANNEL_${c}` })), c === 0 ? 'speaker1' : 'speaker2', c, undefined, `segment_ch${c}`).map((seg) => ({
          ...seg,
          speakerId: `CHANNEL_${c}`,
          attributionConfidence: 1,
        })),
      )
      .sort((a, b) => a.startSeconds - b.startSeconds)
      .map((seg, i) => ({ ...seg, id: `segment_${String(i + 1).padStart(3, '0')}` }))
    text = segments.map((x) => x.text).join(' ')
    speakers = speakersFromTurns(segments.map((x) => ({ speakerId: x.speakerId!, start: x.startSeconds, end: x.endSeconds })))
    diarization = { status: 'channels', model: null, device: null, overlapSeconds: 0, unknownWordRate: 0 }
  } else {
    const diarizing: Promise<DiarizeResult | Error> = config.diarizeUrl ? ml.diarize(norm.mono, cancel).catch((e: Error) => e) : Promise.resolve(new Error('skipped'))
    const r = await ml.transcribe(norm.mono, cancel)
    asrDevice = r.device
    text = r.text
    const d = await diarizing
    if (d instanceof Error) {
      segments = segmentWords(r.words)
      if (config.diarizeUrl) {
        const unreachable = /not running|disabled/.test(d.message)
        diarization = { status: unreachable ? 'unavailable' : 'failed', model: DIARIZATION_MODEL, device: null, error: d.message.slice(0, 200), overlapSeconds: 0, unknownWordRate: 1 }
      }
    } else {
      const words = alignWords(r.words, d.exclusiveTurns, d.overlaps, { minOverlap: 0.5 })
      segments = attributeSegments(segmentWords(words)) as Segment[]
      speakers = speakersFromTurns(d.exclusiveTurns)
      // Only speakers that own at least one transcript segment, or one word, are listed.
      const used = new Set([...segments.map((x) => x.speakerId), ...words.map((w) => w.speakerId)].filter(Boolean))
      speakers = speakers.filter((x) => used.has(x.speakerId)).map((x, i) => ({ ...x, index: i + 1 }))
      if (input.annotation) speakers = applyAnnotationRoles(speakers, roleFromAnnotation(input.annotation.turns, input.annotation.callerLabel, d.exclusiveTurns))
      diarization = { status: 'ok', model: DIARIZATION_MODEL, device: d.device, overlapSeconds: overlapSeconds(d.overlaps), unknownWordRate: unknownWordRate(words) }
    }
  }
  segments = withRoles(segments, speakers)
  mark('understanding', 'transcribing')

  const windows = buildWindows(segments)
  let windowScores: ContextWindow[] = []
  const segmentScores: Record<string, SignalScores> = {}
  const segmentIntents: Record<string, Intents> = {}
  let clfDevice = 'unknown'
  let schemaVersion: string | undefined
  if (segments.length > 0) {
    // One batched call: every window and every segment; yes/no signals and choice axes per text.
    // Recipient text (known role only) is also asked how the recipient responds.
    const items = [
      ...windows.map((w) => ({ id: w.id, text: w.text })),
      ...segments.map((x) => ({ id: x.id, text: x.text, ...(x.speakerRole === 'recipient' ? { axes: [...AXES, 'recipient_response'] } : {}) })),
    ]
    if (cancel.aborted) throw new CancelledError()
    const c = await ml.classify(items, undefined, AXES, cancel)
    clfDevice = c.device
    schemaVersion = c.schemaVersion
    const byId = new Map(c.results.map((r) => [r.id, r]))
    const full = (i: Partial<Intents> | undefined): Intents | undefined =>
      i && i.requested_action && i.pressure_tactic && i.claimed_identity && i.verification_behaviour ? (i as Intents) : undefined
    windowScores = windows.map((w) => {
      const r = byId.get(w.id)!
      const intents = full(r.intents)
      return { id: w.id, segmentIds: w.segmentIds, startSeconds: w.startSeconds, endSeconds: w.endSeconds, scores: r.scores as SignalScores, ...(intents ? { intents } : {}) }
    })
    for (const x of segments) {
      const r = byId.get(x.id)!
      segmentScores[x.id] = r.scores as SignalScores
      const intents = full(r.intents)
      if (intents) segmentIntents[x.id] = intents
    }
  }
  mark('evaluating', 'understanding')

  const assessed = evaluate(segments, windowScores, segmentScores, input.languageHint, DEFAULT_THRESHOLDS, segmentIntents)
  mark('guidance', 'evaluating')

  verifyGuidanceKeys(assessed.warnings)
  const health = await ml.health().catch(() => null)
  const source: SourceInfo = {
    filename: input.filename,
    sizeBytes: input.sizeBytes,
    durationSeconds: Math.round(v.probe.durationSeconds * 100) / 100,
    format: v.type,
    channels: v.channels,
    sampleRate: v.sampleRate,
    sha256,
    channelMode: norm.channelMode,
  }
  timings.guidance = Date.now() - t
  const result: AnalysisResult = parseAnalysisResult({
    contractVersion: CONTRACT_VERSION,
    sessionId: s.id,
    source,
    transcript: { language: guessLanguage(text), text, segments: assessed.segments, timestampSource: 'model-word-timestamps' },
    windows: windowScores,
    segmentScores,
    segmentIntents,
    speakers,
    diarization,
    evidence: assessed.evidence,
    policy: assessed.policy,
    warnings: assessed.warnings,
    final: assessed.final,
    models: {
      asr: { id: health?.asr.id ?? 'ARTPARK-IISc/SraVaani-1.0', device: asrDevice, loaded: true },
      classifier: { id: health?.classifier.id ?? 'LatentAILabs/yama-indic', device: clfDevice, loaded: true, ...(schemaVersion ? { schemaVersion } : {}) },
      ...(diarization.status === 'ok' ? { diarization: { id: DIARIZATION_MODEL, device: diarization.device ?? 'unknown', loaded: true } } : {}),
    },
    timings,
    cached: false,
    createdAt: new Date().toISOString(),
  })
  if (cancel.aborted) throw new CancelledError()
  if (input.allowCache && config.demoCache) await writeCache(sha256, result)
  finish(s, result)
  return result
}

async function readCache(sha: string): Promise<AnalysisResult | null> {
  try {
    const r = parseAnalysisResult(JSON.parse(await readFile(path.join(config.demoCacheDir, `${sha}.json`), 'utf8')))
    return r.source.sha256 === sha && r.contractVersion === CONTRACT_VERSION ? r : null
  } catch {
    return null
  }
}

async function writeCache(sha: string, r: AnalysisResult) {
  await mkdir(config.demoCacheDir, { recursive: true })
  await writeFile(path.join(config.demoCacheDir, `${sha}.json`), JSON.stringify({ ...r, sessionId: '' }))
}
