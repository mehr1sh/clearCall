import { registerPlugin } from '@capacitor/core'

export type Speed = 'slow' | 'normal' | 'fast'

export interface SpeakResult {
  spoken: boolean
  /** Why nothing was spoken. The caller must show the text instead. */
  reason?: 'no-voice' | 'unsupported' | 'stopped' | 'error'
}

export interface RecognitionResult {
  status: 'ok' | 'no-match' | 'unavailable' | 'denied' | 'cancelled' | 'busy' | 'error'
  alternatives?: string[]
  confidences?: number[]
  /** Machine-readable detail, e.g. "on-device-unavailable", "language-not-installed". */
  reason?: string
}

export interface SpeechCapabilities {
  /** Text-to-speech engine present. */
  tts: boolean
  /** An offline voice for the requested language is installed. */
  ttsVoiceForLanguage: boolean
  /** On-device command recognition can be attempted for the requested language. */
  recognition: boolean
  microphone: 'granted' | 'denied' | 'prompt' | 'unknown'
}

/**
 * Native speech bridge. Implemented in Kotlin on Android (ClearCallSpeechPlugin.kt)
 * and with the Web Speech API in browsers (web.ts).
 */
export interface ClearCallSpeechPlugin {
  speak(options: { text: string; language: string; rate: number }): Promise<SpeakResult>
  stopSpeaking(): Promise<void>
  startCommandRecognition(options: { language: string }): Promise<RecognitionResult>
  stopCommandRecognition(): Promise<void>
  getSpeechCapabilities(options: { language: string }): Promise<SpeechCapabilities>
  getAvailableLanguages(): Promise<{ tts: string[]; recognition: string[] }>
  /** Open the dialler with the number filled in (ACTION_DIAL). Never places a call. */
  dial(options: { number: string }): Promise<void>
}

export const ClearCallSpeech = registerPlugin<ClearCallSpeechPlugin>('ClearCallSpeech', {
  web: () => import('./web').then((m) => new m.ClearCallSpeechWeb()),
})
