import { WebPlugin } from '@capacitor/core'
import { getSynth, loadVoices, selectVoice } from './voices'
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

const synth = getSynth

/** Time allowed for onstart after speak(); browsers silently queue speech before a user gesture. */
export const START_TIMEOUT_MS = 4000
/** Generous upper bound for one utterance (Chrome sometimes never fires onend). */
const maxDurationMs = (text: string, rate: number) => 15000 + (text.length * 180) / Math.max(rate, 0.5)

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
    if (!s || typeof SpeechSynthesisUtterance === 'undefined') return { spoken: false, reason: 'unsupported', outcome: 'unsupported', started: false }
    const all = (await loadVoices(s)) ?? []
    const m = selectVoice(all, language)
    if (m.match === 'none') return { spoken: false, reason: 'no-voice', outcome: 'no-voice', started: false }
    const voice = m.voice
    // Settle any utterance still pending as cancelled before starting a new one.
    this.finishSpeak?.({ spoken: false, reason: 'stopped', outcome: 'cancelled' })
    this.finishSpeak = null
    s.cancel()
    return new Promise((resolve) => {
      let started = false
      let done = false
      const timers: ReturnType<typeof setTimeout>[] = []
      const finish = (r: SpeakResult) => {
        if (done) return
        done = true
        timers.forEach(clearTimeout)
        if (this.finishSpeak === finishCb) this.finishSpeak = null
        resolve({ ...r, started, voiceMatch: m.match, voiceName: voice.name })
      }
      const finishCb = (r: SpeakResult) => finish(r)
      const u = new SpeechSynthesisUtterance(text)
      u.lang = voice.lang
      u.voice = voice
      u.rate = rate
      this.finishSpeak = finishCb
      u.onstart = () => {
        started = true
        timers.push(setTimeout(() => { finish({ spoken: false, reason: 'timeout', outcome: 'timeout' }); s.cancel() }, maxDurationMs(text, rate)))
      }
      u.onend = () => {
        // Some engines fire onend without onstart when they drop the utterance: that is not "spoken".
        if (started) finish({ spoken: true, outcome: 'ended' })
        else finish({ spoken: false, reason: 'error', outcome: 'error', errorDetail: 'ended-without-start' })
      }
      u.onerror = (e) => {
        const code = (e as SpeechSynthesisErrorEvent).error
        if (code === 'interrupted' || code === 'canceled') finish({ spoken: false, reason: 'stopped', outcome: 'cancelled' })
        else finish({ spoken: false, reason: 'error', outcome: 'error', errorDetail: code || 'unknown' })
      }
      timers.push(setTimeout(() => {
        if (started) return
        finish({ spoken: false, reason: 'timeout', outcome: 'timeout', errorDetail: 'onstart-not-fired' })
        s.cancel()
      }, START_TIMEOUT_MS))
      try { s.speak(u) } catch (err) { finish({ spoken: false, reason: 'error', outcome: 'error', errorDetail: String(err) }) }
    })
  }

  async stopSpeaking() {
    const f = this.finishSpeak
    this.finishSpeak = null
    synth()?.cancel()
    f?.({ spoken: false, reason: 'stopped', outcome: 'cancelled' })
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
    const all = (await loadVoices()) ?? []
    return {
      tts: !!synth(),
      ttsVoiceForLanguage: selectVoice(all, language).match !== 'none',
      recognition: await this.onDeviceAvailable(language),
      microphone: 'unknown',
    }
  }

  async getAvailableLanguages() {
    return { tts: [...new Set(((await loadVoices()) ?? []).map((v) => v.lang))], recognition: [] }
  }

  async dial({ number }: { number: string }) {
    window.location.href = `tel:${number.replace(/[^\d+]/g, '')}`
  }
}
