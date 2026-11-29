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
import { ml } from './ml-client'
import { finish, setStage, type Session } from './sessions/session-manager'
import type { AnalysisResult, ContextWindow, Segment, SignalScores, SourceInfo, Stage } from '../src/analysis/types'
import type { Lang } from '../src/i18n/types'

export interface PipelineInput {
  filePath: string
  filename: string
  sizeBytes: number
  head: Buffer
  languageHint?: Lang
  /** Only bundled demo samples may use the cache. */
  allowCache: boolean
}

export async function sha256File(file: string): Promise<string> {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

export async function runPipeline(s: Session, input: PipelineInput): Promise<AnalysisResult> {
  const timings: Partial<Record<Stage, number>> = {}
  let t = Date.now()
  const mark = (next: Stage | null, done: Stage) => {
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

  // Separate channels are transcribed separately; speaker labels follow channels only then.
  let segments: Segment[]
  let text: string
  let asrDevice = 'unknown'
  if (norm.channelMode === 'split') {
    const parts = await Promise.all(norm.channels.map((f) => ml.transcribe(f)))
    asrDevice = parts[0].device
    segments = parts
      .flatMap((p, c) => segmentWords(p.words, c === 0 ? 'speaker1' : 'speaker2', c, undefined, `segment_ch${c}`))
      .sort((a, b) => a.startSeconds - b.startSeconds)
      .map((seg, i) => ({ ...seg, id: `segment_${String(i + 1).padStart(3, '0')}` }))
    text = segments.map((x) => x.text).join(' ')
  } else {
    const r = await ml.transcribe(norm.mono)
    asrDevice = r.device
    segments = segmentWords(r.words)
    text = r.text
  }
  mark('understanding', 'transcribing')

  const windows = buildWindows(segments)
  let windowScores: ContextWindow[] = []
  const segmentScores: Record<string, SignalScores> = {}
  let clfDevice = 'unknown'
  if (segments.length > 0) {
    // One batched call: every window and every segment, all questions answered per text.
    const items = [...windows.map((w) => ({ id: w.id, text: w.text })), ...segments.map((x) => ({ id: x.id, text: x.text }))]
    const c = await ml.classify(items)
    clfDevice = c.device
    const byId = new Map(c.results.map((r) => [r.id, r.scores]))
    windowScores = windows.map((w) => ({ id: w.id, segmentIds: w.segmentIds, startSeconds: w.startSeconds, endSeconds: w.endSeconds, scores: byId.get(w.id)! }))
    for (const x of segments) segmentScores[x.id] = byId.get(x.id)!
  }
  mark('evaluating', 'understanding')

  const assessed = evaluate(segments, windowScores, segmentScores, input.languageHint)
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
  const result: AnalysisResult = {
    sessionId: s.id,
    source,
    transcript: { language: guessLanguage(text), text, segments: assessed.segments, timestampSource: 'model-word-timestamps' },
    windows: windowScores,
    segmentScores,
    warnings: assessed.warnings,
    final: assessed.final,
    models: {
      asr: { id: health?.asr.id ?? 'ARTPARK-IISc/SraVaani-1.0', device: asrDevice, loaded: true },
      classifier: { id: health?.classifier.id ?? 'LatentAILabs/yama-indic', device: clfDevice, loaded: true },
    },
    timings,
    cached: false,
    createdAt: new Date().toISOString(),
  }
  if (input.allowCache && config.demoCache) await writeCache(sha256, result)
  finish(s, result)
  return result
}

async function readCache(sha: string): Promise<AnalysisResult | null> {
  try {
    const r = JSON.parse(await readFile(path.join(config.demoCacheDir, `${sha}.json`), 'utf8')) as AnalysisResult
    return r.source.sha256 === sha ? r : null
  } catch {
    return null
  }
}

async function writeCache(sha: string, r: AnalysisResult) {
  await mkdir(config.demoCacheDir, { recursive: true })
  await writeFile(path.join(config.demoCacheDir, `${sha}.json`), JSON.stringify({ ...r, sessionId: '' }))
}
