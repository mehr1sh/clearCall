/**
 * Spoken-warning playback coordination (spec 6.2).
 *
 * Framework-free state machine: the recording player and the speech engine are injected,
 * so the rules below are unit-tested without a browser. `useWarningPlayback` wires it into React.
 *
 * Rules
 *  - Warning due: pause the recording (remember whether it was playing), then speak.
 *  - Never speak while the recording is playing: if it cannot be paused, the warning is not spoken.
 *  - After speech ends or errors, resume ONLY if this playback is still current, the recording was
 *    playing before, the user did not pause/play meanwhile, the session is active and the page visible.
 *  - Each warning id is announced once. It is re-announced only after the user seeks to before it.
 *  - User pause during speech: cancel speech, stay paused.
 *  - User play during speech: cancel speech (the recording must not be talked over).
 *  - End session / language change / page hidden: cancel speech, do not resume.
 *    After the page is hidden, the recording resumes only when the user presses play.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { SpeakResult } from './speech'

export interface PlaybackDeps {
  /** Is the original recording currently playing? */
  isMediaPlaying(): boolean
  pauseMedia(): void
  playMedia(): void | Promise<void>
  /** Speak `text`; must resolve (never reject) with what really happened. */
  speak(text: string): Promise<SpeakResult>
  cancelSpeech(): void | Promise<void>
}

export interface WarningItem {
  id: string
  /** Position in the recording (seconds) where the warning became due. */
  at: number
  text: string
}

export type PlaybackPhase = 'idle' | 'speaking' | 'ended'

export interface PlaybackSnapshot {
  phase: PlaybackPhase
  /** Warning being spoken (or last spoken). Stays set so the warning remains visible. */
  current: WarningItem | null
  /** Outcome of the most recent utterance. */
  lastResult: SpeakResult | null
  /** Why the recording was not resumed after the last utterance, if it was not. */
  heldReason: null | 'user-paused' | 'user-played' | 'session-ended' | 'hidden' | 'language-changed' | 'was-not-playing' | 'superseded'
  hidden: boolean
}

type Cancel = Exclude<PlaybackSnapshot['heldReason'], null | 'was-not-playing'>

export class WarningPlayback {
  private snap: PlaybackSnapshot = { phase: 'idle', current: null, lastResult: null, heldReason: null, hidden: false }
  private listeners = new Set<() => void>()
  private announced = new Map<string, number>()
  private ticket = 0
  private wasPlaying = false
  private cancelReason: Cancel | null = null

  private deps: PlaybackDeps
  constructor(deps: PlaybackDeps) { this.deps = deps }

  getSnapshot = (): PlaybackSnapshot => this.snap
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  private set(p: Partial<PlaybackSnapshot>) { this.snap = { ...this.snap, ...p }; this.listeners.forEach((l) => l()) }

  get speaking() { return this.snap.phase === 'speaking' }
  hasAnnounced(id: string) { return this.announced.has(id) }

  /**
   * A warning became due. Returns the speech result, or null when it was not spoken
   * (duplicate, session ended, page hidden, or the recording could not be paused).
   */
  async warningDue(w: WarningItem): Promise<SpeakResult | null> {
    if (this.snap.phase === 'ended' || this.snap.hidden) return null
    if (this.announced.has(w.id)) return null
    this.announced.set(w.id, w.at)

    // A newer warning supersedes one still being spoken; the original "was playing" survives.
    const already = this.speaking
    if (already) {
      this.cancelReason = 'superseded'
      this.ticket++
      await this.deps.cancelSpeech()
    } else {
      this.wasPlaying = this.deps.isMediaPlaying()
    }
    if (this.deps.isMediaPlaying()) this.deps.pauseMedia()
    if (this.deps.isMediaPlaying()) {
      // Could not pause: never talk over the recording. Allow a later retry.
      this.announced.delete(w.id)
      return null
    }

    const my = ++this.ticket
    this.cancelReason = null
    this.set({ phase: 'speaking', current: w, heldReason: null })
    const r = await this.deps.speak(w.text)
    if (my !== this.ticket) return r // superseded by a newer warning: it owns the resume decision

    const reason = this.cancelReason
    this.cancelReason = null
    if ((this.snap.phase as PlaybackPhase) === 'ended') { this.set({ lastResult: r }); return r }
    const resume = !reason && this.wasPlaying && !this.snap.hidden
    this.set({ phase: 'idle', lastResult: r, heldReason: resume ? null : reason ?? (this.snap.hidden ? 'hidden' : 'was-not-playing') })
    this.wasPlaying = false
    if (resume) await this.deps.playMedia()
    return r
  }

