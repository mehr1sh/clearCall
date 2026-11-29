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
