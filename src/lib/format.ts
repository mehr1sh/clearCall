import { API_BASE } from './api'

export function formatDuration(s: number): string {
  if (!Number.isFinite(s) || s <= 0) return '–'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

/** Host of the processing backend, shown on the consent screen. */
export function backendHost(): string {
  try {
    return new URL(API_BASE, window.location.href).host || 'this computer'
  } catch {
    return API_BASE
  }
}

/** Backend / client error code → user-facing message key (spec 9). Unknown codes never claim success. */
export type ErrorKey =
  | 'errInvalidFile' | 'errUnsupported' | 'errTooLarge' | 'errTooShort' | 'errTooLong' | 'errNetwork'
  | 'errModelUnavailable' | 'errInference' | 'errSampleMissing' | 'backendOffline'
export function errorKey(code: string | undefined): ErrorKey {
  switch (code) {
    case 'unsupported_type': return 'errUnsupported'
    case 'decode_failed': case 'empty': case 'no_file': case 'no_audio': return 'errInvalidFile'
    case 'too_large': return 'errTooLarge'
    case 'too_short': return 'errTooShort'
    case 'too_long': return 'errTooLong'
    case 'ml_unreachable': case 'ml_not_ready': case 'model_unavailable': return 'errModelUnavailable'
    case 'unknown_sample': return 'errSampleMissing'
    case 'backend_unreachable': return 'backendOffline'
    case 'network': case 'not_found': return 'errNetwork'
    default: return 'errInference'
  }
}

/** Default upload limit (server MAX_UPLOAD_MB default is 25 MB); the server stays authoritative. */
export const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 25
export const AUDIO_EXTENSIONS = ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'webm']

/** Client-side pre-check before uploading. Returns an error code or null. */
export function checkAudioFile(f: { name: string; type: string; size: number }): 'empty' | 'unsupported_type' | 'too_large' | null {
  if (f.size === 0) return 'empty'
  const ext = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase() : ''
  if (!f.type.startsWith('audio/') && !AUDIO_EXTENSIONS.includes(ext)) return 'unsupported_type'
  if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return 'too_large'
  return null
}

/**
 * Neutral sample presentation: never reveal the ground-truth label (or a title that implies it)
 * before analysis. Order is a stable hash of the id, so labels cannot be guessed from position.
 */
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
export function neutralSamples<T extends { id: string; language: string; filename: string }>(samples: T[], max = 6) {
  return [...samples].sort((a, b) => hash(a.id) - hash(b.id) || a.id.localeCompare(b.id)).slice(0, max).map((s, i) => {
    const ext = s.filename.includes('.') ? s.filename.split('.').pop()!.toLowerCase() : 'audio'
    return { sample: s, n: i + 1, displayFile: `sample-call-${i + 1}.${ext}` }
  })
}
