import { useEffect, useState } from 'react'
import { BadgeAlert, IndianRupee, Landmark, ChevronRight, FileAudio, Upload, ShieldAlert, ShieldCheck, Info, type LucideIcon } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { SCENARIOS } from '../data/scenarios'
import type { ScenarioId } from '../i18n'
import type { SampleInfo } from '../analysis/types'
import { api } from '../lib/api'
import { formatDuration } from '../lib/format'
import { VoiceCommand } from '../components/VoiceCommand'
import { Screen } from '../components/ui'

const ICONS: Record<ScenarioId, LucideIcon> = { police: BadgeAlert, upi: IndianRupee, kyc: Landmark }

type Load = { state: 'loading' } | { state: 'ok'; samples: SampleInfo[] } | { state: 'offline' }

export function Scenarios({ onPick, onBack, onChangeLanguage, onSample, onImport }: {
  onPick: (id: ScenarioId) => void
  onBack: () => void
  onChangeLanguage: () => void
  onSample?: (s: SampleInfo) => void
  onImport?: () => void
}) {
  const { t } = usePrefs()
  const [load, setLoad] = useState<Load>({ state: 'loading' })

  useEffect(() => {
    if (!onSample) return
    let live = true
    api.samples().then((samples) => live && setLoad({ state: 'ok', samples }), () => live && setLoad({ state: 'offline' }))
    return () => { live = false }
  }, [onSample])

  return (
    <Screen onBack={onBack} backLabel={t('back')} title={onSample ? t('checkRecording') : t('chooseScenario')}>
      {onSample && onImport && (
        <>
          <p className="text-lg text-ink-soft">{t('checkRecordingBody')}</p>
          <section aria-labelledby="samples-h" className="flex flex-col gap-3">
            <h2 id="samples-h" className="text-lg font-bold">{t('sampleCalls')}</h2>
            {load.state === 'offline' && (
              <p className="flex items-start gap-2 rounded-2xl border border-amber-line bg-amber-soft p-3 text-amber-ink"><Info aria-hidden className="mt-1 size-4 shrink-0" />{t('backendOffline')}</p>
            )}
            {load.state === 'ok' && load.samples.length === 0 && <p className="text-ink-soft">{t('noSamples')}</p>}
            {load.state === 'ok' && (
              <ul className="flex flex-col gap-3">
                {load.samples.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onSample(s)}
                      className="group flex w-full items-center gap-4 rounded-3xl border border-line bg-surface p-4 text-left shadow-card transition hover:border-teal/40 hover:shadow-lift"
                    >
                      <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${s.label === 'fraud' ? 'bg-danger-soft text-danger-ink' : 'bg-teal-soft text-teal'}`}>
                        {s.label === 'fraud' ? <ShieldAlert aria-hidden className="size-7" /> : <ShieldCheck aria-hidden className="size-7" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-bold leading-snug [overflow-wrap:break-word]">{s.title}</span>
                        <span className="mt-1 block text-ink-soft [overflow-wrap:anywhere]">
                          {s.label === 'fraud' ? t('sampleFraud') : t('sampleLegit')} · {formatDuration(s.durationSeconds)}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-soft transition group-hover:translate-x-0.5 group-hover:text-teal" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={onImport}
              className="group flex w-full items-center gap-4 rounded-3xl border-2 border-dashed border-teal/40 bg-teal-soft/40 p-4 text-left transition hover:border-teal"
            >
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal text-white"><Upload aria-hidden className="size-7" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold leading-snug">{t('importAudio')}</span>
                <span className="mt-1 block text-ink-soft">{t('importAudioBody')}</span>
              </span>
              <FileAudio aria-hidden className="size-6 shrink-0 text-teal" />
            </button>
            <p className="text-sm text-ink-soft">{t('recordingNote')}</p>
          </section>
          <h2 className="mt-2 text-lg font-bold">{t('practiceCalls')}</h2>
        </>
      )}
      {!onSample && <p className="text-lg text-ink-soft">{t('chooseScenarioBody')}</p>}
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
