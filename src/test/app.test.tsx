import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LOCALES } from '../i18n'
import { sanitisePrefs, DEFAULT_PREFS } from '../state/prefs'
import type { RecognitionResult, SpeakResult, SpeechCapabilities } from '../lib/speech'

// Controllable stand-in for the native / web speech plugin.
const speech = vi.hoisted(() => ({
  caps: { tts: true, ttsVoiceForLanguage: true, recognition: true, microphone: 'granted' } as SpeechCapabilities,
  speakResult: { spoken: true } as SpeakResult,
  recognition: { status: 'ok', alternatives: ['repeat'], confidences: [0.9] } as RecognitionResult,
  spoken: [] as string[],
  dialled: [] as string[],
}))
vi.mock('../lib/speech/plugin', () => ({
  ClearCallSpeech: {
    speak: async ({ text }: { text: string }) => { speech.spoken.push(text); return speech.speakResult },
    stopSpeaking: async () => {},
    startCommandRecognition: async () => speech.recognition,
    stopCommandRecognition: async () => {},
    getSpeechCapabilities: async () => speech.caps,
    getAvailableLanguages: async () => ({ tts: [], recognition: [] }),
    dial: async ({ number }: { number: string }) => { speech.dialled.push(number) },
  },
}))

import App from '../App'
import { resetMicExplanation } from '../components/VoiceCommand'

const EN = LOCALES.en.ui
const HI = LOCALES.hi.ui

beforeEach(() => {
  speech.caps = { tts: true, ttsVoiceForLanguage: true, recognition: true, microphone: 'granted' }
  speech.speakResult = { spoken: true }
  speech.recognition = { status: 'ok', alternatives: ['repeat'], confidences: [0.9] }
  speech.spoken = []
  speech.dialled = []
  vi.useFakeTimers({ shouldAdvanceTime: true })
  resetMicExplanation()
})
afterEach(() => { vi.useRealTimers() })

const user = () => userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })

async function completeSetup(u: ReturnType<typeof user>, contact = false) {
  await screen.findByRole('heading', { name: EN.welcomeTitle })
  await u.click(screen.getByRole('button', { name: EN.continue }))
  await u.click(screen.getByRole('button', { name: EN.continue }))
  if (contact) {
    await u.type(screen.getByLabelText(EN.contactName), 'Priya')
    await u.type(screen.getByLabelText(EN.contactPhone), '+91 98765 43210')
  }
  await u.click(screen.getByRole('button', { name: EN.continue }))
  await u.click(screen.getByRole('button', { name: EN.continue }))
  await screen.findByRole('button', { name: EN.startProtection })
}

/** Play the sample call until the warning appears (timers are faked). */
async function playUntilWarning() {
  for (let i = 0; i < 40 && !screen.queryByRole('alert'); i++) {
    await act(() => vi.advanceTimersByTimeAsync(1000))
  }
  return screen.getByRole('alert')
}

describe('preferences', () => {
  it('rejects unknown or corrupted values', () => {
    expect(sanitisePrefs(null)).toEqual(DEFAULT_PREFS)
    expect(sanitisePrefs({ lang: 'xx', textSize: 'huge', speed: 9, onboarded: 'yes', transcript: 'secret' })).toEqual(DEFAULT_PREFS)
    expect(sanitisePrefs({ lang: 'ta', contact: { name: ' ', phone: '1' } }).contact).toBeNull()
  })

  it('persists only preferences and restores them on the next launch', async () => {
    const u = user()
    const first = render(<App />)
    await screen.findByRole('heading', { name: EN.welcomeTitle })
    await u.click(screen.getByText('தமிழ்'))
    await screen.findByRole('heading', { name: LOCALES.ta.ui.welcomeTitle })
    first.unmount()

    const stored = JSON.parse(localStorage.getItem('CapacitorStorage.clearcall.prefs.v1')!)
    expect(Object.keys(stored).sort()).toEqual(['contact', 'lang', 'onboarded', 'speed', 'textSize'])
    expect(stored.lang).toBe('ta')

    render(<App />)
    expect(await screen.findByRole('heading', { name: LOCALES.ta.ui.welcomeTitle })).toBeInTheDocument()
  })
})

describe('user journey', () => {
  it('goes from setup through a session to the warning and back home', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u, true)

    await u.click(screen.getByRole('button', { name: EN.startProtection }))
    await u.click(screen.getByRole('button', { name: new RegExp(EN.scUpi) }))

    // Transcript progresses line by line.
    const transcript = screen.getByRole('list', { name: EN.transcriptLabel })
    expect(within(transcript).getByText(LOCALES.en.scenarios.upi.lines[0].text)).toBeInTheDocument()
    expect(within(transcript).queryByText(LOCALES.en.scenarios.upi.lines[5].text)).toBeNull()

    const alert = await playUntilWarning()
    expect(within(alert).getByRole('heading', { name: EN.highRisk })).toBeInTheDocument()
    expect(within(alert).getByText(LOCALES.en.categories.credential.reason)).toBeInTheDocument()
    expect(screen.getAllByText(new RegExp(LOCALES.en.scenarios.upi.lines[5].text.slice(0, 20))).length).toBeGreaterThan(0)
    expect(screen.getByText(LOCALES.en.categories.credential.label)).toBeInTheDocument()
    expect(screen.getByText(LOCALES.en.categories.urgency.label)).toBeInTheDocument()
    // Spoken warning in the selected language.
    expect(speech.spoken.some((s) => s.includes(LOCALES.en.categories.credential.reason))).toBe(true)

    // Trusted contact opens the dialler only.
    await u.click(screen.getByRole('button', { name: 'Call Priya' }))
    expect(speech.dialled).toEqual(['+91 98765 43210'])

    // Explain reveals the longer explanation.
    await u.click(screen.getAllByRole('button', { name: EN.explain }).at(-1)!)
    expect(screen.getByText(LOCALES.en.scenarios.upi.detail)).toBeInTheDocument()

    await u.click(screen.getAllByRole('button', { name: EN.stop }).at(-1)!)
    expect(await screen.findByText(EN.sessionEnded)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN.startProtection })).toBeInTheDocument()
  })

  it('shows the police scenario in Hindi with a Hindi warning', async () => {
    const u = user()
    render(<App />)
    await screen.findByRole('heading', { name: EN.welcomeTitle })
    await u.click(screen.getByText('हिन्दी'))
    for (let i = 0; i < 4; i++) await u.click(screen.getByRole('button', { name: HI.continue }))
    await u.click(await screen.findByRole('button', { name: HI.startProtection }))
    await u.click(screen.getByRole('button', { name: new RegExp(HI.scPolice) }))
    expect(screen.getByText(LOCALES.hi.scenarios.police.lines[0].text)).toBeInTheDocument()
    const alert = await playUntilWarning()
    expect(within(alert).getByRole('heading', { name: HI.highRisk })).toBeInTheDocument()
  })
})

