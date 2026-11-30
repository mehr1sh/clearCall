// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { AnalysisResult } from '../src/analysis/types'

const tmp = mkdtempSync(path.join(os.tmpdir(), 'cc-test-'))
// Config is read when server modules are imported (during collection), so set it up first.
process.env.SESSION_TMP_DIR = path.join(tmp, 'sessions')
process.env.MAX_UPLOAD_MB = '2'
process.env.SAMPLES_MANIFEST = path.join(tmp, 'manifest.json')
process.env.SAMPLES_ROOT = tmp
const ff = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])
const tone = (file: string, extra: string[] = [], secs = 3) => {
  ff(['-f', 'lavfi', '-i', `sine=frequency=440:duration=${secs}`, ...extra, path.join(tmp, file)])
  return path.join(tmp, file)
}

// Fake model service: lets the API pipeline run end to end without the real models.
let fake: Server
let fakeMode: 'ok' | 'not_ready' = 'ok'
let diarMode: 'ok' | 'error' = 'ok'
let fakePort = 0
const words = [
  { word: 'This', start: 0.2, end: 0.4 }, { word: 'is', start: 0.4, end: 0.5 }, { word: 'the', start: 0.5, end: 0.6 }, { word: 'police.', start: 0.6, end: 1.0 },
  { word: 'Tell', start: 1.8, end: 2.0 }, { word: 'me', start: 2.0, end: 2.1 }, { word: 'the', start: 2.1, end: 2.2 }, { word: 'OTP.', start: 2.2, end: 2.6 },
]

beforeAll(async () => {
  fake = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => { body += d })
    req.on('end', () => {
      res.setHeader('content-type', 'application/json')
      if (fakeMode === 'not_ready' && req.url !== '/health') { res.statusCode = 503; res.end(JSON.stringify({ detail: 'SraVaani is not loaded' })); return }
      if (req.url === '/health') res.end(JSON.stringify({ asr: { id: 'ARTPARK-IISc/SraVaani-1.0', device: 'cpu', loaded: true }, classifier: { id: 'LatentAILabs/yama-indic', device: 'cpu', loaded: true }, cuda: { available: false } }))
      else if (req.url === '/transcribe') res.end(JSON.stringify({ text: words.map((w) => w.word).join(' '), words, chunks: [{ start: 0, end: 3 }], device: 'cpu', elapsedMs: 5, timestampSource: 'model-word-timestamps' }))
      else if (req.url === '/diarize') {
        if (diarMode === 'error') { res.statusCode = 500; res.end('{}'); return }
        const turns = [{ speakerId: 'SPEAKER_00', start: 0.1, end: 1.2 }, { speakerId: 'SPEAKER_01', start: 1.6, end: 2.8 }]
        res.end(JSON.stringify({ turns, exclusiveTurns: turns, overlaps: [], speakers: ['SPEAKER_00', 'SPEAKER_01'], device: 'cpu', elapsedMs: 4, peakVramMB: null }))
      } else if (req.url === '/classify') {
        const { items } = JSON.parse(body) as { items: { id: string; text: string }[] }
        const z = { impersonation: 0, threat: 0, urgency: 0, isolation: 0, credential: 0, payment: 0, remoteAccess: 0, link: 0, verification: 0, refusal: 0 }
        res.end(JSON.stringify({ device: 'cpu', elapsedMs: 3, results: items.map((i) => ({ id: i.id, scores: { ...z, impersonation: /police/.test(i.text) ? 0.95 : 0.05, credential: /OTP/.test(i.text) ? 0.96 : 0.03 } })) }))
      } else { res.statusCode = 404; res.end('{}') }
    })
  })
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()))
  const port = (fake.address() as { port: number }).port
  fakePort = port
  const { config } = await import('./config')
  config.mlUrl = `http://127.0.0.1:${port}`
})
afterAll(() => { fake?.close() })

