/**
 * FFmpeg conversion to the format SraVaani expects: 16 kHz, mono, 16-bit PCM WAV.
 *
 * Stereo is inspected before downmixing. If the two channels carry different signals (low
 * correlation, e.g. one speaker per channel), each channel is kept as its own WAV so it can be
 * transcribed separately. Identical or near-identical channels are downmixed.
 */
import path from 'node:path'
import { run } from './metadata'

export interface Normalised {
  /** 16 kHz mono WAV of the whole recording (always produced, used for single-pass ASR). */
  mono: string
  /** One 16 kHz mono WAV per channel, only when channels differ. */
  channels: string[]
  channelMode: 'mono' | 'downmixed-identical' | 'downmixed' | 'split'
  correlation: number | null
}

/** Light loudness normalisation that keeps speech intact (no compression artefacts). */
const FILTER = 'loudnorm=I=-20:TP=-2:LRA=11'

async function ffmpeg(args: string[]) {
  const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args])
  if (r.code !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(0, 300)}`)
}

/** Pearson correlation and energy ratio between the two channels of a stereo file (8 kHz decode). */
export async function channelSimilarity(src: string): Promise<{ correlation: number; energyRatio: number }> {
  const r = await run('ffmpeg', ['-v', 'error', '-i', src, '-ac', '2', '-ar', '8000', '-f', 'f32le', '-'])
  if (r.code !== 0) throw new Error('decode_failed')
  const f = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.byteLength / 4))
  return similarity(f)
}

export function similarity(interleaved: Float32Array): { correlation: number; energyRatio: number } {
  const n = Math.floor(interleaved.length / 2)
  let sl = 0, sr = 0, sll = 0, srr = 0, slr = 0
  for (let i = 0; i < n; i++) {
    const l = interleaved[2 * i], r = interleaved[2 * i + 1]
    sl += l; sr += r; sll += l * l; srr += r * r; slr += l * r
  }
  if (n === 0) return { correlation: 1, energyRatio: 1 }
  const cov = slr / n - (sl / n) * (sr / n)
  const vl = sll / n - (sl / n) ** 2
  const vr = srr / n - (sr / n) ** 2
  const correlation = vl > 0 && vr > 0 ? cov / Math.sqrt(vl * vr) : 1
  const energyRatio = Math.min(vl, vr) / Math.max(vl, vr, 1e-12)
  return { correlation, energyRatio }
}

export async function normalise(src: string, dir: string, channels: number): Promise<Normalised> {
  const mono = path.join(dir, 'asr-mono.wav')
  const base = ['-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-af', FILTER]
  if (channels < 2) {
    await ffmpeg(['-i', src, ...base, mono])
    return { mono, channels: [], channelMode: 'mono', correlation: null }
  }
  const { correlation, energyRatio } = await channelSimilarity(src)
  await ffmpeg(['-i', src, ...base, mono])
  // Separate speakers per channel: weakly correlated and both channels carry real signal.
  if (correlation < 0.5 && energyRatio > 0.01) {
    const out: string[] = []
    for (let c = 0; c < Math.min(channels, 2); c++) {
      const f = path.join(dir, `asr-ch${c}.wav`)
      await ffmpeg(['-i', src, '-af', `pan=mono|c0=c${c},${FILTER}`, '-ar', '16000', '-c:a', 'pcm_s16le', f])
      out.push(f)
    }
    return { mono, channels: out, channelMode: 'split', correlation }
  }
  return { mono, channels: [], channelMode: correlation > 0.98 ? 'downmixed-identical' : 'downmixed', correlation }
}
