/**
 * HTTP API. Every session endpoint requires the session token returned on creation
 * (header `x-session-token`, or `?token=` for EventSource and <audio>, which cannot set headers).
 *
 *   GET    /api/health                 backend, FFmpeg and model readiness
 *   GET    /api/samples                local demo recordings available on this machine
 *   POST   /api/sessions               multipart `file` (+ `language`), or JSON { sampleId }
 *   GET    /api/sessions/:id/status    current real stage
 *   GET    /api/sessions/:id/events    Server-Sent Events: status updates until done/error
 *   GET    /api/sessions/:id/results   transcript, classifications, warnings
 *   GET    /api/sessions/:id/audio     original recording for playback (Range supported)
 *   POST   /api/sessions/:id/speakers  {speakerId, role}: user marks who the caller is; re-evaluates
 *   DELETE /api/sessions/:id           remove audio, transcript and results now
 */
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, open, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pipeline as streamPipeline } from 'node:stream/promises'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { config } from '../config'
import { AudioError } from '../audio/validation'
import { hasFfmpeg, probe } from '../audio/metadata'
import { CancelledError, MlError, ml } from '../ml-client'
import { runPipeline, setSpeakerRole, type PipelineInput } from '../pipeline'
import { createSession, deleteSession, fail, getOwned, sessionCount, status, type Session } from '../sessions/session-manager'
import { SPEAKER_ROLES, type ReadinessInfo, type SampleInfo, type SpeakerRole } from '../../src/analysis/types'
import type { Lang } from '../../src/i18n/types'
import { LOCALES } from '../../src/i18n'

interface ManifestEntry {
  id: string
  file: string
  language: string
  label: 'fraud' | 'legitimate'
  title?: string
  demo?: boolean
  /** Reference with speaker turns (relative to samplesRoot) and which label is the caller. */
  reference?: string | null
  callerSpeaker?: string
}

/** Dataset speaker-turn annotation for a demo sample, if the manifest provides one. */
async function annotationFor(e: ManifestEntry): Promise<PipelineInput['annotation']> {
  if (!e.reference || !e.callerSpeaker) return undefined
  const abs = path.resolve(config.samplesRoot, e.reference)
  if (!abs.startsWith(path.resolve(config.samplesRoot) + path.sep)) return undefined
  try {
    const ref = JSON.parse(await readFile(abs, 'utf8')) as { turns?: { speaker: string; start: number; end: number }[] }
    const turns = (ref.turns ?? []).filter((t) => typeof t.speaker === 'string' && Number.isFinite(t.start) && Number.isFinite(t.end))
    return turns.length ? { turns: turns.map(({ speaker, start, end }) => ({ speaker, start, end })), callerLabel: e.callerSpeaker } : undefined
  } catch {
    return undefined
  }
}

const durations = new Map<string, number>()
async function durationOf(file: string): Promise<number> {
  if (!durations.has(file)) durations.set(file, Math.round((await probe(file).catch(() => ({ durationSeconds: 0 }))).durationSeconds * 10) / 10)
  return durations.get(file)!
}

async function loadSamples(): Promise<(SampleInfo & { abs: string; entry: ManifestEntry })[]> {
  let entries: ManifestEntry[] = []
  try {
    entries = (JSON.parse(await readFile(config.samplesManifest, 'utf8')) as { samples: ManifestEntry[] }).samples
  } catch {
    return []
  }
  const out: (SampleInfo & { abs: string; entry: ManifestEntry })[] = []
  let n = 0
  for (const e of entries.filter((x) => x.demo)) {
    const abs = path.resolve(config.samplesRoot, e.file)
    if (!abs.startsWith(path.resolve(config.samplesRoot) + path.sep)) continue // no path escape
    try {
      const st = await stat(abs)
      n += 1
      // Neutral name and title: the manifest's file name and title would reveal the expected answer.
      const ext = path.extname(e.file).toLowerCase() || '.audio'
      out.push({ id: e.id, filename: `sample-call-${n}${ext}`, language: e.language, title: `Sample call ${n}`, durationSeconds: await durationOf(abs), sizeBytes: st.size, abs, entry: e })
    } catch {
      /* listed but not downloaded on this machine */
    }
  }
  return out
}

function token(req: FastifyRequest): string | undefined {
  return (req.headers['x-session-token'] as string | undefined) ?? (req.query as { token?: string }).token
}

