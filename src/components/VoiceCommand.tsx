import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Square, AlertCircle } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { LOCALES, type Command } from '../i18n'
import { parseCommand } from '../engine/commands'
import { startCommandRecognition, stopCommandRecognition, useSpeechCapabilities } from '../lib/speech'
import { useBackHandler } from '../lib/backButton'
import { Button } from './ui'

// The microphone explanation is shown before the first recording in each app run.
let micExplained = false
export const resetMicExplanation = () => { micExplained = false }

type Notice = 'unclear' | 'denied' | 'unavailable' | null

/**
 * Push-to-talk control for one short command. It never acts on unclear input: the user is
 * asked to repeat and the equivalent tap buttons stay available on every screen.
 */
export function VoiceCommand({
  allowed, onCommand, hint, onChangeLanguage,
}: { allowed: Command[]; onCommand: (c: Command) => void; hint: string; onChangeLanguage?: () => void }) {
  const { t, locale, bcp47 } = usePrefs()
  const caps = useSpeechCapabilities(bcp47)
  const [listening, setListening] = useState(false)
  const [explain, setExplain] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [heard, setHeard] = useState('')
  const live = useRef(true)

  // Release the microphone if the screen goes away mid-command.
  useEffect(() => () => { live.current = false; stopCommandRecognition() }, [])
  useBackHandler(() => {
    if (explain) { setExplain(false); return true }
    if (listening) { stopCommandRecognition(); return true }
    return false
  })

  const unavailable = caps !== null && !caps.recognition
  const disabled = unavailable || notice === 'unavailable'

  const listen = async () => {
    setExplain(false)
    setNotice(null)
    setHeard('')
    setListening(true)
    const r = await startCommandRecognition(bcp47)
    if (!live.current) return
    setListening(false)
    if (r.status === 'ok') {
      const res = parseCommand(r.alternatives ?? [], allowed, locale, LOCALES.en, r.confidences)
      setHeard(r.alternatives?.[0] ?? '')
      if (res.kind === 'command') onCommand(res.command)
      else setNotice('unclear')
    } else if (r.status === 'no-match') setNotice('unclear')
    else if (r.status === 'denied') setNotice('denied')
    else if (r.status === 'unavailable') setNotice('unavailable')
    else if (r.status === 'error') setNotice('unclear')
    // "cancelled" and "busy" need no message
  }

  const press = () => {
    if (listening) { stopCommandRecognition(); return }
    if (!micExplained) { setExplain(true); return }
    listen()
  }

  return (
    <div className="rounded-3xl border border-dashed border-teal/40 bg-teal-soft/60 p-4 text-center">
      {explain ? (
        <div role="dialog" aria-modal="false" aria-labelledby="mic-explain-title" className="cc-enter text-left">
          <h2 id="mic-explain-title" className="flex items-center gap-2 text-lg font-bold"><Mic aria-hidden className="size-5 text-teal" />{t('micExplainTitle')}</h2>
          <p className="mt-2">{t('micExplainBody')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="flex-1" icon={Mic} onClick={() => { micExplained = true; listen() }}>{t('startListening')}</Button>
            <Button variant="secondary" onClick={() => setExplain(false)}>{t('cancel')}</Button>
          </div>
        </div>
      ) : (
        <>
          <Button
            variant={listening ? 'primary' : 'secondary'}
            icon={disabled ? MicOff : listening ? Square : Mic}
            onClick={press}
            disabled={disabled}
            aria-pressed={listening}
            className="w-full"
          >
            {listening ? `${t('listening')}…` : t('speakNow')}
          </Button>
          <p className="mt-2 text-ink-soft">{disabled ? t('recogUnavailable') : hint}</p>
        </>
      )}
      <div role="status" aria-live="polite">
        {heard && notice !== 'unclear' && <p className="mt-1 font-medium">{t('heard')}: “{heard}”</p>}
        {notice && notice !== 'unavailable' && (
          <div className="mt-2 rounded-2xl bg-surface p-3 text-left">
            <p className="flex items-start gap-2 font-medium text-amber-ink">
              <AlertCircle aria-hidden className="mt-0.5 size-5 shrink-0" />
              {notice === 'denied' ? t('micDenied') : t('unclearCommand')}
            </p>
            {notice === 'unclear' && onChangeLanguage && (
              <Button variant="ghost" className="mt-1" onClick={onChangeLanguage}>{t('changeLanguage')}</Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
