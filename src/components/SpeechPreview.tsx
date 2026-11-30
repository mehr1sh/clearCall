import { Volume2 } from 'lucide-react'
import { useState } from 'react'
import { speak, useVoiceStatus, type SpeakResult, type Speed, type VoiceState } from '../lib/speech'
import { PREVIEW_SENTENCE, SPEECH_PREVIEW_EN, type SpeechPreviewLabels } from '../lib/speech/preview'

const DOT: Record<VoiceState, string> = {
  loading: 'bg-line', available: 'bg-teal', fallback: 'bg-amber-500', unavailable: 'bg-red-600', unsupported: 'bg-red-600',
}

export function SpeechPreview({ lang, bcp47, speed, labels = SPEECH_PREVIEW_EN, sentence }: {
  /** App language code, e.g. "ta". */
  lang: string
  /** BCP-47 tag, e.g. "ta-IN". */
  bcp47: string
  speed: Speed
  labels?: SpeechPreviewLabels
  sentence?: string
}) {
  const status = useVoiceStatus(bcp47)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SpeakResult | null>(null)
  const canTest = status.state === 'available' || status.state === 'fallback'

  const run = async () => {
    setBusy(true)
    setResult(null)
    const r = await speak(sentence ?? PREVIEW_SENTENCE[lang] ?? PREVIEW_SENTENCE.en, bcp47, speed)
    setResult(r)
    setBusy(false)
  }

  const statusText = labels[status.state]
  const outcomeText = !result ? null
    : result.outcome === 'ended' ? labels.testOk
    : result.outcome === 'timeout' && !result.started ? labels.testBlocked
    : result.outcome === 'cancelled' ? null
    : `${labels.testFailed}${result.errorDetail ? ` (${result.errorDetail})` : ''}`

  return (
    <div className="flex flex-col gap-3" data-testid="speech-preview">
      <p className="flex items-center gap-2 text-base" role="status" aria-live="polite">
        <span aria-hidden className={`inline-block size-3 shrink-0 rounded-full ${DOT[status.state]}`} />
        <span>
          {statusText}
          {status.state === 'fallback' && status.voice && <span className="text-ink-soft"> ({status.voice.lang})</span>}
        </span>
      </p>
      <button
        type="button"
        onClick={run}
        disabled={!canTest || busy}
        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 self-start rounded-2xl border-2 border-teal px-4 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Volume2 aria-hidden className="size-5" />
        {busy ? labels.testing : labels.test}
      </button>
      {outcomeText && <p className="text-base" role="status" aria-live="polite">{outcomeText}</p>}
    </div>
  )
}
