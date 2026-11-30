import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pause, Play, RotateCcw, Square, AlertTriangle, ShieldAlert, ShieldCheck, Info, Repeat, Hand, Phone, Trash2, ChevronDown, ArrowLeft, LocateFixed, Quote } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import type { AnalysisResult, AnalysisWarning, AudioEvidence, Segment, SpeakerInfo, SpeakerRole } from '../analysis/types'
import { guidanceFor } from '../engine/guidance'
import { api } from '../lib/api'
import { dial, speak, stopSpeaking, type SpeakResult } from '../lib/speech'
import { useWarningPlayback } from '../lib/warningPlayback'
import { Button, IconButton, RiskBadge, VoiceBars } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'
import { LANGUAGES, type Command } from '../i18n'
import { fmtTime, levelAt, warningsHeard } from '../analysis/playback'

/** A role is shown only when there is real evidence for it (never from roleSource 'unknown'). */
const knownRole = (sp: SpeakerInfo | undefined): SpeakerRole =>
  sp && sp.role !== 'unknown' && sp.roleSource !== 'unknown' ? sp.role : 'unknown'

type SpeechIssue = 'noVoice' | 'timeout' | 'failed'
/** Why a warning was not heard, or null when it was spoken (or deliberately stopped). */
export function speechIssue(r: SpeakResult | null): SpeechIssue | null {
  if (!r || r.spoken) return null
  const o = r.outcome ?? r.reason
  if (o === 'no-voice' || o === 'unsupported') return 'noVoice'
  if (o === 'timeout') return 'timeout'
  if (o === 'cancelled' || o === 'stopped') return null
  return 'failed'
}

/**
 * Wraps only the exact evidence phrases in <mark>. Whole segments are never coloured just because
 * one term in them contributed to a warning.
 */
export function highlight(text: string, needles: string[]): ReactNode {
  const ranges: [number, number][] = []
  const lower = text.toLowerCase()
  for (const n of needles) {
    const q = n.trim()
    if (!q) continue
    let i = text.indexOf(q)
    if (i < 0) i = lower.indexOf(q.toLowerCase())
    if (i >= 0) ranges.push([i, i + q.length])
  }
  if (!ranges.length) return text
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([...r])
  }
  const out: ReactNode[] = []
  let at = 0
  merged.forEach(([a, b], k) => {
    if (a > at) out.push(<Fragment key={`t${k}`}>{text.slice(at, a)}</Fragment>)
    out.push(<mark key={`m${k}`} data-evidence className="rounded bg-amber-soft px-0.5 text-inherit underline decoration-amber-ink decoration-2 underline-offset-4">{text.slice(a, b)}</mark>)
    at = b
  })
  if (at < text.length) out.push(<Fragment key="end">{text.slice(at)}</Fragment>)
  return out
}

/** The precise words to mark for one evidence item: the matched phrase when it is in the text, else the quote. */
const evidenceNeedle = (e: AudioEvidence, segText: string) =>
  e.phrase && segText.toLowerCase().includes(e.phrase.toLowerCase()) ? e.phrase : e.text

/**
 * Plays the original recording and reveals the transcript and warnings on the audio clock.
 * When playback reaches a warning's evidence, the recording pauses, the warning is spoken,
 * and playback resumes unless the user paused or ended the session meanwhile.
 * Warnings stay on screen until a newer one replaces them; they never auto-dismiss.
 */
