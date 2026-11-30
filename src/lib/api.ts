/**
 * Client for the local ClearCall backend. The base URL is configurable (VITE_API_BASE) so the
 * Capacitor app can point at a LAN backend later; the web build uses same-origin `/api`.
 */
import type { AnalysisResult, ReadinessInfo, SampleInfo, SessionStatus, SpeakerRole } from '../analysis/types'

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '/api'

export class ApiError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 0) {
    super(message)
    this.code = code
    this.status = status
  }
}

async function json<T>(res: Response): Promise<T> {
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }
  throw new ApiError(body.error?.code ?? 'http_error', body.error?.message ?? `Request failed (${res.status})`, res.status)
}

async function req(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, init)
  } catch {
    throw new ApiError('backend_unreachable', 'The ClearCall backend is not reachable.')
  }
}

export interface Created {
  sessionId: string
  token: string
  status: SessionStatus
}

export const api = {
  health: async () => json<ReadinessInfo>(await req('/health')),
  samples: async () => (await json<{ samples: SampleInfo[] }>(await req('/samples'))).samples,
  /** Preview URL for a bundled sample (served by the local backend). */
  sampleAudioUrl: (id: string) => `${API_BASE}/samples/${encodeURIComponent(id)}/audio`,

  /** Uploads the actual recording. `onProgress` reports real upload bytes. */
  upload(file: File, language: string | null, onProgress?: (sent: number, total: number) => void, signal?: AbortSignal): Promise<Created> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${API_BASE}/sessions`)
      xhr.responseType = 'json'
      xhr.upload.onprogress = (e) => onProgress?.(e.loaded, e.total)
      xhr.onload = () => {
        if (xhr.status === 202) resolve(xhr.response as Created)
        else {
          const e = (xhr.response as { error?: { code: string; message: string } } | null)?.error
          reject(new ApiError(e?.code ?? 'upload_failed', e?.message ?? 'Upload failed.', xhr.status))
        }
      }
      xhr.onerror = () => reject(new ApiError('backend_unreachable', 'The ClearCall backend is not reachable.'))
      xhr.onabort = () => reject(new ApiError('cancelled', 'Cancelled.'))
      signal?.addEventListener('abort', () => xhr.abort())
      const fd = new FormData()
      if (language) fd.append('language', language)
      fd.append('file', file)
      xhr.send(fd)
    })
  },

  analyseSample: async (sampleId: string, language: string | null) =>
    json<Created>(await req('/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sampleId, language }) })),

  status: async (id: string, token: string) => json<SessionStatus>(await req(`/sessions/${id}/status`, { headers: { 'x-session-token': token } })),
  results: async (id: string, token: string) => json<AnalysisResult>(await req(`/sessions/${id}/results`, { headers: { 'x-session-token': token } })),
  /** User marks a speaker's role (roleSource becomes 'user_selected'); returns the re-evaluated result. */
  setSpeakerRole: async (id: string, token: string, speakerId: string, role: SpeakerRole) =>
    json<AnalysisResult>(await req(`/sessions/${id}/speakers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': token },
      body: JSON.stringify({ speakerId, role }),
    })),
  audioUrl: (id: string, token: string) => `${API_BASE}/sessions/${id}/audio?token=${encodeURIComponent(token)}`,

  /** Server-Sent Events with real stage transitions. Returns an unsubscribe function. */
  events(id: string, token: string, onStatus: (s: SessionStatus) => void, onError: () => void): () => void {
    const es = new EventSource(`${API_BASE}/sessions/${id}/events?token=${encodeURIComponent(token)}`)
    es.addEventListener('status', (e) => {
      const s = JSON.parse((e as MessageEvent<string>).data) as SessionStatus
      onStatus(s)
      if (s.state === 'done' || s.state === 'error') es.close()
    })
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) onError() }
    return () => es.close()
  },

  async remove(id: string, token: string) {
    try {
      await fetch(`${API_BASE}/sessions/${id}`, { method: 'DELETE', headers: { 'x-session-token': token }, keepalive: true })
    } catch {
      /* backend gone: its temp files are wiped on restart */
    }
  },
}