describe('voice commands', () => {
  it('selects a scenario by voice after explaining the microphone', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u)
    await u.click(screen.getByRole('button', { name: EN.startProtection }))
    speech.recognition = { status: 'ok', alternatives: ['bank KYC scam'], confidences: [0.8] }
    await u.click(screen.getByRole('button', { name: EN.speakNow }))
    expect(screen.getByText(EN.micExplainBody)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: EN.startListening }))
    expect(await screen.findByText(LOCALES.en.scenarios.kyc.lines[0].text)).toBeInTheDocument()
  })

  it('asks the user to repeat instead of guessing on unclear input', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u)
    await u.click(screen.getByRole('button', { name: EN.startProtection }))
    speech.recognition = { status: 'ok', alternatives: ['banana bread'], confidences: [0.9] }
    await u.click(screen.getByRole('button', { name: EN.speakNow }))
    await u.click(screen.getByRole('button', { name: EN.startListening }))
    expect(await screen.findByText(EN.unclearCommand)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN.changeLanguage })).toBeInTheDocument()
    // Still on the scenario screen; tap alternatives remain.
    expect(screen.getByRole('button', { name: new RegExp(EN.scUpi) })).toBeInTheDocument()
  })

  it('treats low-confidence recognition as unclear', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u)
    speech.recognition = { status: 'ok', alternatives: ['start protection'], confidences: [0.1] }
    await u.click(screen.getByRole('button', { name: EN.speakNow }))
    await u.click(screen.getByRole('button', { name: EN.startListening }))
    expect(await screen.findByText(EN.unclearCommand)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN.startProtection })).toBeInTheDocument()
  })

  it('explains a denied microphone permission', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u)
    speech.recognition = { status: 'denied' }
    await u.click(screen.getByRole('button', { name: EN.speakNow }))
    await u.click(screen.getByRole('button', { name: EN.startListening }))
    expect(await screen.findByText(EN.micDenied)).toBeInTheDocument()
  })
})

describe('speech unavailable', () => {
  it('disables voice commands without on-device recognition', async () => {
    speech.caps = { ...speech.caps, recognition: false }
    const u = user()
    render(<App />)
    await completeSetup(u)
    expect(await screen.findByText(EN.recogUnavailable)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN.speakNow })).toBeDisabled()
    expect(screen.getByRole('button', { name: EN.startProtection })).toBeEnabled()
  })

  it('shows the warning as text when no voice is installed', async () => {
    speech.speakResult = { spoken: false, reason: 'no-voice' }
    const u = user()
    render(<App />)
    await completeSetup(u)
    await u.click(screen.getByRole('button', { name: EN.startProtection }))
    await u.click(screen.getByRole('button', { name: new RegExp(EN.scKyc) }))
    const alert = await playUntilWarning()
    expect(within(alert).getByText(EN.voiceUnavailable)).toBeInTheDocument()
    expect(within(alert).getByRole('heading', { name: EN.highRisk })).toBeInTheDocument()
  })
})

describe('settings', () => {
  it('switches the whole interface language', async () => {
    const u = user()
    render(<App />)
    await completeSetup(u)
    await u.click(screen.getByRole('button', { name: EN.settings }))
    await u.click(screen.getByText('മലയാളം'))
    expect(await screen.findByRole('heading', { name: LOCALES.ml.ui.settings })).toBeInTheDocument()
    expect(screen.getByText(LOCALES.ml.ui.privacyBody)).toBeInTheDocument()
  })

  it('clears all personal data and restarts setup', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const u = user()
    render(<App />)
    await completeSetup(u, true)
    await u.click(screen.getByRole('button', { name: EN.settings }))
    await u.click(screen.getByRole('button', { name: EN.clearAll }))
    expect(await screen.findByRole('heading', { name: EN.welcomeTitle })).toBeInTheDocument()
    const stored = JSON.parse(localStorage.getItem('CapacitorStorage.clearcall.prefs.v1') ?? '{}')
    expect(stored.contact ?? null).toBeNull()
    expect(stored.onboarded ?? false).toBe(false)
  })

  it('keeps data when the confirmation is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const u = user()
    render(<App />)
    await completeSetup(u, true)
    await u.click(screen.getByRole('button', { name: EN.settings }))
    await u.click(screen.getByRole('button', { name: EN.clearAll }))
    expect(screen.getByText('Priya')).toBeInTheDocument()
  })
})
