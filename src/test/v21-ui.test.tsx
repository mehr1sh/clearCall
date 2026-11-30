/**
 * v2.1 UI behaviour. MOCKED speech engine, media element and API: these check the UI logic
 * (what is shown, when speech is requested, when playback resumes), not audible speech.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AnalysisResult, ReadinessInfo, SampleInfo } from '../analysis/types'
import type { SpeakResult, VoiceStatus } from '../lib/speech'
import { LOCALES } from '../i18n'

const m = vi.hoisted(() => ({
  spoken: [] as string[],
  result: { spoken: true, outcome: 'ended', started: true } as SpeakResult,
  resolveSpeak: null as null | (() => void),
  hold: false,
  voice: { state: 'available', language: 'en-IN' } as VoiceStatus,
  health: null as null | ReadinessInfo,
  samples: [] as SampleInfo[],
}))
vi.mock('../lib/speech', async (orig) => ({
  ...(await orig<typeof import('../lib/speech')>()),
  speak: (text: string) => {
    m.spoken.push(text)
    if (!m.hold) return Promise.resolve(m.result)
    return new Promise<SpeakResult>((res) => { m.resolveSpeak = () => res(m.result) })
  },
  stopSpeaking: async () => {},
  useVoiceStatus: () => m.voice,
}))
vi.mock('../lib/api', async (orig) => ({
  ...(await orig<typeof import('../lib/api')>()),
  api: {
    health: async () => { if (!m.health) throw new Error('down'); return m.health },
    samples: async () => m.samples,
    remove: async () => {},
    audioUrl: () => 'blob:test',
    setSpeakerRole: async () => { throw new Error('x') },
  },
}))

import { PrefsProvider } from '../state/prefs'
import { RecordedSession, highlight, speechIssue } from '../screens/RecordedSession'
import { SystemStatus } from '../screens/SystemStatus'
import { Scenarios } from '../screens/Scenarios'
import { AudioSelect } from '../screens/AudioSelect'
import { checkAudioFile, errorKey, neutralSamples } from '../lib/format'

const EN = LOCALES.en.ui

// Fake media element: jsdom does not implement playback.
const media = new WeakMap<HTMLMediaElement, { paused: boolean; t: number }>()
const st = (el: HTMLMediaElement) => { if (!media.has(el)) media.set(el, { paused: true, t: 0 }); return media.get(el)! }
beforeEach(() => {
  m.spoken = []; m.result = { spoken: true, outcome: 'ended', started: true }; m.hold = false; m.resolveSpeak = null
  m.voice = { state: 'available', language: 'en-IN' }; m.health = null; m.samples = []
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return st(this).paused } })
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get() { return st(this).t }, set(v: number) { st(this).t = v } })
  HTMLMediaElement.prototype.play = function () { st(this).paused = false; this.dispatchEvent(new Event('play')); return Promise.resolve() }
  HTMLMediaElement.prototype.pause = function () { if (!st(this).paused) { st(this).paused = true; this.dispatchEvent(new Event('pause')) } }
})
afterEach(() => { vi.restoreAllMocks() })

function result(over: Partial<AnalysisResult> = {}): AnalysisResult {
  const seg = (id: string, start: number, text: string) => ({
    id, startSeconds: start, endSeconds: start + 4, text, language: 'en', speaker: 'unknown', speakerId: null, speakerRole: 'unknown',
    attributionConfidence: null, words: [], riskCategories: id === 's2' ? ['credential'] : [], refusal: false,
  })
  const evidence = {
    id: 'evidence_001', category: 'credential', segmentId: 's2', text: 'please tell me the OTP you just received', phrase: 'OTP',
    timestampSeconds: 8, startSeconds: 4, endSeconds: 8, speakerId: null, speakerRole: 'unknown', source: 'keyword+model', polarity: 'positive',
  }
  return {
    contractVersion: '2', sessionId: 's1',
    source: { filename: 'legit_secret_label.wav', sizeBytes: 1, durationSeconds: 20, format: 'wav', channels: 1, sampleRate: 16000, sha256: 'x', channelMode: 'mono' },
    transcript: { language: 'en', text: '', segments: [seg('s1', 0, 'Hello, this is your bank calling today.'), seg('s2', 4, 'Sir, please tell me the OTP you just received now.')], timestampSource: 'x' },
    windows: [], segmentScores: {}, evidence: [evidence],
    warnings: [{
      id: 'w1', timestampSeconds: 8, riskLevel: 'high', categories: ['credential'], newCategories: ['credential'], primary: 'credential',
      evidence: [evidence], evidenceIds: ['evidence_001'], attribution: 'unknown', explanationKey: 'credential', actionKey: 'credential', uncertain: false,
    }],
    final: { level: 'high', score: 0.9, categories: ['credential'] },
    speakers: [], diarization: { status: 'unavailable', model: null, device: null },
    policy: { version: 'p', thresholds: {} },
    models: { asr: { id: 'asr', device: 'cuda', loaded: true }, classifier: { id: 'cls', device: 'cuda', loaded: true } },
    timings: {}, cached: false, createdAt: '',
    ...over,
  } as unknown as AnalysisResult
}

async function renderSession(r = result(), title?: string) {
  const utils = render(<PrefsProvider><RecordedSession session={{ id: 's1', token: 't', result: r, title }} onEnd={() => {}} onChangeLanguage={() => {}} /></PrefsProvider>)
  await screen.findByRole('button', { name: EN.play })
  return { ...utils, audio: utils.container.querySelector('audio')! }
}

/** Move the fake clock and fire timeupdate, as a playing <audio> would. */
async function tick(audio: HTMLAudioElement, t: number) {
  await act(async () => { audio.currentTime = t; audio.dispatchEvent(new Event('timeupdate')) })
}

