import { useCallback, useEffect, useMemo, useState } from 'react'
import { ShieldAlert, AlertTriangle, Repeat, HelpCircle, Square, Phone, Hand, Quote, Info, Tag } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { LOCALES, type Command } from '../i18n'
import type { ScenarioMeta } from '../data/scenarios'
import { assess } from '../engine/detect'
import { dial, speak, stopSpeaking, useSpeaking } from '../lib/speech'
import { Button, VoiceBars } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'

/**
 * Warning and guidance. Recomputes the assessment from the lines heard so far (nothing is
 * stored), shows the matched categories with transcript evidence, and speaks the guidance.
 * It never dismisses itself; only the user leaves this screen.
 */
export function Warning({ scenario, lastLine, onStop, onChangeLanguage }: {
  scenario: ScenarioMeta
  lastLine: number
  onStop: () => void
  onChangeLanguage: () => void
}) {
  const { t, prefs, locale, bcp47 } = usePrefs()
  const script = locale.scenarios[scenario.id]
  const a = useMemo(() => assess(script.lines.slice(0, lastLine + 1), locale, LOCALES.en), [script, lastLine, locale])
  const primary = a.primary ?? 'urgency'
  const cat = locale.categories[primary]
  const high = a.level === 'high'
  const label = high ? t('highRisk') : t('caution')
  // The exact sentence that matched the main category.
  const sentence = (a.evidence.find((e) => e.category === primary) ?? a.evidence[a.evidence.length - 1])?.text ?? ''

  const [showDetail, setShowDetail] = useState(false)
  const [noVoice, setNoVoice] = useState(false)
  const speaking = useSpeaking()

  const say = useCallback(async (text: string) => {
    const r = await speak(text, bcp47, prefs.speed)
    if (r.reason === 'no-voice' || r.reason === 'unsupported') setNoVoice(true)
  }, [bcp47, prefs.speed])
  const warningText = `${label}. ${cat.reason} ${cat.action}`

  const run = useCallback((cmd: Command) => {
    if (cmd === 'repeat') say(warningText)
    if (cmd === 'explain') { setShowDetail(true); say(script.detail) }
    if (cmd === 'what') say(cat.action)
    if (cmd === 'stop') onStop()
  }, [say, warningText, script.detail, cat.action, onStop])

  // Speak the warning as soon as it appears; vibrate where supported. Never sound-only.
  useEffect(() => {
    navigator.vibrate?.([200, 100, 200])
    say(warningText)
    return () => { stopSpeaking() }
  }, [say, warningText])

  const tone = high
    ? { box: 'border-danger-line bg-danger-soft', ink: 'text-danger-ink', badge: 'bg-danger-ink', Icon: ShieldAlert }
    : { box: 'border-amber-line bg-amber-soft', ink: 'text-amber-ink', badge: 'bg-amber-ink', Icon: AlertTriangle }

  return (
    <div className="mx-auto flex min-h-[var(--app-h)] w-full max-w-xl flex-col">
      <main className="cc-enter flex flex-1 flex-col gap-5 px-4 py-5 sm:px-6" aria-labelledby="warn-title">
        <section role="alert" className={`rounded-3xl border-2 p-5 sm:p-6 ${tone.box}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`grid size-14 shrink-0 place-items-center rounded-2xl text-white ${tone.badge}`}>
              <tone.Icon aria-hidden className="size-8" strokeWidth={2.2} />
            </span>
            <h1 id="warn-title" className={`min-w-0 text-3xl font-bold leading-tight [overflow-wrap:break-word] ${tone.ink}`}>{label}</h1>
            <VoiceBars active={speaking} tone="danger" />
          </div>
          <p className={`mt-4 text-xl font-semibold leading-snug ${tone.ink}`}>{cat.reason}</p>
          {noVoice && <p className="mt-3 flex items-start gap-2 text-ink-soft"><Info aria-hidden className="mt-1 size-4 shrink-0" />{t('voiceUnavailable')}</p>}
        </section>

        <section className="rounded-3xl border border-line bg-surface p-5 shadow-card">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-soft">
            <Quote aria-hidden className="size-4" />{t('theySaid')}
          </h2>
          <blockquote className={`mt-2 border-l-4 pl-4 text-lg italic ${high ? 'border-danger-line' : 'border-amber-line'}`}>“{sentence}”</blockquote>
        </section>

        <section className="rounded-3xl bg-ink p-5 text-white shadow-lift sm:p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-white/70">{t('whatToDo')}</h2>
          <p className="mt-2 flex items-start gap-3 text-2xl font-bold leading-snug">
            <Hand aria-hidden className="mt-1 size-7 shrink-0" />{cat.action}
          </p>
        </section>

        <section className="rounded-3xl border border-line bg-surface p-5 shadow-card">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Tag aria-hidden className="size-5 text-teal" />{t('whyFlagged')}</h2>
          <ul className="flex flex-col gap-3">
            {a.categories.map((c) => {
              const ev = a.evidence.find((e) => e.category === c)!
              return (
                <li key={c} className="rounded-2xl bg-canvas p-3">
                  <p className="font-semibold">{locale.categories[c].label}</p>
                  <p className="mt-1 text-ink-soft">“{ev.text}”</p>
                </li>
              )
            })}
          </ul>
        </section>

        {showDetail && (
          <section aria-live="polite" className="cc-enter rounded-3xl border border-line bg-surface p-5 shadow-card">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-bold"><HelpCircle aria-hidden className="size-5 text-teal" />{t('explain')}</h2>
            <p className="text-lg">{script.detail}</p>
          </section>
        )}

        {prefs.contact && (
          <Button variant="secondary" icon={Phone} className="border-2 border-teal text-teal" onClick={() => dial(prefs.contact!.phone)}>
            {t('callContact', { name: prefs.contact.name })}
          </Button>
        )}

        <VoiceCommand allowed={['repeat', 'explain', 'what', 'stop']} onCommand={run} hint={t('voiceHint')} onChangeLanguage={onChangeLanguage} />
        <Button variant="ghost" onClick={() => run('what')}>{t('whatShouldIDo')}</Button>
      </main>

      <footer className="cc-actions sticky bottom-0 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2 border-t border-line bg-canvas/95 px-4 py-4 backdrop-blur sm:px-6">
        <Button variant="secondary" icon={Repeat} onClick={() => run('repeat')} className="px-3 py-2">{t('repeat')}</Button>
        <Button variant="secondary" icon={HelpCircle} onClick={() => run('explain')} className="px-3 py-2">{t('explain')}</Button>
        <Button variant="danger" icon={Square} onClick={onStop} className="px-3 py-2">{t('stop')}</Button>
      </footer>
    </div>
  )
}