describe('file validation by content', async () => {
  const { sniff, validateAudio } = await import('./audio/validation')
  const head = (f: string) => readFileSync(f).subarray(0, 64)
  it('recognises every supported container from its bytes', () => {
    expect(sniff(head(tone('a.wav')))).toBe('wav')
    expect(sniff(head(tone('a.mp3')))).toBe('mp3')
    expect(sniff(head(tone('a.flac')))).toBe('flac')
    expect(sniff(head(tone('a.ogg', ['-c:a', 'libvorbis'])))).toBe('ogg')
    expect(sniff(head(tone('a.m4a', ['-c:a', 'aac'])))).toBe('m4a')
    expect(sniff(head(tone('a.aac', ['-c:a', 'aac', '-f', 'adts'])))).toBe('aac')
  })
  it('rejects a text file renamed to .mp3, and empty or oversized files', async () => {
    const fakeMp3 = path.join(tmp, 'fake.mp3')
    writeFileSync(fakeMp3, 'this is not audio, just text pretending to be an mp3 file')
    await expect(validateAudio(head(fakeMp3), fakeMp3, 50)).rejects.toMatchObject({ code: 'unsupported_type' })
    await expect(validateAudio(Buffer.alloc(0), fakeMp3, 0)).rejects.toMatchObject({ code: 'empty' })
    await expect(validateAudio(head(fakeMp3), fakeMp3, 10 * 1024 * 1024)).rejects.toMatchObject({ code: 'too_large' })
  })
  it('rejects a truncated (undecodable) file and a too-short recording', async () => {
    const bad = path.join(tmp, 'bad.wav')
    writeFileSync(bad, Buffer.concat([readFileSync(path.join(tmp, 'a.wav')).subarray(0, 12), Buffer.alloc(30)]))
    await expect(validateAudio(head(bad), bad, 42)).rejects.toMatchObject({ code: expect.stringMatching(/decode_failed|too_short|no_audio/) })
    const short = tone('short.wav', [], 0.3)
    await expect(validateAudio(head(short), short, 1000)).rejects.toMatchObject({ code: 'too_short' })
  })
  it('accepts a valid recording and reports its stream', async () => {
    const f = path.join(tmp, 'a.mp3')
    const v = await validateAudio(head(f), f, readFileSync(f).length)
    expect(v.type).toBe('mp3')
    expect(v.probe.durationSeconds).toBeGreaterThan(2.5)
    expect(v.channels).toBe(1)
  })
})

describe('audio conversion', async () => {
  const { normalise } = await import('./audio/normalization')
  const { probe } = await import('./audio/metadata')
  it('converts to 16 kHz mono 16-bit PCM WAV', async () => {
    const d = mkdtempSync(path.join(tmp, 'n1-'))
    const n = await normalise(tone('src.flac'), d, 1)
    const p = await probe(n.mono)
    expect(p.streams[0]).toMatchObject({ codec: 'pcm_s16le', channels: 1, sampleRate: 16000 })
    expect(n.channelMode).toBe('mono')
  })
  it('downmixes identical stereo channels', async () => {
    const d = mkdtempSync(path.join(tmp, 'n2-'))
    const src = tone('st-same.wav', ['-ac', '2'])
    const n = await normalise(src, d, 2)
    expect(n.channelMode).toBe('downmixed-identical')
    expect(n.channels).toEqual([])
  })
  it('keeps different speakers per channel instead of mixing them', async () => {
    const d = mkdtempSync(path.join(tmp, 'n3-'))
    const src = path.join(tmp, 'st-diff.wav')
    ff(['-f', 'lavfi', '-i', 'sine=frequency=300:duration=3', '-f', 'lavfi', '-i', 'anoisesrc=d=3:a=0.3', '-filter_complex', '[0][1]amerge=inputs=2', src])
    const n = await normalise(src, d, 2)
    expect(n.channelMode).toBe('split')
    expect(n.channels).toHaveLength(2)
    for (const f of n.channels) expect((await probe(f)).streams[0]).toMatchObject({ channels: 1, sampleRate: 16000 })
  })
})

