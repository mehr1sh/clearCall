import { Settings, ShieldCheck, Lock, Play, Upload } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { Button, IconButton, Screen } from '../components/ui'
import { VoiceCommand } from '../components/VoiceCommand'

/**
 * Home: identity, a short greeting, one protection status, one primary action.
 * Secondary: import a recording (samples and practice calls are inside Start Protection).
 */
export function Home({ onStart, onImport, onSettings }: { onStart: () => void; onImport?: () => void; onSettings: () => void }) {
  const { t } = usePrefs()
  const h = new Date().getHours()
  const greeting = h < 12 ? t('greetingMorning') : h < 17 ? t('greetingAfternoon') : t('greetingEvening')

  return (
    <Screen right={<IconButton icon={Settings} label={t('settings')} onClick={onSettings} />}>
      <h1 className="mt-4 text-3xl font-bold sm:text-4xl">{greeting}</h1>

      <section aria-live="polite" className="flex flex-1 flex-col items-center justify-center gap-5 py-4 text-center">
        <div className="relative grid size-32 place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-full bg-teal-soft" />
          <span className="relative grid size-20 place-items-center rounded-full bg-teal text-white shadow-lift">
            <ShieldCheck aria-hidden className="size-10" strokeWidth={2} />
          </span>
        </div>
        <div>
          <p className="text-2xl font-bold text-teal-dark">{t('protectionReady')}</p>
          <p className="mx-auto mt-2 max-w-sm text-lg text-ink-soft">{t('protectionReadyBody')}</p>
        </div>
      </section>

      <Button size="lg" icon={Play} onClick={onStart} className="w-full">{t('startProtection')}</Button>
      {onImport && <Button variant="ghost" icon={Upload} onClick={onImport} className="w-full">{t('homeImport')}</Button>}
      <VoiceCommand allowed={['start']} onCommand={onStart} hint={t('voiceHintHome')} onChangeLanguage={onSettings} />
      <p className="flex items-start justify-center gap-2 text-center text-sm text-ink-soft">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{t('privacyShort')} {t('homeDemoNote')}</span>
      </p>
    </Screen>
  )
}