export function RecordedSession({ session, onEnd, onChangeLanguage }: {
  session: { id: string; token: string; result: AnalysisResult; title?: string }
  onEnd: (cleared: boolean) => void
  onChangeLanguage: () => void
}) {
  const { t, prefs, locale, bcp47 } = usePrefs()
  const [r, setR] = useState<AnalysisResult>(session.result)
  const audioRef = useRef<HTMLAudioElement>(null)
  const nowRef = useRef<HTMLElement>(null)
  const warnRef = useRef<HTMLElement>(null)
  const transcriptRef = useRef<HTMLDetailsElement>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(r.source.durationSeconds)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [active, setActive] = useState<AnalysisWarning | null>(null)
  const [issue, setIssue] = useState<SpeechIssue | null>(null)
  /** False once the user scrolls away; auto-scroll then stops until "Jump to current". */
  const [following, setFollowing] = useState(true)
  const [roleBusy, setRoleBusy] = useState(false)
  const [roleError, setRoleError] = useState(false)
  /** Warnings already reached on the audio clock (only the newest due one is spoken). */
  const seen = useRef(new Set<string>())

  // Spoken-warning lifecycle (spec 6.2): pause → speak → resume only if still appropriate.
  const { machine, snapshot } = useWarningPlayback({
    isMediaPlaying: () => Boolean(audioRef.current && !audioRef.current.paused),
    pauseMedia: () => audioRef.current?.pause(),
    playMedia: () => audioRef.current?.play().catch(() => {}),
    speak: (text) => speak(text, bcp47, prefs.speed),
    cancelSpeech: stopSpeaking,
  }, prefs.lang)
  const speaking = snapshot.phase === 'speaking'

  const segs = r.transcript.segments
  const showAll = ended
  const level = showAll ? r.final.level : levelAt(r.warnings, time)
  const heard = showAll ? r.warnings : warningsHeard(r.warnings, time)
  const visible = showAll ? segs : segs.filter((s) => s.startSeconds <= time)
  const current = [...visible].reverse().find((s) => s.startSeconds <= time) ?? null
  // The most relevant warning: the one just announced, else the latest heard.
  const shown = active ?? (heard.length ? heard[heard.length - 1] : null)
  const earlier = heard.filter((w) => w.id !== shown?.id).reverse()

  /** User-requested speech (Repeat, voice commands): the recording is paused first, never talked over. */
  const say = useCallback(async (text: string) => {
    await machine.userPause()
    const res = await speak(text, bcp47, prefs.speed)
    setIssue(speechIssue(res))
    return res
  }, [machine, bcp47, prefs.speed])

  const announce = useCallback(async (w: AnalysisWarning) => {
    setActive(w)
    navigator.vibrate?.([200, 100, 200])
    const res = await machine.warningDue({ id: w.id, at: w.timestampSeconds, text: guidanceFor(w, locale).spoken })
    if (res) setIssue(speechIssue(res))
  }, [machine, locale])

  const onTime = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    const now = a.currentTime
    setTime(now)
    const due = r.warnings.filter((w) => w.timestampSeconds <= now + 0.05 && !seen.current.has(w.id))
    if (due.length) {
      due.forEach((w) => seen.current.add(w.id))
      void announce(due[due.length - 1])
    }
  }, [r.warnings, announce])

  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = () => { onTime(); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, onTime])

  useEffect(() => () => { stopSpeaking(); audioRef.current?.pause() }, [])

  useEffect(() => {
    const onHide = () => void api.remove(session.id, session.token)
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [session.id, session.token])

  // Manual scrolling (touch, wheel, keys) stops auto-follow.
  useEffect(() => {
    const away = () => setFollowing(false)
    const key = (e: KeyboardEvent) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) && !(e.target instanceof HTMLInputElement)) away() }
    window.addEventListener('wheel', away, { passive: true })
    window.addEventListener('touchmove', away, { passive: true })
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('wheel', away); window.removeEventListener('touchmove', away); window.removeEventListener('keydown', key) }
  }, [])

  const scrollToCurrent = useCallback((smooth: boolean) => {
    const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto'
    if (active && warnRef.current) warnRef.current.scrollIntoView({ behavior, block: 'start' })
    else nowRef.current?.scrollIntoView({ behavior, block: 'nearest' })
  }, [active])

  // Follow the current segment and newly announced warnings, only while following.
  useEffect(() => {
    if (following && playing) scrollToCurrent(true)
  }, [current?.id, active?.id, following, playing, scrollToCurrent])

  const togglePlay = () => {
    const a = audioRef.current
    if (!a) return
    // While a warning is being spoken the recording is held, but the session is still running:
    // Pause then stops the speech and stays paused (spec 6.2).
    if (a.paused && !speaking) {
      setFollowing(true)
      if (ended) replay()
      else void machine.userPlay()
    } else void machine.userPause()
  }

  const seek = (to: number) => {
    const a = audioRef.current
    if (!a) return
    a.currentTime = to
    machine.seeked(to + 0.05)
    for (const w of r.warnings) if (w.timestampSeconds > to + 0.05) seen.current.delete(w.id)
    if (active && active.timestampSeconds > to + 0.05) setActive(null)
    setTime(to)
  }

  const replay = () => {
    machine.reset()
    void stopSpeaking()
    seen.current.clear()
    setActive(null)
    setIssue(null)
    setEnded(false)
    setFollowing(true)
    const a = audioRef.current
    if (a) { a.currentTime = 0; void machine.userPlay() }
  }

  const end = async (clear: boolean) => {
    await machine.endSession()
    audioRef.current?.pause()
    await api.remove(session.id, session.token)
    onEnd(clear)
  }

  /** Exact evidence words per segment, only for warnings already reached (positive evidence only). */
  const marks = useMemo(() => {
    const m = new Map<string, string[]>()
    const byId = new Map(segs.map((s) => [s.id, s.text]))
    for (const w of heard) for (const e of w.evidence) {
      if ((e.polarity ?? 'positive') !== 'positive') continue
      const segText = byId.get(e.segmentId)
      if (segText == null) continue
      m.set(e.segmentId, [...(m.get(e.segmentId) ?? []), evidenceNeedle(e, segText)])
    }
    return m
  }, [heard, segs])

  const g = shown ? guidanceFor(shown, locale) : null
  const run = useCallback((cmd: Command) => {
    if (!shown || !g) return
    if (cmd === 'repeat') void say(g.spoken)
    if (cmd === 'explain') void say(shown.categories.map((c) => locale.categories[c].reason).join(' '))
    if (cmd === 'what') void say(g.action)
    if (cmd === 'stop') void end(false)
  }, [shown, g, say, locale])

  const speakerOf = (id: string | null | undefined) => (id ? r.speakers?.find((s) => s.speakerId === id) : undefined)
  /** "Speaker 1", or "Speaker 1 · Caller" only when the role has real evidence. */
  const speakerLabel = (id: string | null | undefined, legacy?: Segment['speaker']): string | null => {
    const sp = speakerOf(id)
    if (!sp) return legacy === 'speaker1' ? t('speaker1') : legacy === 'speaker2' ? t('speaker2') : null
    const role = knownRole(sp)
    const name = t('speakerN', { n: String(sp.index) })
    return role === 'caller' ? `${name} · ${t('roleCaller')}` : role === 'recipient' ? `${name} · ${t('roleRecipient')}` : name
  }

  const evidenceFor = (w: AnalysisWarning): AudioEvidence | undefined =>
    w.evidence.find((e) => e.category === w.primary && (e.polarity ?? 'positive') === 'positive') ?? w.evidence[0]
  /** "The caller said" only when the warning is attributed to a speaker with a known caller role. */
  const saidHeading = (w: AnalysisWarning, ev: AudioEvidence | undefined) =>
    w.attribution === 'caller' && ev && knownRole(speakerOf(ev.speakerId)) === 'caller' ? t('theySaid') : t('whatWasSaid')

  const markCaller = async (speakerId: string | null) => {
    setRoleBusy(true)
    setRoleError(false)
    try {
      let next = r
      for (const sp of r.speakers ?? []) {
        const role: SpeakerRole = speakerId === null ? 'unknown' : sp.speakerId === speakerId ? 'caller' : 'recipient'
        next = await api.setSpeakerRole(session.id, session.token, sp.speakerId, role)
      }
      setR(next)
      if (active) setActive(next.warnings.find((w) => w.id === active.id) ?? null)
    } catch {
      setRoleError(true)
    } finally {
      setRoleBusy(false)
    }
  }
  const userCaller = r.speakers?.find((s) => s.role === 'caller' && s.roleSource !== 'unknown')?.speakerId ?? null

  /** Diarization did not run or failed: say so; never invent speaker labels. */
  const speakersUnknown = Boolean(r.diarization && r.diarization.status !== 'ok' && r.diarization.status !== 'channels') && !(r.speakers && r.speakers.length >= 2)
  const statusText = level === 'high' ? t('statusDanger') : level === 'caution' ? t('statusCaution') : t('statusNone')
  const progress = duration > 0 ? Math.min(1, time / duration) : 0
  const tone = shown?.riskLevel === 'high'
    ? { box: 'border-danger-line bg-danger-soft', ink: 'text-danger-ink', line: 'border-danger-line', badge: 'bg-danger-ink', Icon: ShieldAlert }
    : { box: 'border-amber-line bg-amber-soft', ink: 'text-amber-ink', line: 'border-amber-line', badge: 'bg-amber-ink', Icon: AlertTriangle }
  const ev = shown ? evidenceFor(shown) : undefined
  const evSpeaker = ev ? speakerLabel(ev.speakerId) : null
  const currentSpeaker = current ? speakerLabel(current.speakerId, current.speaker) : null
  const langAttr = (l: string) => (l === 'en' ? 'en' : l.startsWith('hi') ? 'hi' : undefined)
  const summary = 'flex min-h-12 cursor-pointer list-none items-center gap-3 py-2 text-lg font-bold [&::-webkit-details-marker]:hidden'

  return (
    <div className="cc-rec mx-auto flex min-h-[var(--app-h)] w-full max-w-xl flex-col">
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

      {/* Top bar: back/end, session title, one risk indicator. Not sticky: with long titles or
          Extra Large text a pinned header would take too much of a phone screen. */}
      <header className="cc-rec-top flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3 py-2">
        <IconButton icon={ArrowLeft} label={t('stop')} onClick={() => void end(false)} />
        <h1 className="min-w-0 flex-1 basis-[9rem] text-lg font-bold leading-snug [overflow-wrap:anywhere]">{session.title ?? r.source.filename}</h1>
        <span role="status" aria-live="polite" className="ml-auto"><RiskBadge risk={level} label={statusText} /></span>
      </header>

      <main className="flex flex-1 flex-col gap-6 px-5 pb-8 pt-5">
        {/* Player */}
        <section aria-label={t('recordedCall')} className="rounded-3xl bg-ink p-5 text-white shadow-lift">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-3 font-semibold [overflow-wrap:anywhere]">
              <VoiceBars active={playing} />
              {ended ? t('callFinished') : playing ? t('listening') : t('paused')}
            </span>
            <span className="text-2xl font-bold tabular-nums">{fmtTime(time)}<span className="text-base font-medium text-white/70"> / {fmtTime(duration)}</span></span>
          </div>
          <div className="relative mt-3 h-12">
            <input type="range" min={0} max={duration || 0} step={0.1} value={Math.min(time, duration || 0)} aria-label={t('seek')}
              aria-valuetext={`${fmtTime(time)} / ${fmtTime(duration)}`}
              onChange={(e) => seek(Number(e.target.value))}
              className="absolute inset-0 h-12 w-full cursor-pointer accent-[#9fd9d2]" />
            {r.warnings.map((w) => (
              <span key={w.id} aria-hidden
                className={`pointer-events-none absolute top-1 h-2.5 w-1.5 rounded-full ${w.riskLevel === 'high' ? 'bg-[#ff8f86]' : 'bg-[#f0d58e]'}`}
                style={{ left: `${duration ? (w.timestampSeconds / duration) * 100 : 0}%` }} />
            ))}
            <span className="sr-only">{Math.round(progress * 100)}%</span>
          </div>
          {r.cached && <p className="mt-2 flex items-start gap-2 text-sm text-white/75"><Info aria-hidden className="mt-1 size-4 shrink-0" />{t('cachedResult')}</p>}
        </section>

        {/* Current transcript segment */}
        <section ref={nowRef} aria-labelledby="now-h" >
          <h2 id="now-h" className="mb-2 text-base font-semibold text-ink-soft">
            {t('nowPlaying')}{current && <> · <span className="tabular-nums">{fmtTime(current.startSeconds)}</span>{currentSpeaker && <> · {currentSpeaker}</>}</>}
          </h2>
          {segs.length === 0 ? <p className="rounded-2xl bg-surface p-4 text-ink-soft">{t('noSpeech')}</p>
            : current ? (
              <p lang={langAttr(current.language)} className="rounded-3xl border border-teal/30 bg-teal-soft px-5 py-4 text-xl leading-relaxed [overflow-wrap:break-word]">{highlight(current.text, marks.get(current.id) ?? [])}</p>
            ) : <p className="rounded-3xl border border-line bg-surface px-5 py-4 text-ink-soft">{t('transcriptPending')}</p>}
        </section>

        {/* The one prominent warning */}
        {shown && g && (
          <section ref={warnRef} role="alert" aria-labelledby="rec-warn-title" className={`cc-enter rounded-3xl border-2 p-5 shadow-lift ${tone.box}`}>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`grid size-12 shrink-0 place-items-center rounded-2xl text-white ${tone.badge}`}><tone.Icon aria-hidden className="size-7" strokeWidth={2.2} /></span>
              <h2 id="rec-warn-title" className={`min-w-0 flex-1 text-2xl font-bold leading-tight [overflow-wrap:break-word] ${tone.ink}`}>{shown.riskLevel === 'high' ? t('highRisk') : t('caution')}</h2>
              <VoiceBars active={speaking} tone="danger" />
            </div>

            {ev && (
              <div className="mt-4">
                <h3 className="text-base font-semibold text-ink-soft">{saidHeading(shown, ev)}{evSpeaker && <> · {evSpeaker}</>} · <span className="tabular-nums">{fmtTime(ev.timestampSeconds)}</span></h3>
                <blockquote lang={langAttr(segs.find((s) => s.id === ev.segmentId)?.language ?? '')} className={`mt-1 border-l-4 pl-4 text-lg leading-relaxed [overflow-wrap:break-word] ${tone.line}`}>“{highlight(ev.text, ev.phrase ? [evidenceNeedle(ev, ev.text)] : [])}”</blockquote>
              </div>
            )}

            <h3 className="mt-4 text-base font-semibold text-ink-soft">{t('whyFlagged')}</h3>
            <p className={`mt-1 text-lg font-semibold leading-snug [overflow-wrap:break-word] ${tone.ink}`}>{g.reason}</p>
            {g.uncertainty && <p className="mt-2 flex items-start gap-2 text-ink-soft"><Info aria-hidden className="mt-1 size-4 shrink-0" />{g.uncertainty}</p>}

            <p className="mt-4 flex items-start gap-3 rounded-2xl bg-ink p-4 text-lg font-bold leading-snug text-white">
              <Hand aria-hidden className="mt-0.5 size-6 shrink-0" /><span><span className="sr-only">{t('whatToDo')}: </span>{g.action}</span>
            </p>
            {issue && (
              <p data-testid="speech-issue" className="mt-2 flex items-start gap-2 text-ink-soft">
                <Info aria-hidden className="mt-1 size-4 shrink-0" />
                {issue === 'noVoice' ? `${t('voiceUnavailable')} (${LANGUAGES.find((l) => l.code === prefs.lang)?.native ?? prefs.lang})` : issue === 'timeout' ? t('voiceTimeout') : t('voiceFailed')}
              </p>
            )}
            <div className="mt-3 flex flex-col gap-2">
              {prefs.contact && (
                <Button variant="secondary" icon={Phone} className="w-full border-2 border-teal text-teal" onClick={() => dial(prefs.contact!.phone)}>
                  {t('callContact', { name: prefs.contact.name })}
                </Button>
              )}
              <Button variant="ghost" icon={Repeat} className="w-full" onClick={() => run('repeat')}>{t('repeat')}</Button>
            </div>
          </section>
        )}
        {ended && r.warnings.length === 0 && (
          <section className="flex items-start gap-3 rounded-3xl border border-line bg-surface p-5">
            <ShieldCheck aria-hidden className="mt-1 size-6 shrink-0 text-teal" />
            <div><p className="font-semibold">{t('noWarnings')}</p><p className="mt-1 text-ink-soft">{t('noWarningsBody')}</p></div>
          </section>
        )}

        {/* Collapsible: earlier warnings, full transcript, analysis details */}
        <div className="flex flex-col divide-y divide-line rounded-3xl border border-line bg-surface px-5">
          {earlier.length > 0 && (
            <details className="group py-1">
              <summary className={summary}><ChevronDown aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-180" /><span className="flex-1">{t('earlierWarnings')} ({earlier.length})</span></summary>
              <ul className="flex flex-col gap-2 pb-3">
                {earlier.map((w) => (
                  <li key={w.id}>
                    <button type="button" onClick={() => { setActive(w); requestAnimationFrame(() => warnRef.current?.scrollIntoView({ block: 'start' })) }}
                      className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-canvas p-3 text-left hover:bg-teal-soft/60">
                      <RiskBadge risk={w.riskLevel} label={w.riskLevel === 'high' ? t('highRisk') : t('caution')} />
                      <span className="min-w-0 flex-1 basis-[8rem] [overflow-wrap:break-word]">{locale.categories[w.primary].label}</span>
                      <span className="text-sm tabular-nums text-ink-soft">{fmtTime(w.timestampSeconds)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <details ref={transcriptRef} className="group py-1">
            <summary className={summary}><ChevronDown aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-180" /><span className="flex-1">{t('fullTranscript')}</span></summary>
            {speakersUnknown && <p className="flex items-start gap-2 pb-2 text-ink-soft"><Info aria-hidden className="mt-1 size-4 shrink-0" />{t('speakersUnavailable')}</p>}
            <ol aria-label={t('transcriptLabel')} className="flex flex-col gap-4 pb-4">
              {visible.map((s) => {
                const label = speakerLabel(s.speakerId, s.speaker)
                const isNow = !ended && s.id === current?.id
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => seek(s.startSeconds)} className="flex min-h-12 w-full flex-col items-start rounded-2xl px-3 py-2 text-left hover:bg-teal-soft/50"
                      aria-current={isNow ? 'true' : undefined}>
                      <span className="text-sm font-medium text-ink-soft"><span className="tabular-nums">{fmtTime(s.startSeconds)}</span>{label && <> · {label}</>}</span>
                      <span lang={langAttr(s.language)} className={`mt-0.5 [overflow-wrap:break-word] ${isNow ? 'font-semibold text-teal-dark' : ''}`}>{highlight(s.text, marks.get(s.id) ?? [])}</span>
                    </button>
                  </li>
                )
              })}
              {visible.length === 0 && <li className="px-3 text-ink-soft">{t('transcriptPending')}</li>}
            </ol>
          </details>

          <details className="group py-1">
            <summary className={summary}><ChevronDown aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-180" /><span className="flex-1">{t('analysisDetails')}</span></summary>
            <div className="flex flex-col gap-4 pb-4">
              <p><span className="font-semibold">{t('riskScore')}:</span> <span className="tabular-nums">{r.final.score}</span></p>
              {r.final.categories.length > 0 && (
                <div>
                  <h3 className="font-semibold">{t('detectedCategories')}</h3>
                  <ul className="mt-1 flex flex-col gap-2">
                    {r.final.categories.map((c) => {
                      const e = r.warnings.flatMap((w) => w.evidence).find((x) => x.category === c)
                      return (
                        <li key={c} className="rounded-xl bg-canvas p-3">
                          <p className="font-semibold">{locale.categories[c].label}</p>
                          <p className="mt-1 text-ink-soft">{locale.categories[c].reason}</p>
                          {e && <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-soft [overflow-wrap:anywhere]"><Quote aria-hidden className="mt-1 size-3.5 shrink-0" />{fmtTime(e.timestampSeconds)} · {e.source}{e.polarity ? ` · ${e.polarity}` : ''}{e.modelScore != null ? ` · ${e.modelScore.toFixed(2)}` : ''}</p>}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
              {r.speakers && r.speakers.length >= 2 ? (
                <fieldset disabled={roleBusy}>
                  <legend className="font-semibold">{t('whichIsCaller')}</legend>
                  <p className="mt-1 text-sm text-ink-soft">{t('whichIsCallerHelp')}</p>
                  <div className="mt-2 flex flex-col gap-2">
                    {[...r.speakers].sort((a, b) => a.index - b.index).map((sp) => (
                      <label key={sp.speakerId} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-2 has-[:checked]:border-teal has-[:checked]:bg-teal-soft">
                        <input type="radio" name="caller" className="size-5 accent-[var(--color-teal)]" checked={userCaller === sp.speakerId} onChange={() => void markCaller(sp.speakerId)} />
                        <span className="flex-1">{t('speakerN', { n: String(sp.index) })} <span className="text-sm text-ink-soft tabular-nums">· {fmtTime(sp.totalSeconds)}</span></span>
                      </label>
                    ))}
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-2 has-[:checked]:border-teal has-[:checked]:bg-teal-soft">
                      <input type="radio" name="caller" className="size-5 accent-[var(--color-teal)]" checked={userCaller === null} onChange={() => void markCaller(null)} />
                      <span className="flex-1">{t('roleNotSet')}</span>
                    </label>
                  </div>
                  {roleError && <p role="alert" className="mt-2 text-danger-ink">{t('roleSaveFailed')}</p>}
                </fieldset>
              ) : speakersUnknown ? (
                <p className="text-ink-soft">{t('speakersUnavailable')}</p>
              ) : null}
              <p className="text-sm text-ink-soft [overflow-wrap:anywhere]">{r.models.asr.id} · {r.models.classifier.id}{r.diarization?.model ? ` · ${r.diarization.model}` : ''}{r.policy ? ` · ${r.policy.version}` : ''}</p>
            </div>
          </details>

          {shown && (
            <details className="group py-1">
              <summary className={summary}><ChevronDown aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-180" /><span className="flex-1">{t('speakNow')}</span></summary>
              <div className="pb-3"><VoiceCommand allowed={['repeat', 'explain', 'what', 'stop']} onCommand={run} hint={t('voiceHint')} onChangeLanguage={onChangeLanguage} /></div>
            </details>
          )}
        </div>
        <p className="text-center text-sm text-ink-soft">{t('recordingNote')}</p>
      </main>

      {/* Persistent playback controls. In normal flow + sticky, so they reserve their own space. */}
      <footer className="cc-rec-bar sticky bottom-0 z-20 border-t border-line bg-surface/95 px-5 pt-3 backdrop-blur" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        {!following && !ended && (
          <Button variant="ghost" icon={LocateFixed} className="mb-2 w-full" onClick={() => { setFollowing(true); scrollToCurrent(true) }}>{t('jumpToCurrent')}</Button>
        )}
        {ended ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
            <Button variant="secondary" icon={RotateCcw} onClick={replay} className="px-3">{t('replay')}</Button>
            <Button variant="danger" icon={Trash2} onClick={() => void end(true)} className="px-3">{t('clearSession')}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <IconButton icon={RotateCcw} label={t('restart')} onClick={replay} className="border border-line" />
            <IconButton icon={playing || speaking ? Pause : Play} label={playing || speaking ? t('pause') : t('play')} onClick={togglePlay}
              className="size-14 bg-teal text-white hover:bg-teal-dark" />
            <Button variant="danger" icon={Square} className="min-w-[6rem] flex-1 px-3" onClick={() => void end(false)}>{t('stop')}</Button>
          </div>
        )}
      </footer>
    </div>
  )
}