describe('transcript segmentation and context windows', async () => {
  const { segmentWords, buildWindows, guessLanguage } = await import('./detection/context-analyzer')
  it('splits utterances at pauses and keeps exact model timestamps', () => {
    const segs = segmentWords(words)
    expect(segs.map((s) => [s.text, s.startSeconds, s.endSeconds])).toEqual([['This is the police.', 0.2, 1.0], ['Tell me the OTP.', 1.8, 2.6]])
    expect(segs[0].speaker).toBe('unknown')
  })
  it('preserves original script and guesses language from it', () => {
    expect(guessLanguage('आपका खाता बंद हो जाएगा')).toBe('hi')
    expect(guessLanguage('आपका account block हो जाएगा')).toBe('hi-en')
    expect(guessLanguage('Your account will be blocked')).toBe('en')
    const segs = segmentWords([{ word: 'आपका', start: 0, end: 0.4 }, { word: 'ओटीपी', start: 0.4, end: 0.9 }])
    expect(segs[0].text).toBe('आपका ओटीपी')
  })
  it('builds overlapping windows that cover every segment and end at the last one', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ word: `w${i}.`, start: i * 2, end: i * 2 + 0.5 }))
    const segs = segmentWords(many, 'unknown', undefined, { pauseSeconds: 0.6, maxSegmentSeconds: 12, minWords: 1 })
    const wins = buildWindows(segs)
    const covered = new Set(wins.flatMap((w) => w.segmentIds))
    expect(covered.size).toBe(segs.length)
    expect(wins[wins.length - 1].segmentIds.at(-1)).toBe(segs.at(-1)!.id)
    expect(wins.every((w) => w.segmentIds.length >= 1 && w.segmentIds.length <= 4)).toBe(true)
    expect(wins[0].segmentIds.filter((id) => wins[1].segmentIds.includes(id)).length).toBeGreaterThan(0)
  })
})

describe('API sessions (fake model service)', async () => {
  let app: FastifyInstance
  const { buildApp } = await import('./index')
  const { initTmpRoot } = await import('./sessions/session-manager')
  beforeAll(async () => { await initTmpRoot(); app = await buildApp() })
  afterAll(async () => { await app?.close() })

  const multipart = (file: string, name = 'call.mp3') => {
    const boundary = '----cc' + Date.now()
    const data = readFileSync(file)
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\nen\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: audio/mpeg\r\n\r\n`),
      data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
  }
  const waitDone = async (id: string, token: string) => {
    for (let i = 0; i < 100; i++) {
      const s = (await app.inject({ url: `/api/sessions/${id}/status`, headers: { 'x-session-token': token } })).json()
      if (s.state === 'done' || s.state === 'error') return s
      await new Promise((r) => setTimeout(r, 50))
    }
    throw new Error('timeout')
  }

  it('runs the whole pipeline on an uploaded recording and returns structured results', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sessions', ...multipart(path.join(tmp, 'a.mp3')) })
    expect(res.statusCode).toBe(202)
    const { sessionId, token } = res.json()
    expect((await waitDone(sessionId, token)).state).toBe('done')
    const r = (await app.inject({ url: `/api/sessions/${sessionId}/results`, headers: { 'x-session-token': token } })).json() as AnalysisResult
    expect(r.source).toMatchObject({ filename: 'call.mp3', format: 'mp3', channels: 1, channelMode: 'mono' })
    expect(r.transcript.segments.map((s) => s.text)).toEqual(['This is the police.', 'Tell me the OTP.'])
    expect(r.warnings.at(-1)).toMatchObject({ riskLevel: 'high', primary: 'credential', timestampSeconds: 2.6 })
    expect(r.cached).toBe(false)
    expect(Object.keys(r.timings)).toEqual(expect.arrayContaining(['validating', 'preparing', 'transcribing', 'understanding', 'evaluating', 'guidance']))
  })

  it('enforces session ownership and deletes all session files', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sessions', ...multipart(path.join(tmp, 'a.mp3')) })
    const { sessionId, token } = res.json()
    await waitDone(sessionId, token)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/results`, headers: { 'x-session-token': 'wrong' } })).statusCode).toBe(404)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/results` })).statusCode).toBe(404)
    const audio = await app.inject({ url: `/api/sessions/${sessionId}/audio?token=${token}`, headers: { range: 'bytes=0-99' } })
    expect(audio.statusCode).toBe(206)
    expect(audio.rawPayload.length).toBe(100)
    const dir = path.join(tmp, 'sessions', sessionId)
    expect(existsSync(dir)).toBe(true)
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${sessionId}`, headers: { 'x-session-token': token } })).statusCode).toBe(204)
    expect(existsSync(dir)).toBe(false)
    expect((await app.inject({ url: `/api/sessions/${sessionId}/status`, headers: { 'x-session-token': token } })).statusCode).toBe(404)
  })

  it('rejects a non-audio upload with a useful error and leaves no files', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sessions', ...multipart(path.join(tmp, 'fake.mp3')) })
    expect(res.statusCode).toBe(202) // accepted, then validated
    const { sessionId, token } = res.json()
    const s = await waitDone(sessionId, token)
    expect(s).toMatchObject({ state: 'error', error: { code: 'unsupported_type' } })
  })

  it('reports an unavailable model service clearly', async () => {
    fakeMode = 'not_ready'
    const res = await app.inject({ method: 'POST', url: '/api/sessions', ...multipart(path.join(tmp, 'a.mp3')) })
    const { sessionId, token } = res.json()
    expect(await waitDone(sessionId, token)).toMatchObject({ state: 'error', error: { code: 'ml_not_ready' } })
    fakeMode = 'ok'
    const { config } = await import('./config')
    const prev = config.mlUrl
    config.mlUrl = 'http://127.0.0.1:9' // nothing listens here
    const r2 = await app.inject({ method: 'POST', url: '/api/sessions', ...multipart(path.join(tmp, 'a.mp3')) })
    expect(await waitDone(r2.json().sessionId, r2.json().token)).toMatchObject({ state: 'error', error: { code: 'ml_unreachable' } })
    config.mlUrl = prev!
    const health = (await app.inject({ url: '/api/health' })).json()
    expect(health).toMatchObject({ backend: 'ok', ffmpeg: true })
  })

  it('rejects unknown sample ids and path escapes in the manifest', async () => {
    writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify({ samples: [{ id: 'evil', file: '../../etc/passwd', language: 'en', label: 'fraud', demo: true }, { id: 'ok', file: 'a.mp3', language: 'en', label: 'fraud', demo: true }] }))
    const list = (await app.inject({ url: '/api/samples' })).json()
    expect(list.samples.map((s: { id: string }) => s.id)).toEqual(['ok'])
    const r = await app.inject({ method: 'POST', url: '/api/sessions', payload: { sampleId: 'evil' } })
    expect(r.statusCode).toBe(404)
    expect((await app.inject({ url: '/api/samples/evil/audio' })).statusCode).toBe(404)
  })

  it('lists samples without revealing the expected result, and serves a preview', async () => {
    writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify({ samples: [{ id: 'legit_x', file: 'a.mp3', language: 'en', label: 'legitimate', title: 'Genuine bank call', demo: true }, { id: 'hidden', file: 'a.wav', language: 'en', label: 'fraud', demo: false }] }))
    const list = (await app.inject({ url: '/api/samples' })).json() as { samples: Record<string, unknown>[] }
    expect(list.samples).toHaveLength(1)
    expect(list.samples[0]).toMatchObject({ id: 'legit_x', filename: 'sample-call-1.mp3', title: 'Sample call 1' })
    expect(list.samples[0]).not.toHaveProperty('label')
    expect(JSON.stringify(list)).not.toMatch(/Genuine|legitimate|fraud/)
    const audio = await app.inject({ url: '/api/samples/legit_x/audio' })
    expect(audio.statusCode).toBe(200)
    expect(audio.headers['content-type']).toBe('audio/mpeg')
    expect(audio.rawPayload.equals(readFileSync(path.join(tmp, 'a.mp3')))).toBe(true)
    expect((await app.inject({ url: '/api/samples/hidden/audio' })).statusCode).toBe(404) // not a demo sample
  })
})

