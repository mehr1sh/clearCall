// @vitest-environment node
/**
 * Session cleanup and log privacy (spec v2.1 sections 9 and 12, "Session").
 * Runs the real API (Fastify inject) against a fake model service, and checks the session temp dirs on disk.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'

const tmp = mkdtempSync(path.join(os.tmpdir(), 'cc-cleanup-'))
// Config is read when server modules are imported, so the environment is set first.
process.env.SESSION_TMP_DIR = path.join(tmp, 'sessions')
process.env.SESSION_TTL_MINUTES = '0.001' // 60 ms idle TTL
process.env.SAMPLES_MANIFEST = path.join(tmp, 'manifest.json')
process.env.SAMPLES_ROOT = tmp
process.env.DIARIZE_URL = ''
const ROOT = process.env.SESSION_TMP_DIR

// Distinctive words: if any of these show up in a log line, transcript content leaked.
const SECRET_WORDS = ['Zanzibarquokka', 'Pelicanfortyseven', 'OTP']
const words = [
  { word: 'Zanzibarquokka', start: 0.2, end: 0.8 }, { word: 'bank', start: 0.8, end: 1.0 },
  { word: 'Pelicanfortyseven', start: 1.6, end: 2.2 }, { word: 'OTP.', start: 2.2, end: 2.6 },
]

let fake: Server
/** When set, /transcribe waits until release() is called (to DELETE while the pipeline is running). */
let hold: Promise<void> | null = null
let release: () => void = () => {}
let transcribeStarted: () => void = () => {}
let transcribeCalls = 0
let classifyCalls = 0

const audio = path.join(tmp, 'call.wav')
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', audio])

const logged: string[] = []
const capture = (...a: unknown[]) => { logged.push(a.map(String).join(' ')) }

