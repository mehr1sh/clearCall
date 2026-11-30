import os from 'node:os'
import path from 'node:path'

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d)

export const config = {
  port: num(process.env.API_PORT, 8787),
  host: process.env.API_HOST ?? '127.0.0.1',
  /** Python model service (FastAPI). In Docker Compose this is http://ml:8001. */
  mlUrl: process.env.ML_URL ?? 'http://127.0.0.1:8001',
  /** Optional pyannote diarization service (e.g. http://127.0.0.1:8002). Unset/empty: diarization 'skipped'. */
  diarizeUrl: process.env.DIARIZE_URL ?? '',
  diarizeTimeoutMs: num(process.env.DIARIZE_TIMEOUT_SECONDS, 300) * 1000,
  /** Public base the frontend uses; shown on the consent screen. */
  apiBase: process.env.PUBLIC_API_BASE ?? '/api',
  maxUploadBytes: num(process.env.MAX_UPLOAD_MB, 25) * 1024 * 1024,
  maxDurationSeconds: num(process.env.MAX_DURATION_SECONDS, 300),
  minDurationSeconds: 1,
  /** Isolated per-session temp dirs live here; wiped on startup and by the reaper. */
  tmpRoot: process.env.SESSION_TMP_DIR ?? path.join(os.tmpdir(), 'clearcall-sessions'),
  sessionTtlMs: num(process.env.SESSION_TTL_MINUTES, 30) * 60_000,
  /** Local demo recordings (gitignored). Only these may use the analysis cache. */
  samplesManifest: process.env.SAMPLES_MANIFEST ?? path.resolve('datasets/manifest.json'),
  samplesRoot: process.env.SAMPLES_ROOT ?? path.resolve('datasets'),
  /** Explicit demo cache for bundled samples, keyed by file hash. Off for uploads, always. */
  demoCache: process.env.DEMO_CACHE === '1',
  demoCacheDir: process.env.DEMO_CACHE_DIR ?? path.resolve('.cache/analysis'),
  mlTimeoutMs: num(process.env.ML_TIMEOUT_SECONDS, 600) * 1000,
}
