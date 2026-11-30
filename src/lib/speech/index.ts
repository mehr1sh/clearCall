import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ClearCallSpeech, type RecognitionResult, type SpeakResult, type SpeechCapabilities, type Speed } from './plugin'
import { checkVoice, type VoiceState, type VoiceStatus } from './voices'

export type { RecognitionResult, SpeakResult, SpeechCapabilities, Speed, VoiceState, VoiceStatus }
export type SpeakOutcome = NonNullable<SpeakResult['outcome']>

/** Fill in `outcome`/`started` for plugins (older Android builds) that only report spoken/reason. */
export function normaliseSpeakResult(r: SpeakResult): SpeakResult {
  if (r.outcome) return { ...r, started: r.started ?? r.outcome === 'ended' }
  const outcome: SpeakOutcome = r.spoken ? 'ended'
    : r.reason === 'stopped' ? 'cancelled'
    : r.reason === 'no-voice' || r.reason === 'unsupported' || r.reason === 'timeout' ? r.reason
    : 'error'
  return { ...r, outcome, started: r.started ?? r.spoken }
}

export const RATE: Record<Speed, number> = { slow: 0.8, normal: 1, fast: 1.2 }

// Tiny observable for "is ClearCall speaking right now", used by the voice bars.
let speaking = false
const listeners = new Set<(v: boolean) => void>()
const setSpeaking = (v: boolean) => { speaking = v; listeners.forEach((l) => l(v)) }

/**
 * All calls below are wrapped so a native failure can never crash the UI:
 * every failure resolves to a "not spoken" / "unavailable" result instead of throwing.
 */
let speakTicket = 0

export async function speak(text: string, language: string, speed: Speed): Promise<SpeakResult> {
  const ticket = ++speakTicket
  setSpeaking(true)
  try {
    return normaliseSpeakResult(await ClearCallSpeech.speak({ text, language, rate: RATE[speed] }))
  } catch (err) {
    return { spoken: false, reason: 'error', outcome: 'error', started: false, errorDetail: String(err) }
  } finally {
    // A newer utterance may have started meanwhile; only it may clear the flag.
    if (ticket === speakTicket) setSpeaking(false)
  }
}

export async function stopSpeaking() {
  speakTicket++
  setSpeaking(false)
  try { await ClearCallSpeech.stopSpeaking() } catch { /* nothing to stop */ }
}

export async function startCommandRecognition(language: string): Promise<RecognitionResult> {
  try {
    return await ClearCallSpeech.startCommandRecognition({ language })
  } catch {
    return { status: 'error' }
  }
}

export async function stopCommandRecognition() {
  try { await ClearCallSpeech.stopCommandRecognition() } catch { /* ignore */ }
}

export async function getSpeechCapabilities(language: string): Promise<SpeechCapabilities> {
  try {
    return await ClearCallSpeech.getSpeechCapabilities({ language })
  } catch {
    return { tts: false, ttsVoiceForLanguage: false, recognition: false, microphone: 'unknown' }
  }
}

export async function getAvailableLanguages() {
  try { return await ClearCallSpeech.getAvailableLanguages() } catch { return { tts: [], recognition: [] } }
}

export async function dial(number: string) {
  try { await ClearCallSpeech.dial({ number }) } catch { /* no dialler on this device */ }
}

export function useSpeaking() {
  const [v, setV] = useState(speaking)
  useEffect(() => { listeners.add(setV); return () => { listeners.delete(setV) } }, [])
  return v
}

/** Capabilities for the selected language, refreshed when it changes. */
export function useSpeechCapabilities(language: string) {
  const [caps, setCaps] = useState<SpeechCapabilities | null>(null)
  useEffect(() => {
    let live = true
    getSpeechCapabilities(language).then((c) => live && setCaps(c))
    return () => { live = false }
  }, [language])
  return caps
}

/**
 * Voice status for a BCP-47 tag. Browser: real voice list (waits for 'voiceschanged').
 * Native Android: derived from the plugin's capability report (no voice names available there).
 */
export async function getVoiceStatus(language: string): Promise<VoiceStatus> {
  try {
    if (Capacitor.isNativePlatform()) {
      const c = await ClearCallSpeech.getSpeechCapabilities({ language })
      return { state: !c.tts ? 'unsupported' : c.ttsVoiceForLanguage ? 'available' : 'unavailable', language }
    }
    return await checkVoice(language)
  } catch {
    return { state: 'unavailable', language }
  }
}

/** Voice status for the selected language; 'loading' until the check settles, re-checked on change. */
export function useVoiceStatus(language: string): VoiceStatus {
  const [st, setSt] = useState<VoiceStatus | null>(null)
  useEffect(() => {
    let live = true
    getVoiceStatus(language).then((v) => live && setSt(v))
    return () => { live = false }
  }, [language])
  return st && st.language === language ? st : { state: 'loading', language }
}