beforeAll(async () => {
  for (const m of ['log', 'error', 'warn', 'info', 'debug'] as const) vi.spyOn(console, m).mockImplementation(capture)
  const out = process.stdout.write.bind(process.stdout)
  vi.spyOn(process.stdout, 'write').mockImplementation(((c: string | Uint8Array, ...r: unknown[]) => { logged.push(String(c)); return (out as (...x: unknown[]) => boolean)(c, ...r) }) as typeof process.stdout.write)
  fake = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => { body += d })
    req.on('end', async () => {
      res.setHeader('content-type', 'application/json')
      if (req.url === '/health') return res.end(JSON.stringify({ asr: { id: 'asr', device: 'cpu', loaded: true }, classifier: { id: 'clf', device: 'cpu', loaded: true }, cuda: { available: false } }))
      if (req.url === '/transcribe') {
        transcribeCalls++
        transcribeStarted()
        if (hold) await hold
        return res.end(JSON.stringify({ text: words.map((w) => w.word).join(' '), words, chunks: [{ start: 0, end: 3 }], device: 'cpu', elapsedMs: 5, timestampSource: 'model-word-timestamps' }))
      }
      if (req.url === '/classify') {
        classifyCalls++
        const { items } = JSON.parse(body) as { items: { id: string; text: string }[] }
        const z = { impersonation: 0.9, threat: 0, urgency: 0, isolation: 0, credential: 0.95, payment: 0, remoteAccess: 0, link: 0, verification: 0, refusal: 0 }
        return res.end(JSON.stringify({ device: 'cpu', elapsedMs: 3, results: items.map((i) => ({ id: i.id, scores: z })) }))
      }
      res.statusCode = 404
      res.end('{}')
    })
  })
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()))
  const { config } = await import('./config')
  config.mlUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}`
})
afterAll(() => {
  release()
  fake?.close()
  vi.restoreAllMocks()
})

describe('session cleanup', async () => {
  let app: FastifyInstance
  const { buildApp } = await import('./index')
  const sm = await import('./sessions/session-manager')
  const { config } = await import('./config')

  const upload = async () => {
    const boundary = '----cleanup'
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="call.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
      readFileSync(audio),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const res = await app.inject({ method: 'POST', url: '/api/sessions', body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } })
    expect(res.statusCode).toBe(202)
    return res.json() as { sessionId: string; token: string }
  }
  const waitState = async (id: string, token: string, want: string[]) => {
    for (let i = 0; i < 300; i++) {
      const r = await app.inject({ url: `/api/sessions/${id}/status`, headers: { 'x-session-token': token } })
      if (r.statusCode === 200 && want.includes(r.json().state)) return r.json().state as string
      await new Promise((x) => setTimeout(x, 20))
    }
    throw new Error(`session never reached ${want.join('/')}`)
  }
  const dirOf = (id: string) => path.join(ROOT, id)
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  beforeAll(async () => { await sm.initTmpRoot(); app = await buildApp() })
  afterAll(async () => { await sm.deleteAll(); await app?.close() })

  it('uses the TTL from SESSION_TTL_MINUTES', () => {
    expect(config.sessionTtlMs).toBe(60)
  })

  it('startup wipes leftovers from a previous run (initTmpRoot)', async () => {
    const left = path.join(ROOT, 'old-session-from-crash')
    mkdirSync(left, { recursive: true })
    writeFileSync(path.join(left, 'original.wav'), readFileSync(audio))
    writeFileSync(path.join(left, 'transcript.json'), '{"text":"Zanzibarquokka"}')
    await sm.initTmpRoot()
    expect(existsSync(left)).toBe(false)
    expect(existsSync(ROOT)).toBe(true)
    expect(readdirSync(ROOT)).toEqual([])
  })

  it('explicit DELETE removes the upload, normalised audio and results', async () => {
    const { sessionId, token } = await upload()
    expect(await waitState(sessionId, token, ['done', 'error'])).toBe('done')
    const files = readdirSync(dirOf(sessionId))
    expect(files.length).toBeGreaterThan(0) // the original upload and normalised audio live here during the session
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${sessionId}`, headers: { 'x-session-token': token } })).statusCode).toBe(204)
    expect(existsSync(dirOf(sessionId))).toBe(false)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/results`, headers: { 'x-session-token': token } })).statusCode).toBe(404)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/audio?token=${token}` })).statusCode).toBe(404)
  })

  it('pagehide / refresh style delete (keepalive DELETE, and token in the query string) also removes everything', async () => {
    const a = await upload()
    await waitState(a.sessionId, a.token, ['done', 'error'])
    // What the frontend's pagehide handler sends: fetch(DELETE, { keepalive: true, headers: { x-session-token } }).
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${a.sessionId}`, headers: { 'x-session-token': a.token } })).statusCode).toBe(204)
    expect(existsSync(dirOf(a.sessionId))).toBe(false)
    // A beacon-like client that cannot set headers passes ?token=.
    const b = await upload()
    await waitState(b.sessionId, b.token, ['done', 'error'])
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${b.sessionId}?token=${b.token}` })).statusCode).toBe(204)
    expect(existsSync(dirOf(b.sessionId))).toBe(false)
    // Wrong token: nothing is deleted and nothing is revealed.
    const c = await upload()
    await waitState(c.sessionId, c.token, ['done', 'error'])
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${c.sessionId}`, headers: { 'x-session-token': 'nope' } })).statusCode).toBe(404)
    expect(existsSync(dirOf(c.sessionId))).toBe(true)
    await app.inject({ method: 'DELETE', url: `/api/sessions/${c.sessionId}`, headers: { 'x-session-token': c.token } })
  })

  it('cancel during processing: DELETE while the pipeline runs leaves no files, and the dir is not recreated later', async () => {
    hold = new Promise<void>((r) => { release = r })
    const started = new Promise<void>((r) => { transcribeStarted = r })
    const before = classifyCalls
    const { sessionId, token } = await upload()
    await started // the pipeline is now inside ASR, after normalisation wrote files into the session dir
    expect(existsSync(dirOf(sessionId))).toBe(true)
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${sessionId}`, headers: { 'x-session-token': token } })).statusCode).toBe(204)
    expect(existsSync(dirOf(sessionId))).toBe(false)
    // Let the model call return; the abandoned pipeline must not write anything back to disk.
    hold = null
    release()
    transcribeStarted = () => {}
    await sleep(500)
    expect(existsSync(dirOf(sessionId))).toBe(false)
    expect(readdirSync(ROOT).filter((d) => d === sessionId)).toEqual([])
    expect((await app.inject({ url: `/api/sessions/${sessionId}/status`, headers: { 'x-session-token': token } })).statusCode).toBe(404)
    // The cancelled pipeline stops: the transcript is never sent to the classifier.
    expect(classifyCalls - before).toBe(0)
  })

  it('idle TTL expiry: the reaper deletes a session nobody touched', async () => {
    const { sessionId, token } = await upload()
    await waitState(sessionId, token, ['done', 'error'])
    expect(existsSync(dirOf(sessionId))).toBe(true)
    await sleep(config.sessionTtlMs + 40)
    await sm.reap()
    expect(existsSync(dirOf(sessionId))).toBe(false)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/status`, headers: { 'x-session-token': token } })).statusCode).toBe(404)
  })

  it('a session in use is not reaped (touching it renews the TTL)', async () => {
    const { sessionId, token } = await upload()
    await waitState(sessionId, token, ['done', 'error'])
    await sm.reap(Date.now() + config.sessionTtlMs / 2)
    expect(existsSync(dirOf(sessionId))).toBe(true)
    await app.inject({ method: 'DELETE', url: `/api/sessions/${sessionId}`, headers: { 'x-session-token': token } })
  })

  it('backend shutdown (deleteAll) removes every live session', async () => {
    const a = await upload(), b = await upload()
    await waitState(a.sessionId, a.token, ['done', 'error'])
    await waitState(b.sessionId, b.token, ['done', 'error'])
    await sm.deleteAll()
    expect(sm.sessionCount()).toBe(0)
    expect(readdirSync(ROOT)).toEqual([])
  })

  it('an upload rejected as invalid leaves no session dir behind', async () => {
    const boundary = '----bad'
    const body = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.mp3"\r\nContent-Type: audio/mpeg\r\n\r\nnot audio at all, just text\r\n--${boundary}--\r\n`)
    const res = await app.inject({ method: 'POST', url: '/api/sessions', body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } })
    // Either rejected at upload, or accepted and failed in validation; in both cases the content must not linger after delete.
    if (res.statusCode === 202) {
      const { sessionId, token } = res.json() as { sessionId: string; token: string }
      expect(await waitState(sessionId, token, ['error', 'done'])).toBe('error')
      await app.inject({ method: 'DELETE', url: `/api/sessions/${sessionId}`, headers: { 'x-session-token': token } })
    }
    expect(readdirSync(ROOT)).toEqual([])
  })

  it('no transcript text, tokens or audio bytes were written to the logs', () => {
    expect(transcribeCalls).toBeGreaterThan(0)
    const all = logged.filter((l) => !l.startsWith('[test-info]')).join('\n')
    for (const w of SECRET_WORDS) expect(all).not.toContain(w)
    expect(all).not.toMatch(/RIFF|WAVEfmt/)
  })
})
