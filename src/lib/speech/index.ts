import { useEffect, useState } from 'react'
import { ClearCallSpeech, type RecognitionResult, type SpeakResult, type SpeechCapabilities, type Speed } from './plugin'

export type { RecognitionResult, SpeakResult, SpeechCapabilities, Speed }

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
    return await ClearCallSpeech.speak({ text, language, rate: RATE[speed] })
  } catch {
    return { spoken: false, reason: 'error' }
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
