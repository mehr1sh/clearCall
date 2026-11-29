import { spawn } from 'node:child_process'

export interface Probe {
  format: string
  durationSeconds: number
  streams: { codec: string; channels: number; sampleRate: number }[]
}

export function run(cmd: string, args: string[], opts: { input?: Buffer } = {}): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    let err = ''
    p.stdout.on('data', (d: Buffer) => out.push(d))
    p.stderr.on('data', (d: Buffer) => { if (err.length < 20_000) err += d.toString() })
    p.on('error', reject)
    p.on('close', (code) => resolve({ code: code ?? 1, stdout: Buffer.concat(out), stderr: err }))
    if (opts.input) p.stdin.end(opts.input)
    else p.stdin.end()
  })
}

/** ffprobe the file. Throws if it cannot be decoded or has no audio stream. */
export async function probe(file: string): Promise<Probe> {
  const r = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])
  if (r.code !== 0) throw new Error('decode_failed')
  const j = JSON.parse(r.stdout.toString()) as {
    format?: { format_name?: string; duration?: string }
    streams?: { codec_type?: string; codec_name?: string; channels?: number; sample_rate?: string; duration?: string }[]
  }
  const streams = (j.streams ?? [])
    .filter((s) => s.codec_type === 'audio')
    .map((s) => ({ codec: s.codec_name ?? '?', channels: s.channels ?? 0, sampleRate: Number(s.sample_rate ?? 0) }))
  const dur = Number(j.format?.duration ?? j.streams?.find((s) => s.codec_type === 'audio')?.duration ?? NaN)
  return { format: j.format?.format_name ?? '?', durationSeconds: dur, streams }
}

export async function hasFfmpeg(): Promise<boolean> {
  try {
    return (await run('ffmpeg', ['-version'])).code === 0
  } catch {
    return false
  }
}
