/**
 * Upload validation by actual file content (magic bytes), then by decoding with ffprobe.
 * The client-supplied extension and MIME type are never trusted.
 */
import { config } from '../config'
import { probe, type Probe } from './metadata'

export type SniffedType = 'wav' | 'mp3' | 'm4a' | 'aac' | 'flac' | 'ogg' | 'webm'

export class AudioError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

export function sniff(buf: Buffer): SniffedType | null {
  if (buf.length < 12) return null
  const ascii = (o: number, n: number) => buf.toString('latin1', o, o + n)
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'wav'
  if (ascii(0, 4) === 'fLaC') return 'flac'
  if (ascii(0, 4) === 'OggS') return 'ogg'
  if (ascii(4, 4) === 'ftyp') return 'm4a' // MP4/M4A/3GP container (AAC or ALAC inside)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm'
  if (ascii(0, 3) === 'ID3') return 'mp3'
  // MPEG audio frame sync: 11 set bits. Layer bits distinguish MP3 (01) from ADTS AAC (00).
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    const layer = (buf[1] >> 1) & 0x03
    return layer === 0 ? 'aac' : 'mp3'
  }
  return null
}

export interface Validated {
  type: SniffedType
  probe: Probe
  channels: number
  sampleRate: number
}

export async function validateAudio(head: Buffer, file: string, sizeBytes: number): Promise<Validated> {
  if (sizeBytes === 0) throw new AudioError('empty', 'The file is empty.')
  if (sizeBytes > config.maxUploadBytes) {
    throw new AudioError('too_large', `The file is larger than ${Math.round(config.maxUploadBytes / 1048576)} MB.`, 413)
  }
  const type = sniff(head)
  if (!type) throw new AudioError('unsupported_type', 'This does not look like a supported audio file (WAV, MP3, M4A, AAC, FLAC or OGG).', 415)
  let p: Probe
  try {
    p = await probe(file)
  } catch {
    throw new AudioError('decode_failed', 'The recording could not be decoded. It may be damaged.')
  }
  const audio = p.streams[0]
  if (!audio || audio.channels < 1) throw new AudioError('no_audio', 'The file has no audio track.')
  if (!Number.isFinite(p.durationSeconds) || p.durationSeconds < config.minDurationSeconds) {
    throw new AudioError('too_short', 'The recording is too short to analyse.')
  }
  if (p.durationSeconds > config.maxDurationSeconds) {
    throw new AudioError('too_long', `The recording is longer than ${Math.round(config.maxDurationSeconds / 60)} minutes.`, 413)
  }
  return { type, probe: p, channels: audio.channels, sampleRate: audio.sampleRate }
}
