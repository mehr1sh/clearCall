/**
 * MOCKED speech engine. These tests check the logic around the Web Speech API using a fake
 * window.speechSynthesis; they do NOT prove that any audible speech is produced.
 * See docs/SPEECH_VERIFICATION.md for the manual audible check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkVoice, loadVoices, selectVoice } from './voices'
import { ClearCallSpeechWeb, START_TIMEOUT_MS } from './web'
import { normaliseSpeakResult } from './index'

type V = SpeechSynthesisVoice
const voice = (lang: string, name = `voice-${lang}`, localService = true) => ({ lang, name, localService, default: false, voiceURI: name }) as V

type Mode = 'end' | 'error' | 'silent' | 'end-no-start'
class MockSynth extends EventTarget {
  voices: V[] = []
  mode: Mode = 'end'
  errorCode = 'synthesis-failed'
  spoken: SpeechSynthesisUtterance[] = []
  current: SpeechSynthesisUtterance | null = null
  getVoices() { return this.voices }
  speak(u: SpeechSynthesisUtterance) {
    this.spoken.push(u)
    this.current = u
    queueMicrotask(() => {
      if (this.current !== u) return
      if (this.mode === 'silent') return
      if (this.mode === 'end-no-start') { u.onend?.({} as SpeechSynthesisEvent); return }
      u.onstart?.({} as SpeechSynthesisEvent)
      if (this.mode === 'error') u.onerror?.({ error: this.errorCode } as SpeechSynthesisErrorEvent)
      else setTimeout(() => { if (this.current === u) { this.current = null; u.onend?.({} as SpeechSynthesisEvent) } }, 10)
    })
  }
  cancel() {
    const u = this.current
    this.current = null
    u?.onerror?.({ error: 'canceled' } as SpeechSynthesisErrorEvent)
  }
  publish(vs: V[]) { this.voices = vs; this.dispatchEvent(new Event('voiceschanged')) }
}

class MockUtterance {
  lang = ''; voice: V | null = null; rate = 1
  onstart: ((e: unknown) => void) | null = null
  onend: ((e: unknown) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  text: string
  constructor(text: string) { this.text = text }
}

let synth: MockSynth
beforeEach(() => {
  synth = new MockSynth()
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true })
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (window as { speechSynthesis?: unknown }).speechSynthesis
})

describe('voice selection (mocked voices)', () => {
  const all = [voice('en-US'), voice('hi-IN'), voice('en-GB'), voice('ta_IN'), voice('bn-BD')]
  it('prefers the exact locale', () => {
    expect(selectVoice(all, 'hi-IN')).toMatchObject({ match: 'exact', voice: { lang: 'hi-IN' } })
    expect(selectVoice(all, 'ta-IN')).toMatchObject({ match: 'exact', voice: { lang: 'ta_IN' } })
  })
  it('falls back to the base language, labelled as base', () => {
    expect(selectVoice(all, 'bn-IN')).toMatchObject({ match: 'base', voice: { lang: 'bn-BD' } })
    expect(selectVoice(all, 'en-IN').match).toBe('base')
  })
  it('never picks a voice of a different language', () => {
    for (const t of ['te-IN', 'mr-IN', 'kn-IN', 'ml-IN']) expect(selectVoice(all, t).match).toBe('none')
  })
  it('prefers a local voice within a tier', () => {
    const vs = [voice('hi-IN', 'net', false), voice('hi-IN', 'local', true)]
    expect(selectVoice(vs, 'hi-IN').voice?.name).toBe('local')
  })
})

describe('async voice loading (mocked)', () => {
  it('waits for voiceschanged instead of trusting the first empty getVoices()', async () => {
    const p = checkVoice('hi-IN', { timeoutMs: 1000 })
    setTimeout(() => synth.publish([voice('hi-IN')]), 20)
    await expect(p).resolves.toMatchObject({ state: 'available', voice: { lang: 'hi-IN' } })
  })
  it('reports fallback for a base-language voice', async () => {
    synth.voices = [voice('en-US')]
    await expect(checkVoice('en-IN')).resolves.toMatchObject({ state: 'fallback', voice: { lang: 'en-US' } })
  })
  it('reports unavailable when no voices ever arrive (timeout)', async () => {
    await expect(checkVoice('ta-IN', { timeoutMs: 30 })).resolves.toMatchObject({ state: 'unavailable', voiceCount: 0 })
    await expect(loadVoices(synth as unknown as SpeechSynthesis, 30)).resolves.toBeNull()
  })
  it('reports unavailable when voices exist but none for the language', async () => {
    synth.voices = [voice('en-US')]
    await expect(checkVoice('ml-IN')).resolves.toMatchObject({ state: 'unavailable', voiceCount: 1 })
  })
  it('reports unsupported without speechSynthesis', async () => {
    await expect(checkVoice('hi-IN', { synth: undefined })).resolves.toMatchObject({ state: 'unsupported' })
  })
})

describe('speak() outcome (mocked engine)', () => {
  const web = () => new ClearCallSpeechWeb()
  it('resolves ended only after onstart and onend', async () => {
    synth.voices = [voice('hi-IN')]
    const r = await web().speak({ text: 'x', language: 'hi-IN', rate: 1 })
    expect(r).toMatchObject({ spoken: true, outcome: 'ended', started: true, voiceMatch: 'exact' })
  })
  it('reports no-voice rather than using another language', async () => {
    synth.voices = [voice('hi-IN')]
    const r = await web().speak({ text: 'x', language: 'ta-IN', rate: 1 })
    expect(r).toMatchObject({ spoken: false, outcome: 'no-voice' })
    expect(synth.spoken).toHaveLength(0)
  })
  it('reports unsupported without an engine', async () => {
    delete (window as { speechSynthesis?: unknown }).speechSynthesis
    await expect(web().speak({ text: 'x', language: 'hi-IN', rate: 1 })).resolves.toMatchObject({ outcome: 'unsupported' })
  })
  it('reports an engine error with its code', async () => {
    synth.voices = [voice('hi-IN')]; synth.mode = 'error'; synth.errorCode = 'not-allowed'
    const r = await web().speak({ text: 'x', language: 'hi-IN', rate: 1 })
    expect(r).toMatchObject({ spoken: false, outcome: 'error', errorDetail: 'not-allowed', started: true })
  })
  it('reports timeout when onstart never fires (e.g. blocked until a user gesture)', async () => {
    synth.voices = [voice('hi-IN')]; synth.mode = 'silent'
    vi.useFakeTimers()
    const p = web().speak({ text: 'x', language: 'hi-IN', rate: 1 })
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS + 10)
    await expect(p).resolves.toMatchObject({ spoken: false, outcome: 'timeout', started: false })
  })
  it('does not count onend-without-onstart as spoken', async () => {
    synth.voices = [voice('hi-IN')]; synth.mode = 'end-no-start'
    await expect(web().speak({ text: 'x', language: 'hi-IN', rate: 1 })).resolves.toMatchObject({ spoken: false, outcome: 'error' })
  })
  it('reports cancelled when stopped', async () => {
    synth.voices = [voice('hi-IN')]; synth.mode = 'silent'
    const w = web()
    const p = w.speak({ text: 'x', language: 'hi-IN', rate: 1 })
    await new Promise((r) => setTimeout(r, 5))
    await w.stopSpeaking()
    await expect(p).resolves.toMatchObject({ spoken: false, outcome: 'cancelled' })
  })
})

describe('normaliseSpeakResult (native plugin without outcome)', () => {
  it('maps legacy results', () => {
    expect(normaliseSpeakResult({ spoken: true })).toMatchObject({ outcome: 'ended', started: true })
    expect(normaliseSpeakResult({ spoken: false, reason: 'stopped' }).outcome).toBe('cancelled')
    expect(normaliseSpeakResult({ spoken: false, reason: 'no-voice' }).outcome).toBe('no-voice')
    expect(normaliseSpeakResult({ spoken: false }).outcome).toBe('error')
  })
})
