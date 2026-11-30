/** Client for the local Python model service (asr/app.py). No other inference endpoint is used. */
import { readFile } from 'node:fs/promises'
import { config } from './config'
import type { z } from 'zod'
import type { Intents, ModelInfo, Signal, SignalScores, Word } from '../src/analysis/types'
import { ClassifyResponseSchema, DiarizeResponseSchema, TranscribeResponseSchema } from '../src/analysis/schema'

export class MlError extends Error {
  code: 'ml_unreachable' | 'ml_not_ready' | 'ml_failed'
  constructor(code: MlError['code'], message: string) {
    super(message)
    this.code = code
  }
}

export interface Health {
  asr: ModelInfo['asr'] & { error?: string | null }
  classifier: ModelInfo['classifier'] & { error?: string | null; schemaVersion?: string }
  cuda: { available: boolean; name?: string }
}

export interface TranscribeResult {
  text: string
  words: Word[]
  chunks: { start: number; end: number }[]
  device: string
  elapsedMs: number
  timestampSource: string
}

export interface ClassifyResult {
  results: { id: string; scores: SignalScores; intents?: Partial<Intents> }[]
  device: string
  elapsedMs: number
  schemaVersion?: string
}

export type DiarizeResult = z.infer<typeof DiarizeResponseSchema>

/** Validate a model-service response against the contract; a mismatch is a service failure. */
function check<T>(schema: z.ZodTypeAny, data: unknown, what: string): T {
  const r = schema.safeParse(data)
  if (!r.success) throw new MlError('ml_failed', `${what} response did not match the contract: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`)
  return r.data as T
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled')
  }
}

async function call<T>(path: string, init: RequestInit, timeoutMs = config.mlTimeoutMs, base = config.mlUrl, cancel?: AbortSignal): Promise<T> {
  if (cancel?.aborted) throw new CancelledError()
  let res: Response
  try {
    const signal = cancel ? AbortSignal.any([AbortSignal.timeout(timeoutMs), cancel]) : AbortSignal.timeout(timeoutMs)
    res = await fetch(`${base}${path}`, { ...init, signal })
  } catch {
    if (cancel?.aborted) throw new CancelledError()
    throw new MlError('ml_unreachable', 'The local model service is not running.')
  }
  if (res.status === 503) throw new MlError('ml_not_ready', ((await res.json().catch(() => ({}))) as { detail?: string }).detail ?? 'Models are not loaded yet.')
  if (!res.ok) throw new MlError('ml_failed', `Model service error ${res.status}`)
  return (await res.json()) as T
}

export const ml = {
  health: () => call<Health>('/health', {}, 5000),
  async transcribe(wavPath: string, cancel?: AbortSignal): Promise<TranscribeResult> {
    const body = new FormData()
    body.append('file', new Blob([await readFile(wavPath)], { type: 'audio/wav' }), 'audio.wav')
    return check(TranscribeResponseSchema, await call<unknown>('/transcribe', { method: 'POST', body }, config.mlTimeoutMs, config.mlUrl, cancel), 'transcribe')
  },
  async classify(items: { id: string; text: string; axes?: string[] }[], signals?: Signal[], axes?: string[], cancel?: AbortSignal): Promise<ClassifyResult> {
    const r = await call<unknown>(
      '/classify',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items, signals, axes }) },
      config.mlTimeoutMs,
      config.mlUrl,
      cancel,
    )
    return check(ClassifyResponseSchema, r, 'classify')
  },
  /** Optional speaker diarization (pyannote service). Throws MlError when unavailable; callers degrade. */
  async diarize(wavPath: string, cancel?: AbortSignal): Promise<DiarizeResult> {
    if (!config.diarizeUrl) throw new MlError('ml_unreachable', 'Diarization is disabled.')
    const body = new FormData()
    body.append('file', new Blob([await readFile(wavPath)], { type: 'audio/wav' }), 'audio.wav')
    const r = await call<unknown>('/diarize', { method: 'POST', body }, config.diarizeTimeoutMs, config.diarizeUrl, cancel)
    return check(DiarizeResponseSchema, r, 'diarize')
  },
  diarizeHealth: () => call<{ model: string; device: string; loaded: boolean; error?: string | null }>('/health', {}, 3000, config.diarizeUrl),
}
