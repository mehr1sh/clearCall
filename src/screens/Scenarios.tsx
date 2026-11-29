import { BadgeAlert, IndianRupee, Landmark, ChevronRight, type LucideIcon } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { SCENARIOS } from '../data/scenarios'
import type { ScenarioId } from '../i18n'
import { VoiceCommand } from '../components/VoiceCommand'
import { Screen } from '../components/ui'

const ICONS: Record<ScenarioId, LucideIcon> = { police: BadgeAlert, upi: IndianRupee, kyc: Landmark }

export function Scenarios({ onPick, onBack, onChangeLanguage }: { onPick: (id: ScenarioId) => void; onBack: () => void; onChangeLanguage: () => void }) {
  const { t } = usePrefs()
  return (
    <Screen onBack={onBack} backLabel={t('back')} title={t('chooseScenario')}>
      <p className="text-lg text-ink-soft">{t('chooseScenarioBody')}</p>
      <ul className="flex flex-col gap-3">
        {SCENARIOS.map((s) => {
          const Icon = ICONS[s.id]
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s.id)}
                className="group flex w-full items-center gap-4 rounded-3xl border border-line bg-surface p-5 text-left shadow-card transition hover:border-teal/40 hover:shadow-lift"
              >
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal">
                  <Icon aria-hidden className="size-8" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold leading-snug">{t(s.title)}</span>
                  <span className="mt-1 block text-ink-soft">{t(s.desc)}</span>
                </span>
                <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-soft transition group-hover:translate-x-0.5 group-hover:text-teal" />
              </button>
            </li>
          )
        })}
      </ul>
      <VoiceCommand
        allowed={['police', 'upi', 'kyc']}
        onCommand={(c) => onPick(c as ScenarioId)}
        hint={t('voiceHintScenarios')}
        onChangeLanguage={onChangeLanguage}
      />
      <p className="text-sm text-ink-soft">{t('demoNote')}</p>
    </Screen>
  )
}
