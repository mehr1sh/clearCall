import { registerPlugin } from '@capacitor/core'

export type Speed = 'slow' | 'normal' | 'fast'

export interface SpeakResult {
  /** True only when the utterance really finished (onend after onstart). */
  spoken: boolean
  /** Why nothing (or not everything) was spoken. The caller must show the text instead. */
  reason?: 'no-voice' | 'unsupported' | 'stopped' | 'error' | 'timeout'
  /**
   * What really happened (v2.1). Optional because older native builds do not report it;
   * `speak()` in index.ts always fills it in.
   *  - ended: started and finished
   *  - error: the engine reported an error (see errorDetail)
   *  - cancelled: stopped by stopSpeaking() / a newer utterance
   *  - no-voice: no voice for this language (or its base language)
   *  - unsupported: no speech engine
   *  - timeout: onstart never fired (e.g. autoplay blocked until a user gesture), or onend never came
   */
  outcome?: 'ended' | 'error' | 'cancelled' | 'no-voice' | 'unsupported' | 'timeout'
  /** onstart fired: audio really began. */
  started?: boolean
  /** Engine error code, e.g. "not-allowed", "synthesis-failed". */
  errorDetail?: string
  /** 'base' means a same-language voice for a different region (labelled fallback). */
  voiceMatch?: 'exact' | 'base'
  voiceName?: string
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
