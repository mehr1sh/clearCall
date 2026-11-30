/** MOCKED speech layer: checks the preview's status/outcome text, not audible speech. */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SpeakResult, VoiceStatus } from '../lib/speech'

const mock = vi.hoisted(() => ({ status: null as unknown as VoiceStatus, result: null as unknown as SpeakResult }))
vi.mock('../lib/speech', () => ({
  useVoiceStatus: () => mock.status,
  speak: async () => mock.result,
}))
import { SpeechPreview } from './SpeechPreview'

describe('SpeechPreview (mocked speech)', () => {
  it('shows unavailable and disables the test', () => {
    mock.status = { state: 'unavailable', language: 'ta-IN' }
    render(<SpeechPreview lang="ta" bcp47="ta-IN" speed="normal" />)
    expect(screen.getByText(/Voice not installed/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Test voice/ })).toBeDisabled()
  })
  it('reports a failed test honestly', async () => {
    mock.status = { state: 'available', language: 'hi-IN', voice: { name: 'v', lang: 'hi-IN', localService: true } }
    mock.result = { spoken: false, outcome: 'error', errorDetail: 'synthesis-failed' }
    render(<SpeechPreview lang="hi" bcp47="hi-IN" speed="normal" />)
    await userEvent.click(screen.getByRole('button', { name: /Test voice/ }))
    expect(await screen.findByText(/Speech test failed \(synthesis-failed\)/)).toBeInTheDocument()
  })
  it('labels a fallback voice', () => {
    mock.status = { state: 'fallback', language: 'en-IN', voice: { name: 'v', lang: 'en-US', localService: true } }
    render(<SpeechPreview lang="en" bcp47="en-IN" speed="normal" />)
    expect(screen.getByText(/Using fallback voice/)).toBeInTheDocument()
  })
})