  private async cancel(reason: Cancel) {
    if (!this.speaking) return
    this.cancelReason = reason
    await this.deps.cancelSpeech()
  }

  /** User pressed pause. Cancels speech; the recording stays paused. */
  async userPause() {
    this.deps.pauseMedia()
    await this.cancel('user-paused')
  }

  /** User pressed play. Speech is cancelled first so the recording is never talked over. */
  async userPlay() {
    if (this.snap.phase === 'ended') return
    await this.cancel('user-played')
    await this.deps.playMedia()
  }

  /** User seeked to `to` seconds: warnings after that point may be announced again. */
  seeked(to: number) {
    for (const [id, at] of this.announced) if (at > to) this.announced.delete(id)
  }

  /** Language changed: stop the current utterance (it is in the old language); do not resume. */
  async languageChanged() { await this.cancel('language-changed') }

  /** Page visibility. Hidden: cancel speech, pause; no automatic resume when visible again. */
  async setHidden(hidden: boolean) {
    this.set({ hidden })
    if (hidden) {
      if (this.deps.isMediaPlaying()) this.deps.pauseMedia()
      this.wasPlaying = false
      await this.cancel('hidden')
    }
  }

  /** Session ended: cancel speech and never resume. Idempotent. */
  private endedByUnmount = false

  async endSession(o: { unmount?: boolean } = {}) {
    this.endedByUnmount = !!o.unmount && this.snap.phase !== 'ended'
    const wasSpeaking = this.speaking
    this.set({ phase: 'ended' })
    if (wasSpeaking) { this.cancelReason = 'session-ended'; await this.deps.cancelSpeech() }
  }

  /** Undo an end caused only by an unmount (StrictMode remount). */
  revive() {
    if (this.endedByUnmount && this.snap.phase === 'ended') this.set({ phase: 'idle' })
    this.endedByUnmount = false
  }

  /** Start a fresh session (e.g. after reload of a new recording). */
  reset() {
    this.ticket++
    this.announced.clear()
    this.wasPlaying = false
    this.cancelReason = null
    this.set({ phase: 'idle', current: null, lastResult: null, heldReason: null })
  }
}

/**
 * React binding. `deps` may change between renders; the latest are always used.
 * Handles document visibility and ends the session on unmount (cancelling speech).
 * Pass `language` so a change cancels the current utterance.
 */
export function useWarningPlayback(deps: PlaybackDeps, language?: string) {
  const ref = useRef(deps)
  useLayoutEffect(() => { ref.current = deps })
  const [machine] = useState(() => new WarningPlayback({
    isMediaPlaying: () => ref.current.isMediaPlaying(),
    pauseMedia: () => ref.current.pauseMedia(),
    playMedia: () => ref.current.playMedia(),
    speak: (t) => ref.current.speak(t),
    cancelSpeech: () => ref.current.cancelSpeech(),
  }))
  const snapshot = useSyncExternalStore(machine.subscribe, machine.getSnapshot, machine.getSnapshot)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const on = () => { void machine.setHidden(document.visibilityState === 'hidden') }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [machine])

  const firstLang = useRef(true)
  useEffect(() => {
    if (firstLang.current) { firstLang.current = false; return }
    void machine.languageChanged()
  }, [language, machine])

  // End on unmount. React StrictMode mounts twice in development, so a remount revives it.
  useEffect(() => {
    machine.revive()
    return () => { void machine.endSession({ unmount: true }) }
  }, [machine])

  return { machine, snapshot }
}