describe('recorded session: spoken warnings (mocked speech)', () => {
  it('pauses for the warning, speaks it once, then resumes', async () => {
    m.hold = true
    const { audio } = await renderSession()
    await userEvent.click(screen.getByRole('button', { name: EN.play }))
    expect(audio.paused).toBe(false)
    await tick(audio, 8.2)
    expect(m.spoken).toHaveLength(1)
    expect(audio.paused).toBe(true) // never talks over the recording
    await act(async () => { m.resolveSpeak!(); await Promise.resolve() })
    await act(async () => {})
    expect(audio.paused).toBe(false)
    await tick(audio, 9)
    expect(m.spoken).toHaveLength(1)
  })

  it('stays paused when the user pauses during speech', async () => {
    m.hold = true
    const { audio } = await renderSession()
    await userEvent.click(screen.getByRole('button', { name: EN.play }))
    await tick(audio, 8.2)
    await userEvent.click(screen.getByRole('button', { name: EN.pause }))
    // The speech finishing must not resume the recording.
    await act(async () => { m.resolveSpeak!(); await Promise.resolve() })
    expect(audio.paused).toBe(true)
  })

  it('says honestly when no voice exists for the selected language', async () => {
    m.result = { spoken: false, reason: 'no-voice', outcome: 'no-voice' }
    const { audio } = await renderSession()
    await userEvent.click(screen.getByRole('button', { name: EN.play }))
    await tick(audio, 8.2)
    const note = await screen.findByTestId('speech-issue')
    expect(note).toHaveTextContent(EN.voiceUnavailable)
    expect(note).toHaveTextContent('English')
    // The warning is still shown as text and stays on screen.
    expect(screen.getByRole('alert')).toHaveTextContent(EN.highRisk)
  })

  it('reports a speech timeout differently from a missing voice', () => {
    expect(speechIssue({ spoken: false, reason: 'timeout', outcome: 'timeout' })).toBe('timeout')
    expect(speechIssue({ spoken: false, reason: 'stopped', outcome: 'cancelled' })).toBeNull()
    expect(speechIssue({ spoken: false, reason: 'error', outcome: 'error', errorDetail: 'synthesis-failed' })).toBe('failed')
    expect(speechIssue({ spoken: true })).toBeNull()
  })
})