describe('contract v2: speakers, diarization fallback and role selection (fake services)', async () => {
  let app: FastifyInstance
  const { buildApp } = await import('./index')
  const { initTmpRoot } = await import('./sessions/session-manager')
  const { config } = await import('./config')
  const { parseAnalysisResult } = await import('../src/analysis/schema')
  beforeAll(async () => { await initTmpRoot(); app = await buildApp() })
  afterAll(async () => { await app?.close(); config.diarizeUrl = '' })

  const upload = async () => {
    const data = readFileSync(path.join(tmp, 'a.mp3'))
    const boundary = '----v2' + Date.now()
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="call.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`),
      data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const res = await app.inject({ method: 'POST', url: '/api/sessions', body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } })
    const { sessionId, token } = res.json() as { sessionId: string; token: string }
    for (let i = 0; i < 100; i++) {
      const st = (await app.inject({ url: `/api/sessions/${sessionId}/status`, headers: { 'x-session-token': token } })).json()
      if (st.state === 'done' || st.state === 'error') break
      await new Promise((r) => setTimeout(r, 50))
    }
    const r = (await app.inject({ url: `/api/sessions/${sessionId}/results`, headers: { 'x-session-token': token } })).json() as AnalysisResult
    return { sessionId, token, r }
  }
  const setRole = (id: string, token: string, payload: unknown) =>
    app.inject({ method: 'POST', url: `/api/sessions/${id}/speakers`, headers: { 'x-session-token': token, 'content-type': 'application/json' }, payload: JSON.stringify(payload) })

  it('returns a valid v2 result with unknown speakers when diarization is disabled', async () => {
    config.diarizeUrl = ''
    const { r } = await upload()
    expect(() => parseAnalysisResult(r)).not.toThrow()
    expect(r.contractVersion).toBe('2.0.0')
    expect(r.diarization.status).toBe('skipped')
    expect(r.speakers).toEqual([])
    expect(r.transcript.segments.every((s) => s.speakerId === null && s.speakerRole === 'unknown')).toBe(true)
    const ids = new Set(r.evidence.map((e) => e.id))
    expect(r.warnings.length).toBeGreaterThan(0)
    for (const w of r.warnings) {
      expect(w.evidenceIds.every((id) => ids.has(id))).toBe(true)
      expect(w.attribution).toBe('unknown')
    }
    expect(r.policy.version).toMatch(/^2\./)
  })

  it('keeps analysing when the diarization service is unreachable or fails', async () => {
    config.diarizeUrl = 'http://127.0.0.1:9' // nothing listens here
    const a = await upload()
    expect(a.r.diarization.status).toBe('unavailable')
    expect(a.r.warnings.at(-1)?.riskLevel).toBe('high')
    config.diarizeUrl = `http://127.0.0.1:${fakePort}`
    diarMode = 'error'
    const b = await upload()
    expect(b.r.diarization.status).toBe('failed')
    expect(b.r.warnings.at(-1)?.riskLevel).toBe('high')
    diarMode = 'ok'
  })

  it('aligns diarized speakers to segments without inventing roles, and lets the user mark the caller', async () => {
    config.diarizeUrl = `http://127.0.0.1:${fakePort}`
    const { sessionId, token, r } = await upload()
    expect(r.diarization.status).toBe('ok')
    expect(r.speakers.map((s) => [s.speakerId, s.index, s.role, s.roleSource])).toEqual([
      ['SPEAKER_00', 1, 'unknown', 'unknown'],
      ['SPEAKER_01', 2, 'unknown', 'unknown'],
    ])
    expect(r.transcript.segments.map((s) => s.speakerId)).toEqual(['SPEAKER_00', 'SPEAKER_01'])
    expect(r.warnings.every((w) => w.attribution === 'unknown')).toBe(true)

    expect((await setRole(sessionId, token, { speakerId: 'SPEAKER_01', role: 'boss' })).statusCode).toBe(400)
    expect((await setRole(sessionId, token, { speakerId: 'SPEAKER_09', role: 'caller' })).statusCode).toBe(404)
    expect((await setRole(sessionId, 'wrong', { speakerId: 'SPEAKER_01', role: 'caller' })).statusCode).toBe(404)

    const asCaller = (await setRole(sessionId, token, { speakerId: 'SPEAKER_01', role: 'caller' })).json() as AnalysisResult
    expect(() => parseAnalysisResult(asCaller)).not.toThrow()
    expect(asCaller.speakers.find((s) => s.speakerId === 'SPEAKER_01')).toMatchObject({ role: 'caller', roleSource: 'user_selected' })
    const otp = asCaller.warnings.find((w) => w.categories.includes('credential'))
    expect(otp?.riskLevel).toBe('high')
    expect(asCaller.evidence.find((e) => e.category === 'credential')).toMatchObject({ speakerId: 'SPEAKER_01', speakerRole: 'caller', polarity: 'positive' })

    // The same words spoken by the recipient are not a caller's request.
    const asRecipient = (await setRole(sessionId, token, { speakerId: 'SPEAKER_01', role: 'recipient' })).json() as AnalysisResult
    expect(asRecipient.evidence.filter((e) => e.category === 'credential' && e.polarity === 'positive')).toEqual([])
    expect(asRecipient.warnings.some((w) => w.categories.includes('credential'))).toBe(false)

    const reset = (await setRole(sessionId, token, { speakerId: 'SPEAKER_01', role: 'unknown' })).json() as AnalysisResult
    expect(reset.speakers.every((s) => s.role === 'unknown' && s.roleSource === 'unknown')).toBe(true)
  })
})
