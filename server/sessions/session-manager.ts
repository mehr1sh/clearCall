/**
 * In-memory sessions with isolated temp directories. Nothing is persisted: deleting a session,
 * its TTL expiring, or the server restarting removes the audio and transcript.
 */
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { config } from '../config'
import type { AnalysisResult, SessionState, SessionStatus, Stage } from '../../src/analysis/types'

export interface Session {
  id: string
  token: string
  dir: string
  createdAt: number
  touchedAt: number
  state: SessionState
  stage?: Stage
  error?: { code: string; message: string }
  /** Original upload, kept only for playback during the session. */
  originalPath?: string
  originalMime?: string
  result?: AnalysisResult
  /** Aborted when the session is deleted (cancel, end, expiry): stops model calls still in flight. */
  abort: AbortController
  /** Interface language hint used for keyword matching; kept so re-assessment gives the same result. */
  languageHint?: string
  events: EventEmitter
}

const sessions = new Map<string, Session>()

export async function initTmpRoot() {
  // Abandoned sessions from a previous run are removed on startup.
  await rm(config.tmpRoot, { recursive: true, force: true })
  await mkdir(config.tmpRoot, { recursive: true, mode: 0o700 })
}

export async function createSession(): Promise<Session> {
  const id = randomUUID()
  const dir = path.join(config.tmpRoot, id)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const s: Session = {
    id,
    token: randomBytes(24).toString('base64url'),
    dir,
    createdAt: Date.now(),
    touchedAt: Date.now(),
    state: 'uploading',
    stage: 'uploading',
    events: new EventEmitter(),
    abort: new AbortController(),
  }
  s.events.setMaxListeners(20)
  sessions.set(id, s)
  return s
}

/** Returns the session only when the caller presents its token (session ownership). */
export function getOwned(id: string, token: string | undefined): Session | null {
  const s = sessions.get(id)
  if (!s || !token) return null
  const a = Buffer.from(s.token)
  const b = Buffer.from(token)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  s.touchedAt = Date.now()
  return s
}

export function setStage(s: Session, stage: Stage) {
  s.state = stage
  s.stage = stage
  s.events.emit('status', status(s))
}

export function finish(s: Session, result: AnalysisResult) {
  s.result = result
  s.state = 'done'
  s.events.emit('status', status(s))
}

export function fail(s: Session, code: string, message: string) {
  s.state = 'error'
  s.error = { code, message }
  s.events.emit('status', status(s))
}

export function status(s: Session): SessionStatus {
  return { sessionId: s.id, state: s.state, stage: s.stage, error: s.error }
}

export async function deleteSession(id: string) {
  const s = sessions.get(id)
  sessions.delete(id)
  if (s) {
    s.abort.abort()
    s.events.emit('deleted')
    s.events.removeAllListeners()
    s.result = undefined
  }
  await rm(path.join(config.tmpRoot, id), { recursive: true, force: true })
}

export async function reap(now = Date.now()) {
  for (const s of sessions.values()) {
    if (now - s.touchedAt > config.sessionTtlMs) await deleteSession(s.id)
  }
}

export function sessionCount() {
  return sessions.size
}

export async function deleteAll() {
  for (const id of [...sessions.keys()]) await deleteSession(id)
}
