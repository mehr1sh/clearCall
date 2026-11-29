import { WebPlugin } from '@capacitor/core'
import type { ClearCallSpeechPlugin, RecognitionResult, SpeakResult, SpeechCapabilities } from './plugin'

// Minimal typing for the Web Speech recognition API, including Chrome's on-device extension.
interface Recog {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  processLocally?: boolean
  start(): void
  abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}
interface RecogCtor {
  new (): Recog
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>
}

const recogCtor = (): RecogCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecogCtor; webkitSpeechRecognition?: RecogCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

const synth = (): SpeechSynthesis | undefined => ('speechSynthesis' in window ? window.speechSynthesis : undefined)

/** Voices load asynchronously in some browsers. */
function voices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth()
  if (!s) return Promise.resolve([])
  const now = s.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => resolve(s.getVoices())
    s.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1000)
  })
}

/** Exact language match only: never speak Tamil text with, say, a Hindi voice. */
const voiceFor = (all: SpeechSynthesisVoice[], tag: string) => {
  const lang = tag.slice(0, 2).toLowerCase()
  const match = all.filter((v) => v.lang.replace('_', '-').toLowerCase().split('-')[0] === lang)
  return match.find((v) => v.localService) ?? match[0]
}

/**
 * Browser fallback used by the web / Docker build.
 * Recognition is only enabled where the browser can guarantee on-device processing
 * (Chrome's `processLocally`); otherwise voice commands are reported unavailable.
 */
export class ClearCallSpeechWeb extends WebPlugin implements ClearCallSpeechPlugin {
  private recog: Recog | null = null
  private finishRecog: ((r: RecognitionResult) => void) | null = null
  private finishSpeak: ((r: SpeakResult) => void) | null = null

  async speak({ text, language, rate }: { text: string; language: string; rate: number }): Promise<SpeakResult> {
    const s = synth()
    if (!s) return { spoken: false, reason: 'unsupported' }
    const voice = voiceFor(await voices(), language)
    if (!voice) return { spoken: false, reason: 'no-voice' }
    this.finishSpeak?.({ spoken: false, reason: 'stopped' })
    s.cancel()
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = voice.lang
      u.voice = voice
      u.rate = rate
      this.finishSpeak = resolve
      u.onend = () => { this.finishSpeak = null; resolve({ spoken: true }) }
      u.onerror = (e) => { this.finishSpeak = null; resolve({ spoken: false, reason: e.error === 'interrupted' || e.error === 'canceled' ? 'stopped' : 'error' }) }
      s.speak(u)
    })
  }

  async stopSpeaking() {
    synth()?.cancel()
    this.finishSpeak?.({ spoken: false, reason: 'stopped' })
    this.finishSpeak = null
  }

  private async onDeviceAvailable(language: string): Promise<boolean> {
    const C = recogCtor()
    if (!C?.available) return false
    try {
      return (await C.available({ langs: [language], processLocally: true })) === 'available'
    } catch {
      return false
    }
  }

  async startCommandRecognition({ language }: { language: string }): Promise<RecognitionResult> {
    const C = recogCtor()
    if (!C || !(await this.onDeviceAvailable(language))) return { status: 'unavailable', reason: 'on-device-unavailable' }
    if (this.recog) return { status: 'busy' }
    await this.stopSpeaking()
    return new Promise((resolve) => {
      const r = new C()
      r.lang = language
      r.processLocally = true
      r.interimResults = false
      r.maxAlternatives = 5
      let result: RecognitionResult = { status: 'no-match' }
      r.onresult = (e) => {
        const alts = Array.from(e.results[0] ?? [])
        result = { status: 'ok', alternatives: alts.map((a) => a.transcript), confidences: alts.map((a) => a.confidence) }
      }
      r.onerror = (e) => {
        result = e.error === 'not-allowed' ? { status: 'denied' } : e.error === 'aborted' ? { status: 'cancelled' } : e.error === 'no-speech' ? { status: 'no-match' } : { status: 'error', reason: e.error }
      }
      r.onend = () => { this.recog = null; this.finishRecog = null; resolve(result) }
      this.recog = r
      this.finishRecog = resolve
      try { r.start() } catch { this.recog = null; resolve({ status: 'error' }) }
    })
  }

  async stopCommandRecognition() {
    this.recog?.abort()
    this.recog = null
    this.finishRecog?.({ status: 'cancelled' })
    this.finishRecog = null
  }

  async getSpeechCapabilities({ language }: { language: string }): Promise<SpeechCapabilities> {
    const all = await voices()
    return {
      tts: !!synth(),
      ttsVoiceForLanguage: !!voiceFor(all, language),
      recognition: await this.onDeviceAvailable(language),
      microphone: 'unknown',
    }
  }

  async getAvailableLanguages() {
    return { tts: [...new Set((await voices()).map((v) => v.lang))], recognition: [] }
  }

  async dial({ number }: { number: string }) {
    window.location.href = `tel:${number.replace(/[^\d+]/g, '')}`
  }
}