describe('recorded session: evidence and layout', () => {
  it('highlights only the exact evidence words, not the whole segment', async () => {
    const { audio, container } = await renderSession()
    await userEvent.click(screen.getByRole('button', { name: EN.play }))
    await tick(audio, 8.2)
    await act(async () => {})
    const marks = [...container.querySelectorAll('mark[data-evidence]')].map((x) => x.textContent)
    expect(marks.length).toBeGreaterThan(0)
    expect(marks.every((x) => x === 'OTP')).toBe(true)
    // The non-evidence segment carries no highlight at all.
    const details = container.querySelector('ol[aria-label]')!
    expect(within(details as HTMLElement).queryByText(/Hello, this is your bank/)?.querySelector('mark')).toBeNull()
  })

  it('does not highlight anything before the warning is reached', async () => {
    const { audio, container } = await renderSession()
    await tick(audio, 5)
    expect(container.querySelectorAll('mark').length).toBe(0)
  })

  it('tells the user when speakers could not be separated, without inventing labels', async () => {
    const { container } = await renderSession()
    expect(screen.getAllByText(EN.speakersUnavailable).length).toBeGreaterThan(0)
    expect(container.textContent).not.toMatch(/Speaker 1/)
  })

  it('uses the neutral sample title instead of the dataset filename', async () => {
    await renderSession(result(), 'Sample call 2 · English')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sample call 2 · English')
    expect(screen.queryByText(/legit_secret_label/)).toBeNull()
  })

  it('keeps model scores out of the warning card', async () => {
    const { audio } = await renderSession()
    await userEvent.click(screen.getByRole('button', { name: EN.play }))
    await tick(audio, 8.2)
    const card = screen.getByRole('alert')
    expect(card).not.toHaveTextContent(EN.riskScore)
    expect(card).not.toHaveTextContent('keyword+model')
  })
})

describe('highlight()', () => {
  it('merges overlaps and matches case-insensitively', () => {
    const { container } = render(<p>{highlight('Share the OTP and the otp code', ['OTP', 'the OTP'])}</p>)
    expect([...container.querySelectorAll('mark')].map((x) => x.textContent)).toEqual(['the OTP'])
  })
})

describe('system status (Settings → About ClearCall)', () => {
  it('shows live health values and no paths or tokens', async () => {
    m.health = {
      backend: 'ok', apiBase: '/api', ffmpeg: true, activeSessions: 2,
      ml: { reachable: true, asr: { id: 'sravaani', device: 'cuda', loaded: true }, classifier: { id: 'yama', device: 'cuda', loaded: false } },
      diarization: { status: 'unavailable', device: null, model: null },
    }
    render(<PrefsProvider><SystemStatus onBack={() => {}} session="open" /></PrefsProvider>)
    await screen.findByText(EN.diagConnected)
    expect(screen.getByTestId('diag-api')).toHaveTextContent(EN.diagConnected)
    expect(screen.getByTestId('diag-asr')).toHaveTextContent(EN.diagLoaded)
    expect(screen.getByTestId('diag-classifier')).toHaveTextContent(EN.diagUnavailable)
    expect(screen.getByTestId('diag-diarization')).toHaveTextContent(EN.diagUnavailable)
    expect(screen.getByTestId('diag-device')).toHaveTextContent('cuda')
    expect(screen.getByTestId('diag-sessions')).toHaveTextContent('2')
    expect(screen.getByTestId('diag-session')).toHaveTextContent(EN.diagSessionOpen)
    expect(screen.getByTestId('diag-speech')).toHaveTextContent(EN.speechAvailable)
    expect(screen.getByTestId('system-status').textContent).not.toMatch(/\/api|token|\/home|hf_/)
  })

  it('shows disconnected when the API is unreachable', async () => {
    m.voice = { state: 'unavailable', language: 'en-IN' }
    render(<PrefsProvider><SystemStatus onBack={() => {}} session="none" /></PrefsProvider>)
    await screen.findByText(EN.diagDisconnected)
    expect(screen.getByTestId('diag-asr')).toHaveTextContent(EN.diagUnavailable)
    expect(screen.getByTestId('diag-speech')).toHaveTextContent(EN.speechUnavailable)
  })
})