function owned(req: FastifyRequest, reply: FastifyReply): Session | null {
  const s = getOwned((req.params as { id: string }).id, token(req))
  if (!s) {
    void reply.code(404).send({ error: { code: 'not_found', message: 'Session not found.' } })
    return null
  }
  return s
}

function start(s: Session, input: Parameters<typeof runPipeline>[1]) {
  runPipeline(s, input).catch((e: unknown) => {
    if (e instanceof CancelledError || s.abort.signal.aborted) return // session already deleted
    if (e instanceof AudioError) fail(s, e.code, e.message)
    else if (e instanceof MlError) fail(s, e.code, e.message)
    else {
      // Never log transcript or audio content; only the error type.
      console.error(`[session ${s.id.slice(0, 8)}] pipeline error: ${(e as Error).message?.slice(0, 200)}`)
      fail(s, 'internal', 'The recording could not be analysed.')
    }
  })
}

/** Only id, device, loaded and schema version leave the server: no paths, errors with paths, or tokens. */
function strip<T extends { id: string; device: string; loaded: boolean; schemaVersion?: string }>(m: T) {
  return { id: m.id, device: m.device, loaded: m.loaded, ...(m.schemaVersion ? { schemaVersion: m.schemaVersion } : {}) }
}

export async function routes(app: FastifyInstance) {
  app.get('/api/health', async (): Promise<ReadinessInfo> => {
    const h = await ml.health().catch((e: Error) => ({ error: e.message }))
    const okMl = !('error' in h)
    let diarization: ReadinessInfo['diarization'] = { status: 'disabled', device: null, model: null }
    if (config.diarizeUrl) {
      const d = await ml.diarizeHealth().catch(() => null)
      // A lazily loaded service reports loaded=false until first use but is still usable.
      diarization = d && !d.error ? { status: 'ok', device: d.device, model: d.model } : { status: 'unavailable', device: null, model: null }
    }
    return {
      backend: 'ok',
      apiBase: config.apiBase,
      ffmpeg: await hasFfmpeg(),
      ml: okMl
        ? { reachable: true, asr: strip(h.asr), classifier: strip(h.classifier) }
        : { reachable: false, asr: null, classifier: null, error: 'The local model service is not running.' },
      diarization,
      activeSessions: sessionCount(),
    }
  })

  app.get('/api/samples', async () => ({ samples: (await loadSamples()).map(({ abs: _abs, entry: _entry, ...rest }) => rest) }))

  // Preview a bundled sample before analysis (demo samples only; no path from the client is used).
  app.get('/api/samples/:id/audio', async (req, reply) => {
    const sample = (await loadSamples()).find((x) => x.id === (req.params as { id: string }).id)
    if (!sample) return reply.code(404).send({ error: { code: 'unknown_sample', message: 'That sample recording is not available on this machine.' } })
    const mime = ({ '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.ogg': 'audio/ogg' } as Record<string, string>)[path.extname(sample.abs).toLowerCase()] ?? 'application/octet-stream'
    reply.header('cache-control', 'no-store').header('content-length', sample.sizeBytes).type(mime)
    return reply.send(createReadStream(sample.abs))
  })

  app.post('/api/sessions', async (req, reply) => {
    const s = await createSession()
    const original = path.join(s.dir, 'original')
    try {
      let filename: string
      let languageHint: Lang | undefined
      let allowCache = false
      let annotation: PipelineInput['annotation']
      if (req.isMultipart()) {
        let got = false
        for await (const part of req.parts({ limits: { fileSize: config.maxUploadBytes, files: 1 } })) {
          if (part.type === 'file' && part.fieldname === 'file' && !got) {
            got = true
            filename = path.basename(part.filename || 'recording').slice(0, 120)
            await streamPipeline(part.file, createWriteStream(original, { mode: 0o600 }))
            if (part.file.truncated) throw new AudioError('too_large', `The file is larger than ${Math.round(config.maxUploadBytes / 1048576)} MB.`, 413)
            s.originalMime = part.mimetype
          } else if (part.type === 'field' && part.fieldname === 'language') {
            const v = String(part.value)
            if (v in LOCALES) languageHint = v as Lang
          }
        }
        if (!got) throw new AudioError('no_file', 'No audio file was uploaded.')
      } else {
        const body = (req.body ?? {}) as { sampleId?: string; language?: string }
        const sample = (await loadSamples()).find((x) => x.id === body.sampleId)
        if (!sample) throw new AudioError('unknown_sample', 'That sample recording is not available on this machine.', 404)
        filename = sample.filename
        await copyFile(sample.abs, original)
        if (body.language && body.language in LOCALES) languageHint = body.language as Lang
        allowCache = true
        annotation = await annotationFor(sample.entry)
      }
      const st = await stat(original)
      const fh = await open(original, 'r')
      const head = Buffer.alloc(64)
      await fh.read(head, 0, 64, 0)
      await fh.close()
      s.originalPath = original
      s.languageHint = languageHint
      start(s, { filePath: original, filename: filename!, sizeBytes: st.size, head, languageHint, allowCache, annotation })
      return reply.code(202).send({ sessionId: s.id, token: s.token, status: status(s) })
    } catch (e) {
      await deleteSession(s.id)
      if (e instanceof AudioError) return reply.code(e.status).send({ error: { code: e.code, message: e.message } })
      throw e
    }
  })

  app.get('/api/sessions/:id/status', async (req, reply) => {
    const s = owned(req, reply)
    if (s) return status(s)
  })

  app.get('/api/sessions/:id/results', async (req, reply) => {
    const s = owned(req, reply)
    if (!s) return
    if (s.state === 'error') return reply.code(422).send({ error: s.error })
    if (!s.result) return reply.code(409).send({ error: { code: 'not_ready', message: 'Analysis is still running.' }, status: status(s) })
    return s.result
  })

  app.get('/api/sessions/:id/events', async (req, reply) => {
    const s = owned(req, reply)
    if (!s) return
    reply.hijack()
    const res = reply.raw
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
    const send = (st: unknown) => res.write(`event: status\ndata: ${JSON.stringify(st)}\n\n`)
    const close = () => { s.events.off('status', onStatus); s.events.off('deleted', close); clearInterval(ping); res.end() }
    const onStatus = (st: { state: string }) => { send(st); if (st.state === 'done' || st.state === 'error') close() }
    const ping = setInterval(() => res.write(': ping\n\n'), 15000)
    s.events.on('status', onStatus)
    s.events.on('deleted', close)
    req.raw.on('close', close)
    send(status(s))
    if (s.state === 'done' || s.state === 'error') close()
  })

  app.get('/api/sessions/:id/audio', async (req, reply) => {
    const s = owned(req, reply)
    if (!s?.originalPath) return
    const size = (await stat(s.originalPath)).size
    const type = s.result?.source.format ?? 'mpeg'
    const mime = ({ wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', webm: 'audio/webm' } as Record<string, string>)[type] ?? 'application/octet-stream'
    reply.header('cache-control', 'no-store').header('accept-ranges', 'bytes').type(mime)
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '')
    if (range) {
      const startB = range[1] ? Number(range[1]) : 0
      const endB = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (startB >= size || startB > endB) return reply.code(416).header('content-range', `bytes */${size}`).send()
      reply.code(206).header('content-range', `bytes ${startB}-${endB}/${size}`).header('content-length', endB - startB + 1)
      return reply.send(createReadStream(s.originalPath, { start: startB, end: endB }))
    }
    reply.header('content-length', size)
    return reply.send(createReadStream(s.originalPath))
  })

  app.post('/api/sessions/:id/speakers', async (req, reply) => {
    const s = owned(req, reply)
    if (!s) return
    if (!s.result) return reply.code(409).send({ error: { code: 'not_ready', message: 'Analysis is still running.' } })
    const body = (req.body ?? {}) as { speakerId?: unknown; role?: unknown }
    if (typeof body.speakerId !== 'string' || !SPEAKER_ROLES.includes(body.role as SpeakerRole)) {
      return reply.code(400).send({ error: { code: 'bad_request', message: 'Send {speakerId, role} with role caller, recipient or unknown.' } })
    }
    try {
      s.result = setSpeakerRole(s.result, body.speakerId, body.role as SpeakerRole, s.languageHint as Lang | undefined)
    } catch (e) {
      if ((e as Error).message === 'unknown_speaker') return reply.code(404).send({ error: { code: 'unknown_speaker', message: 'That speaker is not in this recording.' } })
      throw e
    }
    return s.result
  })

  app.delete('/api/sessions/:id', async (req, reply) => {
    const s = owned(req, reply)
    if (!s) return
    await deleteSession(s.id)
    return reply.code(204).send()
  })
}
