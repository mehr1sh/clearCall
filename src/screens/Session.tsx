import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Square, Volume2, VolumeX, PhoneCall, AlertTriangle, ShieldAlert, Info } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { LOCALES } from '../i18n'
import type { ScenarioMeta } from '../data/scenarios'
import { assess, lineRisk, type RiskLevel } from '../engine/detect'
import { speak, stopSpeaking } from '../lib/speech'
import { Button, IconButton, RiskBadge, VoiceBars } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Plays a sample conversation line by line and runs the detection engine on what has been
 * "heard" so far. All of this state lives only in this component and disappears on unmount.
 */
export function Session({ scenario, onStop, onFlagged }: {
  scenario: ScenarioMeta
  onStop: () => void
  /** Called when the engine raises a warning, with the index of the last line heard. */
  onFlagged: (lastLine: number) => void
}) {
  const { t, prefs, locale, bcp47 } = usePrefs()
  const lines = locale.scenarios[scenario.id].lines
  const [idx, setIdx] = useState(0) // line currently being heard
  const [analysed, setAnalysed] = useState(0) // number of lines analysed
  const [playing, setPlaying] = useState(true)
  const [phase, setPhase] = useState<'speaking' | 'analysing'>('speaking')
  const [voiceOn, setVoiceOn] = useState(true)
  const [noVoice, setNoVoice] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)

  const assessment = useMemo(() => assess(lines.slice(0, analysed), locale, LOCALES.en), [lines, analysed, locale])

  // Playback loop: speak a line, analyse it, then advance. Deterministic.
  useEffect(() => {
    if (!playing || idx >= lines.length) return
    let cancelled = false
    const line = lines[idx]
    ;(async () => {
      setPhase('speaking')
      const minimum = wait(1200 + line.text.length * 30)
      if (voiceOn && !noVoice) {
        const r = await speak(line.text, bcp47, prefs.speed)
        if (r.reason === 'no-voice' || r.reason === 'unsupported') setNoVoice(true)
        if (!r.spoken) await minimum
      } else {
        await minimum
      }
      if (cancelled) return
      setPhase('analysing')
      await wait(line.speaker === 'caller' ? 900 : 300)
      if (cancelled) return
      setAnalysed(idx + 1)
      const level = assess(lines.slice(0, idx + 1), locale, LOCALES.en).level
      const last = idx === lines.length - 1
      if (level === 'high' || (last && level === 'caution')) {
        await wait(900)
        if (!cancelled) onFlagged(idx)
        return
      }
      if (!last) setIdx(idx + 1)
      else setPlaying(false)
    })()
    return () => { cancelled = true; stopSpeaking() }
  }, [idx, playing, voiceOn, noVoice, lines, locale, bcp47, prefs.speed, onFlagged])

  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [idx, analysed])

  const restart = () => { stopSpeaking(); setAnalysed(0); setIdx(0); setPlaying(true) }
  const overall = assessment.level
  const statusText = overall === 'high' ? t('statusDanger') : overall === 'caution' ? t('statusCaution') : t('statusNone')
  const progress = Math.min(1, (analysed + (phase === 'analysing' && analysed <= idx ? 0.5 : 0)) / lines.length)

  return (
    <div className="mx-auto flex h-[var(--app-h)] w-full max-w-xl flex-col">
      <header className="px-4 pt-4 sm:px-6">
        <div className="flex items-center gap-3 rounded-3xl bg-ink p-4 text-white shadow-lift">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10">
            <PhoneCall aria-hidden className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">{t(scenario.title)}</p>
            <p className="text-sm text-white/70">{t('caller')} · <span className="whitespace-nowrap">{scenario.callerNumber}</span></p>
          </div>
          <IconButton
            icon={voiceOn && !noVoice ? Volume2 : VolumeX}
            label={voiceOn ? t('muteCaller') : t('unmuteCaller')}
            aria-pressed={!voiceOn}
            disabled={noVoice}
            onClick={() => { stopSpeaking(); setVoiceOn((v) => !v) }}
            className="text-white hover:bg-white/10 disabled:opacity-50"
          />
        </div>

        {/* Listening / analysis indicator. Wraps onto two rows at large text sizes. */}
        <div role="status" aria-live="polite" className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <VoiceBars active={playing && phase === 'speaking'} />
            <span className="font-semibold">{!playing ? t('paused') : phase === 'analysing' ? t('analysing') : t('listening')}{playing && '…'}</span>
          </div>
          <RiskBadge risk={overall} label={statusText} />
        </div>
        {noVoice && (
          <p className="mt-2 flex items-start gap-2 text-sm text-ink-soft"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{t('voiceUnavailable')}</p>
        )}
      </header>

      <ol ref={listRef} aria-label={t('transcriptLabel')} className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6">
        {lines.slice(0, idx + 1).map((line, i) => {
          const risk: RiskLevel = i < analysed ? lineRisk(line, locale, LOCALES.en) : 'none'
          const isCaller = line.speaker === 'caller'
          const current = i >= analysed
          return (
            <li key={i} className={`cc-enter flex flex-col ${isCaller ? 'items-start' : 'items-end'}`}>
              <span className="mb-1 px-1 text-sm font-medium text-ink-soft">{isCaller ? t('caller') : t('you')}</span>
              <p
                className={`max-w-[88%] rounded-3xl border px-4 py-3 text-lg transition-colors ${
                  risk === 'high' ? 'border-danger-line bg-danger-soft font-semibold text-danger-ink'
                  : risk === 'caution' ? 'border-amber-line bg-amber-soft text-amber-ink'
                  : isCaller ? 'border-line bg-surface' : 'border-teal/20 bg-teal-soft'
                } ${isCaller ? 'rounded-tl-md' : 'rounded-tr-md'} ${current ? 'opacity-80' : ''}`}
              >
                {line.text}
              </p>
              {risk !== 'none' && (
                <span className={`mt-1.5 inline-flex items-center gap-1.5 px-1 text-sm font-semibold ${risk === 'high' ? 'text-danger-ink' : 'text-amber-ink'}`}>
                  {risk === 'high' ? <ShieldAlert aria-hidden className="size-4" /> : <AlertTriangle aria-hidden className="size-4" />}
                  {risk === 'high' ? t('highRisk') : t('suspicious')}
                </span>
              )}
            </li>
          )
        })}
      </ol>

      <footer className="border-t border-line bg-surface px-4 pb-5 pt-3 sm:px-6">
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t('progressLabel')}>
          <div className="h-full rounded-full bg-teal transition-all duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <IconButton icon={RotateCcw} label={t('restart')} onClick={restart} className="border border-line" />
          <IconButton
            icon={playing ? Pause : Play}
            label={playing ? t('pause') : t('play')}
            onClick={() => setPlaying((p) => !p)}
            className="size-14 bg-teal-soft text-teal-dark hover:bg-teal-soft/70"
          />
          <Button variant="danger" icon={Square} className="min-w-[9rem] flex-1" onClick={onStop}>{t('stop')}</Button>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer py-2 text-center text-sm font-medium text-teal">{t('speakNow')}</summary>
          <VoiceCommand allowed={['stop']} onCommand={onStop} hint={`"${locale.commands.stop[0]}"`} />
        </details>
        <p className="mt-2 text-center text-sm text-ink-soft">{t('demoNote')}</p>
      </footer>
    </div>
  )
}