describe('recording selection', () => {
  // Defence in depth: even if an older server sent labels and revealing titles, the UI must not show them.
  const samples: (SampleInfo & { label?: string })[] = [
    { id: 'en_bank_00001', filename: 'en_bank_00001.mp3', language: 'en', label: 'fraud', title: 'English · bank scam', durationSeconds: 65, sizeBytes: 1 },
    { id: 'legit_en_bank_callback', filename: 'legit_en_bank_callback.wav', language: 'en', label: 'legitimate', title: 'Genuine bank asks customer to call back', durationSeconds: 40, sizeBytes: 1 },
    { id: 'hinglish_bank_00001', filename: 'hinglish_bank_00001.mp3', language: 'hinglish', label: 'fraud', title: 'Hinglish · bank scam', durationSeconds: 50, sizeBytes: 1 },
  ]
  it('never reveals the ground-truth label or a revealing title before analysis', async () => {
    m.samples = samples
    const picked: SampleInfo[] = []
    const { container } = render(<PrefsProvider><Scenarios onBack={() => {}} onPick={() => {}} onChangeLanguage={() => {}} onSample={(s) => picked.push(s)} onImport={() => {}} /></PrefsProvider>)
    await screen.findByText(/Sample call 1/)
    const text = container.querySelector('section[aria-labelledby="samples-h"]')!.textContent ?? ''
    for (const bad of [EN.sampleFraud, EN.sampleLegit, 'scam', 'Genuine', 'legit']) expect(text).not.toContain(bad)
    await userEvent.click(screen.getByText(/Sample call 1/))
    expect(picked[0].filename).toMatch(/^sample-call-1\.(mp3|wav)$/)
    expect(picked[0].title).toMatch(/^Sample call 1 · /)
  })

  it('orders samples independently of their labels and keeps the list short', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, language: 'en', filename: `x${i}.wav` }))
    expect(neutralSamples(many)).toHaveLength(6)
    expect(neutralSamples(samples).map((s) => s.sample.id)).toEqual(neutralSamples([...samples].reverse()).map((s) => s.sample.id))
  })

  it('rejects an invalid file before uploading it', async () => {
    const onAnalyse = vi.fn()
    render(<PrefsProvider><AudioSelect onBack={() => {}} onAnalyse={onAnalyse} /></PrefsProvider>)
    const input = await screen.findByTestId('file-input')
    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(EN.errUnsupported)
    expect(screen.getByRole('button', { name: EN.analyseRecording })).toBeDisabled()
  })
})

describe('error messages (spec 9)', () => {
  it('maps every backend failure to a plain message and never to success', () => {
    expect(errorKey('unsupported_type')).toBe('errUnsupported')
    expect(errorKey('decode_failed')).toBe('errInvalidFile')
    expect(errorKey('too_large')).toBe('errTooLarge')
    expect(errorKey('ml_unreachable')).toBe('errModelUnavailable')
    expect(errorKey('network')).toBe('errNetwork')
    expect(errorKey('internal')).toBe('errInference')
    expect(errorKey('something_new')).toBe('errInference')
    expect(checkAudioFile({ name: 'a.mp3', type: '', size: 0 })).toBe('empty')
    expect(checkAudioFile({ name: 'a.mp3', type: 'audio/mpeg', size: 100 * 1024 * 1024 })).toBe('too_large')
    expect(checkAudioFile({ name: 'call.m4a', type: '', size: 10 })).toBeNull()
  })
  it('has every new message in all eight languages', () => {
    for (const [lang, loc] of Object.entries(LOCALES)) for (const k of ['errNetwork', 'systemStatus', 'speechTest', 'voiceTimeout'] as const) {
      expect(loc.ui[k], `${lang}.${k}`).toBeTruthy()
    }
  })
})
