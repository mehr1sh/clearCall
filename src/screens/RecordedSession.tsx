import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Square, FileAudio, AlertTriangle, ShieldAlert, ShieldCheck, Info, Repeat, HelpCircle, Hand, Quote, Tag, Phone, ListChecks, ScrollText, Trash2, ChevronRight } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import type { AnalysisResult, AnalysisWarning, Segment } from '../analysis/types'
import type { RiskLevel } from '../engine/detect'
import { guidanceFor } from '../engine/guidance'
import { api } from '../lib/api'
import { dial, speak, stopSpeaking, useSpeaking } from '../lib/speech'
import { Button, IconButton, RiskBadge, VoiceBars } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'
import type { Command } from '../i18n'
import { fmtTime, levelAt, warningsHeard } from '../analysis/playback'

/**
 * Plays the original recording and reveals the transcript and warnings on the audio clock.
 * When playback reaches a warning's evidence, the recording pauses, the warning is spoken,
 * and playback resumes unless the user paused or ended the session meanwhile.
 */
export function RecordedSession({ session, onEnd, onChangeLanguage }: {
  session: { id: string; token: string; result: AnalysisResult }
  onEnd: (cleared: boolean) => void
  onChangeLanguage: () => void
}) {
  const { t, prefs, locale, bcp47 } = usePrefs()
  const r = session.result
  const audioRef = useRef<HTMLAudioElement>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const warnRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  /** When the last warning appeared; transcript auto-scroll waits so it cannot hide the warning. */
  const lastAnnounce = useRef(0)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(r.source.durationSeconds)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [active, setActive] = useState<AnalysisWarning | null>(null)
  const [showDetail, setShowDetail] = useState(false)
  const [noVoice, setNoVoice] = useState(false)
  const [reviewAll, setReviewAll] = useState(false)
  const speaking = useSpeaking()
  /** Warning ids already announced at their timestamp in this playthrough. */
  const announced = useRef(new Set<string>())
  /** True while the recording is paused only because ClearCall is speaking a warning. */
  const heldForWarning = useRef(false)

  const segs = r.transcript.segments
  const visible = reviewAll || ended ? segs : segs.filter((s) => s.startSeconds <= time)
  const level = ended || reviewAll ? r.final.level : levelAt(r.warnings, time)
  const heard = ended || reviewAll ? r.warnings : warningsHeard(r.warnings, time)

  const say = useCallback(async (text: string) => {
    const res = await speak(text, bcp47, prefs.speed)
    if (res.reason === 'no-voice' || res.reason === 'unsupported') setNoVoice(true)
    return res
  }, [bcp47, prefs.speed])

  const announce = useCallback(async (w: AnalysisWarning) => {
    const a = audioRef.current
    setActive(w)
    setShowDetail(false)
    lastAnnounce.current = Date.now()
    navigator.vibrate?.([200, 100, 200])
    // Pause the caller so the warning is never spoken over the recording.
    if (a && !a.paused) { heldForWarning.current = true; a.pause() }
    await say(guidanceFor(w, locale).spoken)
    if (heldForWarning.current && audioRef.current) {
      heldForWarning.current = false
      void audioRef.current.play().catch(() => {})
    }
  }, [say, locale])

  // Audio clock: the single source of truth for transcript and warning timing.
  const onTime = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    const now = a.currentTime
    setTime(now)
    const due = r.warnings.filter((w) => w.timestampSeconds <= now + 0.05 && !announced.current.has(w.id))
    if (due.length && !heldForWarning.current) {
      due.forEach((w) => announced.current.add(w.id))
      // After a seek past several warnings, only the most recent is spoken.
      void announce(due[due.length - 1])
    }
  }, [r.warnings, announce])

  // Smooth clock while playing (timeupdate fires only ~4 times a second).
  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = () => { onTime(); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, onTime])

  useEffect(() => () => { stopSpeaking(); audioRef.current?.pause() }, [])

  // Bring a newly announced warning into view (pane scroll, or page scroll at Extra Large text).
  useEffect(() => {
    if (active && Date.now() - lastAnnounce.current < 1000) warnRef.current?.scrollIntoView({ block: 'start' })
  }, [active])

  // Closing or reloading the page deletes the recording on the backend straight away
  // (otherwise it would be removed when the session expires).
  useEffect(() => {
    const onHide = () => void api.remove(session.id, session.token)
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [session.id, session.token])

  useEffect(() => {
    if (Date.now() - lastAnnounce.current < 8000) return
    listRef.current?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [visible.length])

  const togglePlay = () => {
    const a = audioRef.current
    if (!a) return
    if (a.paused) {
      heldForWarning.current = false
      stopSpeaking()
      if (ended) replay()
      else void a.play().catch(() => {})
    } else {
      heldForWarning.current = false
      a.pause()
    }
  }

  const seek = (to: number) => {
    const a = audioRef.current
    if (!a) return
    a.currentTime = to
    // Seeking back re-arms the warnings that are now ahead of the playhead.
    for (const w of r.warnings) if (w.timestampSeconds > to + 0.05) announced.current.delete(w.id)
    setTime(to)
  }

  const replay = () => {
    stopSpeaking()
    heldForWarning.current = false
    announced.current.clear()
    setActive(null)
    setEnded(false)
    setReviewAll(false)
    const a = audioRef.current
    if (a) { a.currentTime = 0; void a.play().catch(() => {}) }
  }

  const end = async (clear: boolean) => {
    stopSpeaking()
    audioRef.current?.pause()
    await api.remove(session.id, session.token)
    onEnd(clear)
  }

  const g = active ? guidanceFor(active, locale) : null
  const run = useCallback((cmd: Command) => {
    if (!active || !g) return
    if (cmd === 'repeat') void say(g.spoken)
    if (cmd === 'explain') { setShowDetail(true); void say(active.categories.map((c) => locale.categories[c].reason).join(' ')) }
    if (cmd === 'what') void say(g.action)
    if (cmd === 'stop') void end(false)
  }, [active, g, say, locale])

  const segRisk = (s: Segment): RiskLevel => {
    if (s.riskCategories.length === 0) return 'none'
    return s.riskCategories.some((c) => c === 'credential' || c === 'payment' || c === 'remoteAccess') ? 'high' : 'caution'
  }
  const statusText = level === 'high' ? t('statusDanger') : level === 'caution' ? t('statusCaution') : t('statusNone')
  const speakerLabel = (s: Segment) => (s.speaker === 'speaker1' ? t('speaker1') : s.speaker === 'speaker2' ? t('speaker2') : null)
  const progress = duration > 0 ? Math.min(1, time / duration) : 0
  const tone = useMemo(() => (active?.riskLevel === 'high'
    ? { box: 'border-danger-line bg-danger-soft', ink: 'text-danger-ink', badge: 'bg-danger-ink', Icon: ShieldAlert }
    : { box: 'border-amber-line bg-amber-soft', ink: 'text-amber-ink', badge: 'bg-amber-ink', Icon: AlertTriangle }), [active])

  return (
    <div className="cc-session mx-auto flex h-[var(--app-h)] w-full max-w-xl flex-col">
      <audio
        ref={audioRef}
        src={api.audioUrl(session.id, session.token)}
        preload="auto"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || r.source.durationSeconds)}
        onTimeUpdate={onTime}
        onSeeked={onTime}
        onPlay={() => { setPlaying(true); setEnded(false) }}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setEnded(true); onTime() }}
      />
      <header className="px-4 pt-4 sm:px-6">
        <div className="flex items-center gap-3 rounded-3xl bg-ink p-4 text-white shadow-lift">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10"><FileAudio aria-hidden className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight [overflow-wrap:anywhere]">{r.source.filename}</p>
            <p className="text-sm text-white/70">{t('recordedCall')} · <span className="whitespace-nowrap tabular-nums">{fmtTime(duration)}</span></p>
          </div>
        </div>
        <div role="status" aria-live="polite" className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <VoiceBars active={playing} />
            <span className="font-semibold">{ended ? t('callFinished') : playing ? t('listening') : t('paused')}{playing && '…'}</span>
          </div>
          <RiskBadge risk={level} label={statusText} />
        </div>
        {r.cached && <p className="mt-2 flex items-start gap-2 text-sm text-ink-soft"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{t('cachedResult')}</p>}
      </header>

      <div ref={scrollRef} className="cc-session-scroll flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6">
        {active && g && (
          <section ref={warnRef} role="alert" className={`cc-enter shrink-0 rounded-3xl border-2 p-4 shadow-lift ${tone.box}`} aria-labelledby="rec-warn-title">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`grid size-12 shrink-0 place-items-center rounded-2xl text-white ${tone.badge}`}><tone.Icon aria-hidden className="size-7" strokeWidth={2.2} /></span>
              <h2 id="rec-warn-title" className={`min-w-0 text-2xl font-bold leading-tight [overflow-wrap:break-word] ${tone.ink}`}>{active.riskLevel === 'high' ? t('highRisk') : t('caution')}</h2>
              <VoiceBars active={speaking} tone="danger" />
              <span className="ml-auto text-sm font-semibold tabular-nums text-ink-soft">{t('atTime', { time: fmtTime(active.timestampSeconds) })}</span>
            </div>
            <p className={`mt-3 text-lg font-semibold leading-snug [overflow-wrap:anywhere] ${tone.ink}`}>{g.reason}</p>
            {g.uncertainty && <p className="mt-2 flex items-start gap-2 text-ink-soft"><Info aria-hidden className="mt-1 size-4 shrink-0" />{g.uncertainty}</p>}
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-ink p-3 text-lg font-bold leading-snug text-white">
              <Hand aria-hidden className="mt-1 size-6 shrink-0" /><span><span className="sr-only">{t('whatToDo')}: </span>{g.action}</span>
            </p>
            <blockquote className={`mt-3 border-l-4 pl-3 italic ${active.riskLevel === 'high' ? 'border-danger-line' : 'border-amber-line'}`}>
              <span className="sr-only">{t('theySaid')}: </span>“{active.evidence.find((e) => e.category === active.primary)?.text ?? active.evidence[0]?.text}”
            </blockquote>
            {noVoice && <p className="mt-2 flex items-start gap-2 text-sm text-ink-soft"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{t('voiceUnavailable')}</p>}
            {showDetail && (
              <div className="cc-enter mt-3 rounded-2xl bg-surface p-3">
                <h3 className="mb-2 flex items-center gap-2 font-bold"><Tag aria-hidden className="size-4 text-teal" />{t('whyFlagged')}</h3>
                <ul className="flex flex-col gap-2">
                  {active.categories.map((c) => {
                    const ev = active.evidence.find((e) => e.category === c)
                    return (
                      <li key={c} className="rounded-xl bg-canvas p-3">
                        <p className="font-semibold">{locale.categories[c].label}</p>
                        <p className="mt-1 text-ink-soft">{locale.categories[c].reason}</p>
                        {ev && <p className="mt-1 flex items-start gap-1.5 text-ink-soft"><Quote aria-hidden className="mt-1 size-3.5 shrink-0" />“{ev.text}” · {fmtTime(ev.timestampSeconds)}</p>}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
              <Button variant="secondary" icon={Repeat} onClick={() => run('repeat')} className="px-3">{t('repeat')}</Button>
              <Button variant="secondary" icon={HelpCircle} onClick={() => run('explain')} className="px-3">{t('explain')}</Button>
            </div>
            {!playing && !ended && (
              <Button variant="ghost" icon={Play} className="mt-2 w-full" onClick={togglePlay}>{t('continueListening')}</Button>
            )}
            {prefs.contact && (
              <Button variant="secondary" icon={Phone} className="mt-2 w-full border-2 border-teal text-teal" onClick={() => dial(prefs.contact!.phone)}>
                {t('callContact', { name: prefs.contact.name })}
              </Button>
            )}
          </section>
        )}

        {segs.length === 0 && <p className="rounded-2xl bg-surface p-4 text-ink-soft">{t('noSpeech')}</p>}
        {segs.length > 0 && visible.length === 0 && <p className="text-center text-ink-soft">{t('transcriptPending')}</p>}
        <ol ref={listRef} aria-label={t('transcriptLabel')} className="flex flex-col gap-3">
          {visible.map((s) => {
            const risk = segRisk(s)
            const label = speakerLabel(s)
            const current = !ended && s.startSeconds <= time && time < s.endSeconds
            return (
              <li key={s.id} className="cc-enter flex flex-col items-start">
                <button type="button" onClick={() => seek(s.startSeconds)} className="mb-1 flex items-center gap-2 px-1 text-sm font-medium text-ink-soft hover:text-teal">
                  <span className="tabular-nums">{fmtTime(s.startSeconds)}</span>{label && <span>· {label}</span>}
                </button>
                <p lang={s.language === 'en' ? 'en' : s.language.startsWith('hi') ? 'hi' : undefined}
                  className={`max-w-[94%] rounded-3xl rounded-tl-md border px-4 py-3 text-lg transition-colors [overflow-wrap:break-word] ${
                    risk === 'high' ? 'border-danger-line bg-danger-soft font-semibold text-danger-ink'
                    : risk === 'caution' ? 'border-amber-line bg-amber-soft text-amber-ink'
                    : current ? 'border-teal/40 bg-teal-soft' : 'border-line bg-surface'}`}>
                  {s.text}
                </p>
                {risk !== 'none' && (
                  <span className={`mt-1.5 inline-flex flex-wrap items-center gap-1.5 px-1 text-sm font-semibold ${risk === 'high' ? 'text-danger-ink' : 'text-amber-ink'}`}>
                    {risk === 'high' ? <ShieldAlert aria-hidden className="size-4" /> : <AlertTriangle aria-hidden className="size-4" />}
                    {s.riskCategories.map((c) => locale.categories[c].label).join(' · ')}
                  </span>
                )}
              </li>
            )
          })}
        </ol>

        {(ended || reviewAll) && (
          <section aria-labelledby="warn-list-h" className="rounded-3xl border border-line bg-surface p-4 shadow-card">
            <h2 id="warn-list-h" className="mb-3 flex items-center gap-2 text-lg font-bold"><ListChecks aria-hidden className="size-5 text-teal" />{t('warningsTitle')}</h2>
            {r.warnings.length === 0 ? (
              <div className="flex items-start gap-3">
                <ShieldCheck aria-hidden className="mt-1 size-6 shrink-0 text-teal" />
                <div><p className="font-semibold">{t('noWarnings')}</p><p className="mt-1 text-ink-soft">{t('noWarningsBody')}</p></div>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {heard.map((w) => (
                  <li key={w.id}>
                    <button type="button" onClick={() => { setActive(w); warnRef.current?.scrollIntoView({ block: 'nearest' }) }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-canvas p-3 text-left hover:bg-teal-soft/60">
                      <RiskBadge risk={w.riskLevel} label={w.riskLevel === 'high' ? t('highRisk') : t('caution')} />
                      <span className="min-w-0 flex-1 [overflow-wrap:break-word]">{locale.categories[w.primary].label}</span>
                      <span className="text-sm tabular-nums text-ink-soft">{fmtTime(w.timestampSeconds)}</span>
                      <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {active && (
          <details className="mt-3">
            <summary className="cursor-pointer py-2 text-center text-sm font-medium text-teal">{t('speakNow')}</summary>
            <VoiceCommand allowed={['repeat', 'explain', 'what', 'stop']} onCommand={run} hint={t('voiceHint')} onChangeLanguage={onChangeLanguage} />
          </details>
        )}
        <p className="mt-2 text-center text-sm text-ink-soft">{t('recordingNote')}</p>
      </div>

      <footer className="cc-session-footer border-t border-line bg-surface px-4 pb-5 pt-3 sm:px-6">
        <div className="mb-1 flex items-center justify-between text-sm tabular-nums text-ink-soft">
          <span>{fmtTime(time)}</span><span>{fmtTime(duration)}</span>
        </div>
        <div className="relative mb-3 h-6">
          <input type="range" min={0} max={duration || 0} step={0.1} value={Math.min(time, duration || 0)} aria-label={t('seek')}
            onChange={(e) => seek(Number(e.target.value))}
            className="absolute inset-0 w-full cursor-pointer accent-[var(--color-teal)]" style={{ background: 'transparent' }} />
          {r.warnings.map((w) => (
            <span key={w.id} aria-hidden title={fmtTime(w.timestampSeconds)}
              className={`pointer-events-none absolute top-0 h-2 w-1 rounded-full ${w.riskLevel === 'high' ? 'bg-danger-ink' : 'bg-amber-ink'}`}
              style={{ left: `${duration ? (w.timestampSeconds / duration) * 100 : 0}%` }} />
          ))}
          <span className="sr-only">{Math.round(progress * 100)}%</span>
        </div>
        {ended ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
            <Button variant="secondary" icon={RotateCcw} onClick={replay} className="px-3">{t('replay')}</Button>
            <Button variant="secondary" icon={ScrollText} onClick={() => { setReviewAll(true); listRef.current?.firstElementChild?.scrollIntoView() }} className="px-3">{t('reviewTranscript')}</Button>
            <Button variant="secondary" icon={ListChecks} onClick={() => { setReviewAll(true); document.getElementById('warn-list-h')?.scrollIntoView() }} className="px-3">{t('reviewWarnings')}</Button>
            <Button variant="danger" icon={Trash2} onClick={() => void end(true)} className="px-3">{t('clearSession')}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <IconButton icon={RotateCcw} label={t('restart')} onClick={replay} className="border border-line" />
            <IconButton icon={playing ? Pause : Play} label={playing ? t('pause') : t('play')} onClick={togglePlay}
              className="size-14 bg-teal-soft text-teal-dark hover:bg-teal-soft/70" />
            <Button variant="danger" icon={Square} className="min-w-[9rem] flex-1" onClick={() => void end(false)}>{t('stop')}</Button>
          </div>
        )}
      </footer>
    </div>
  )
}
