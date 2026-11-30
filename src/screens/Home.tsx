import { Settings, ShieldCheck, Lock, Play, FlaskConical } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { Button, IconButton, Screen } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'

export function Home({ onStart, onSettings }: { onStart: () => void; onSettings: () => void }) {
  const { t } = usePrefs()
  const h = new Date().getHours()
  const greeting = h < 12 ? t('greetingMorning') : h < 17 ? t('greetingAfternoon') : t('greetingEvening')

  return (
    <Screen right={<IconButton icon={Settings} label={t('settings')} onClick={onSettings} />}>
      <div className="mt-4">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-line bg-amber-soft px-3 py-1 text-sm font-semibold text-amber-ink">
          <FlaskConical aria-hidden className="size-4" />{t('demoBadge')}
        </span>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{greeting}</h1>
        <p className="mt-1 text-lg text-ink-soft">{t('tagline')}</p>
      </div>

      <section aria-live="polite" className="flex flex-1 flex-col items-center justify-center gap-6 py-4 text-center">
        <div className="relative grid size-40 place-items-center">
          <span aria-hidden className="cc-pulse absolute inset-0 rounded-full bg-teal/15" />
          <span aria-hidden className="absolute inset-3 rounded-full bg-teal-soft" />
          <span className="relative grid size-24 place-items-center rounded-full bg-teal text-white shadow-lift">
            <ShieldCheck aria-hidden className="size-12" strokeWidth={2} />
          </span>
        </div>
        <div>
          <p className="text-2xl font-bold text-teal-dark">{t('protectionReady')}</p>
          <p className="mx-auto mt-2 max-w-sm text-lg text-ink-soft">{t('protectionReadyBody')}</p>
        </div>
      </section>

      <Button size="lg" icon={Play} onClick={onStart} className="w-full">{t('startProtection')}</Button>
      <VoiceCommand allowed={['start']} onCommand={onStart} hint={t('voiceHintHome')} onChangeLanguage={onSettings} />
      <p className="flex items-start justify-center gap-2 text-center text-sm text-ink-soft">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{t('privacyShort')} {t('homeDemoNote')}</span>
      </p>
    </Screen>
  )
}
