import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { channelStats, normalise } from './normalization'
import { probe } from './metadata'

const tmp = mkdtempSync(path.join(tmpdir(), 'cc-norm-'))
const ff = (args: string[]) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args])
  if (r.status !== 0) throw new Error(String(r.stderr))
}

describe('stereo normalisation keeps per-channel copies', () => {
  it('split stereo: mono mix + two 16 kHz channel files + stats; original untouched', async () => {
    const src = path.join(tmp, 'diff.wav')
    ff(['-f', 'lavfi', '-i', 'sine=frequency=300:duration=3', '-f', 'lavfi', '-i', 'anoisesrc=d=3:a=0.3', '-filter_complex', '[0][1]amerge=inputs=2', '-ar', '44100', src])
    const before = readFileSync(src)
    const d = mkdtempSync(path.join(tmp, 'a-'))
    const n = await normalise(src, d, 2)
    expect(n.channelMode).toBe('split')
    expect(n.channels).toEqual(n.channelFiles)
    expect(n.channelFiles).toHaveLength(2)
    expect((await probe(n.mono)).streams[0]).toMatchObject({ channels: 1, sampleRate: 16000, codec: 'pcm_s16le' })
    for (const f of n.channelFiles) expect((await probe(f)).streams[0]).toMatchObject({ channels: 1, sampleRate: 16000, codec: 'pcm_s16le' })
    expect(n.channelStats.map((s) => s.channel)).toEqual([0, 1])
    for (const s of n.channelStats) {
      expect(s.rmsDb).toBeLessThan(0)
      expect(s.peakDb).toBeGreaterThanOrEqual(s.rmsDb)
      expect(s.activeRatio).toBeGreaterThan(0.9)
    }
    expect(n.energyRatio).toBeGreaterThan(0)
    expect(readFileSync(src).equals(before)).toBe(true)
    expect(n.mono.startsWith(d) && !n.channelFiles.includes(src)).toBe(true)
  })

  it('identical stereo: still downmixed for ASR (channels=[]) but channel files are preserved', async () => {
    const src = path.join(tmp, 'same.wav')
    ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-ac', '2', src])
    const n = await normalise(src, mkdtempSync(path.join(tmp, 'b-')), 2)
    expect(n.channelMode).toBe('downmixed-identical')
    expect(n.channels).toEqual([])
    expect(n.channelFiles).toHaveLength(2)
    for (const f of n.channelFiles) expect(statSync(f).size).toBeGreaterThan(1000)
    expect(n.channelStats).toHaveLength(2)
  })

  it('one silent channel: reports it inactive and does not split', async () => {
    const src = path.join(tmp, 'onesided.wav')
    ff(['-f', 'lavfi', '-i', 'sine=frequency=300:duration=2', '-af', 'pan=stereo|c0=c0|c1=0*c0', src])
    const n = await normalise(src, mkdtempSync(path.join(tmp, 'c-')), 2)
    expect(n.channelMode).not.toBe('split')
    expect(n.channelStats[0].activeRatio).toBeGreaterThan(0.9)
    expect(n.channelStats[1].activeRatio).toBe(0)
  })

  it('mono input: no channel files, null stereo fields', async () => {
    const src = path.join(tmp, 'mono.wav')
    ff(['-f', 'lavfi', '-i', 'sine=frequency=300:duration=1', src])
    const n = await normalise(src, mkdtempSync(path.join(tmp, 'd-')), 1)
    expect(n).toMatchObject({ channelMode: 'mono', channels: [], channelFiles: [], channelStats: [], energyRatio: null, correlation: null })
  })

  it('channelStats on a known buffer', () => {
    const f = new Float32Array(16000 * 2)
    for (let i = 0; i < 16000; i++) f[2 * i] = 0.5
    const [a, b] = [channelStats(f, 0), channelStats(f, 1)]
    expect(a.rmsDb).toBeCloseTo(-6, 0)
    expect(a.peakDb).toBeCloseTo(-6, 0)
    expect(a.activeRatio).toBe(1)
    expect(b.activeRatio).toBe(0)
  })
})
