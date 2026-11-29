/** Client for the local Python model service (asr/app.py). No other inference endpoint is used. */
import { readFile } from 'node:fs/promises'
import { config } from './config'
import type { ModelInfo, Signal, SignalScores, Word } from '../src/analysis/types'

export class MlError extends Error {
  code: 'ml_unreachable' | 'ml_not_ready' | 'ml_failed'
  constructor(code: MlError['code'], message: string) {
    super(message)
    this.code = code
  }
}

export interface Health {
  asr: ModelInfo['asr'] & { error?: string | null }
  classifier: ModelInfo['classifier'] & { error?: string | null }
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
  results: { id: string; scores: SignalScores }[]
  device: string
  elapsedMs: number
}

async function call<T>(path: string, init: RequestInit, timeoutMs = config.mlTimeoutMs): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${config.mlUrl}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new MlError('ml_unreachable', 'The local model service is not running.')
  }
  if (res.status === 503) throw new MlError('ml_not_ready', ((await res.json().catch(() => ({}))) as { detail?: string }).detail ?? 'Models are not loaded yet.')
  if (!res.ok) throw new MlError('ml_failed', `Model service error ${res.status}`)
  return (await res.json()) as T
}

export const ml = {
  health: () => call<Health>('/health', {}, 5000),
  async transcribe(wavPath: string): Promise<TranscribeResult> {
    const body = new FormData()
    body.append('file', new Blob([await readFile(wavPath)], { type: 'audio/wav' }), 'audio.wav')
    return call<TranscribeResult>('/transcribe', { method: 'POST', body })
  },
  classify(items: { id: string; text: string }[], signals?: Signal[]): Promise<ClassifyResult> {
    return call<ClassifyResult>('/classify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items, signals }),
    })
  },
}
