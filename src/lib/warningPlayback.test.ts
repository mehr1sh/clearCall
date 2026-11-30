/** Uses a MOCKED media player and MOCKED speech engine; no audio is produced. */
import { describe, expect, it } from 'vitest'
import { WarningPlayback, type PlaybackDeps } from './warningPlayback'
import type { SpeakResult } from './speech'

function rig(playing = true) {
  const log: string[] = []
  let resolveSpeak: ((r: SpeakResult) => void) | null = null
  const st = { playing, spoken: [] as string[], stuck: false }
  const deps: PlaybackDeps = {
    isMediaPlaying: () => st.playing,
    pauseMedia: () => { if (!st.stuck) st.playing = false; log.push('pause') },
    playMedia: () => { st.playing = true; log.push('play') },
    speak: (t) => {
      if (st.playing) log.push('SPOKE-OVER-MEDIA')
      st.spoken.push(t); log.push(`speak:${t}`)
      return new Promise((r) => { resolveSpeak = r })
    },
    cancelSpeech: () => { log.push('cancel'); resolveSpeak?.({ spoken: false, outcome: 'cancelled', reason: 'stopped' }); resolveSpeak = null },
  }
  const m = new WarningPlayback(deps)
  const finish = (r: SpeakResult = { spoken: true, outcome: 'ended', started: true }) => { const f = resolveSpeak; resolveSpeak = null; f?.(r) }
  const tick = () => new Promise((r) => setTimeout(r, 0))
  return { m, st, log, finish, tick }
}
const W = (id: string, at = 10, text = `warn ${id}`) => ({ id, at, text })

describe('WarningPlayback (mocked media + speech)', () => {
  it('pauses, speaks, then resumes when the recording was playing', async () => {
    const { m, st, log, finish } = rig()
    const p = m.warningDue(W('a'))
    expect(m.getSnapshot().phase).toBe('speaking')
    expect(st.playing).toBe(false)
    finish(); await p
    expect(log).toEqual(['pause', 'speak:warn a', 'play'])
    expect(st.playing).toBe(true)
    expect(m.getSnapshot().current?.id).toBe('a') // warning stays visible
  })

  it('does not resume if the recording was already paused', async () => {
    const { m, st, finish } = rig(false)
    const p = m.warningDue(W('a')); finish(); await p
    expect(st.playing).toBe(false)
    expect(m.getSnapshot().heldReason).toBe('was-not-playing')
  })

  it('resumes after a speech error too', async () => {
    const { m, st, finish } = rig()
    const p = m.warningDue(W('a')); finish({ spoken: false, outcome: 'error', errorDetail: 'synthesis-failed' })
    expect(await p).toMatchObject({ outcome: 'error' })
    expect(st.playing).toBe(true)
  })

  it('user pause during speech cancels speech and stays paused', async () => {
    const { m, st, log } = rig()
    const p = m.warningDue(W('a'))
    await m.userPause(); await p
    expect(log).toContain('cancel')
    expect(st.playing).toBe(false)
    expect(m.getSnapshot()).toMatchObject({ phase: 'idle', heldReason: 'user-paused' })
  })

  it('no resume after a manual pause even if speech later reports an error', async () => {
    const { m, st, finish } = rig()
    const p = m.warningDue(W('a'))
    await m.userPause()
    finish({ spoken: false, outcome: 'error' }); await p
    expect(st.playing).toBe(false)
  })

  it('session ended during warning: speech cancelled, never resumes', async () => {
    const { m, st, log } = rig()
    const p = m.warningDue(W('a'))
    await m.endSession(); await p
    expect(log).toContain('cancel')
    expect(st.playing).toBe(false)
    expect(m.getSnapshot().phase).toBe('ended')
    expect(await m.warningDue(W('b'))).toBeNull()
  })

  it('user play during speech cancels speech so the recording is not talked over', async () => {
    const { m, st, log } = rig()
    const p = m.warningDue(W('a'))
    await m.userPlay(); await p
    expect(log).toEqual(['pause', 'speak:warn a', 'cancel', 'play'])
    expect(st.playing).toBe(true)
  })

  it('ignores duplicate delivery of the same warning', async () => {
    const { m, st, finish, tick } = rig()
    const p = m.warningDue(W('a'))
    expect(await m.warningDue(W('a'))).toBeNull()
    finish(); await p; await tick()
    expect(await m.warningDue(W('a'))).toBeNull()
    expect(st.spoken).toEqual(['warn a'])
  })

  it('re-announces only after a seek to before the warning', async () => {
    const { m, st, finish } = rig()
    let p = m.warningDue(W('a', 10)); finish(); await p
    m.seeked(12) // seek after the warning: still announced
    expect(await m.warningDue(W('a', 10))).toBeNull()
    m.seeked(5)
    p = m.warningDue(W('a', 10)); finish(); await p
    expect(st.spoken).toEqual(['warn a', 'warn a'])
  })

  it('page hidden: cancels speech, pauses, and does not resume when visible again', async () => {
    const { m, st, log } = rig()
    const p = m.warningDue(W('a'))
    await m.setHidden(true); await p
    expect(log).toContain('cancel')
    expect(st.playing).toBe(false)
    await m.setHidden(false)
    expect(st.playing).toBe(false)
    const p2 = m.warningDue(W('b'))
    expect(m.getSnapshot().phase).toBe('speaking') // later warnings are spoken again once visible
    await m.endSession(); await p2
  })

  it('does not speak while hidden', async () => {
    const { m, st } = rig()
    await m.setHidden(true)
    expect(await m.warningDue(W('a'))).toBeNull()
    expect(st.spoken).toEqual([])
  })

  it('language change cancels current speech and does not resume', async () => {
    const { m, st } = rig()
    const p = m.warningDue(W('a'))
    await m.languageChanged(); await p
    expect(st.playing).toBe(false)
    expect(m.getSnapshot().heldReason).toBe('language-changed')
  })

  it('never speaks while the recording keeps playing (pause failed)', async () => {
    const { m, st, log } = rig()
    st.stuck = true
    expect(await m.warningDue(W('a'))).toBeNull()
    expect(log).not.toContain('SPOKE-OVER-MEDIA')
    expect(m.hasAnnounced('a')).toBe(false)
  })

  it('a newer warning supersedes the current one and resume still happens once', async () => {
    const { m, st, log, finish } = rig()
    const p1 = m.warningDue(W('a', 10))
    const p2 = m.warningDue(W('b', 11))
    await p1; await Promise.resolve()
    finish(); await p2
    expect(st.spoken).toEqual(['warn a', 'warn b'])
    expect(log.filter((l) => l === 'play')).toHaveLength(1)
    expect(st.playing).toBe(true)
  })
})
