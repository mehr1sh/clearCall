import { useState, type ReactNode } from 'react'
import { Mic, Lock, Trash2, UserRound, Languages, Type, Gauge, CheckCircle2, Volume2, Info, Activity, ChevronRight, type LucideIcon } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { Button, Card, Screen } from '../components/ui'
import { ContactFields, LanguagePicker, SpeedPicker, TextSizePicker } from '../components/PrefControls'
import { stopCommandRecognition, stopSpeaking } from '../lib/speech'
import { resetMicExplanation } from '../components/VoiceCommand'
import { SpeechPreview } from '../components/SpeechPreview'
import type { SpeechPreviewLabels } from '../lib/speech/preview'

function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <Card as="section" className="space-y-4">
      <h2 className="flex items-center gap-3 text-xl font-bold">
        <span className="grid size-10 place-items-center rounded-xl bg-teal-soft text-teal"><Icon aria-hidden className="size-5" /></span>
        {title}
      </h2>
      {children}
    </Card>
  )
}

export function Settings({ onBack, onResetAll, onClearTemp, onSystemStatus }: { onBack: () => void; onResetAll: () => void; onClearTemp: () => void; onSystemStatus?: () => void }) {
  const { t, prefs, update, reset, bcp47 } = usePrefs()
  const speechLabels: SpeechPreviewLabels = {
    loading: t('speechLoading'), available: t('speechAvailable'), fallback: t('speechFallback'), unavailable: t('speechUnavailable'),
    unsupported: t('speechUnsupported'), test: t('speechTest'), testing: t('speechTesting'), testOk: t('speechTestOk'),
    testFailed: t('speechTestFailed'), testBlocked: t('speechTestBlocked'),
  }
  const [editing, setEditing] = useState(false)
  const [contact, setContact] = useState(prefs.contact ?? { name: '', phone: '' })
  const [notice, setNotice] = useState('')

  return (
    <Screen onBack={onBack} backLabel={t('back')} title={t('settings')}>
      <Section icon={Languages} title={t('language')}><LanguagePicker /></Section>
      <Section icon={Type} title={t('textSize')}><TextSizePicker /></Section>
      <Section icon={Gauge} title={t('speechSpeed')}><SpeedPicker /></Section>
      <Section icon={Volume2} title={t('speechPreviewTitle')}>
        <SpeechPreview key={bcp47} lang={prefs.lang} bcp47={bcp47} speed={prefs.speed} labels={speechLabels} />
      </Section>

      <Section icon={UserRound} title={t('trustedContact')}>
        {editing ? (
          <>
            <ContactFields {...contact} onChange={setContact} />
            <Button className="w-full" onClick={() => {
              update({ contact: contact.name.trim() && contact.phone.trim() ? contact : null })
              setEditing(false)
            }}>{t('save')}</Button>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-lg">{prefs.contact ? <><strong>{prefs.contact.name}</strong><br /><span className="text-ink-soft">{prefs.contact.phone}</span></> : <span className="text-ink-soft">{t('none')}</span>}</p>
            <Button variant="secondary" onClick={() => setEditing(true)}>{t('edit')}</Button>
          </div>
        )}
      </Section>

      <Section icon={Mic} title={t('micPermTitle')}><p>{t('micPermBody')}</p></Section>
      <Section icon={Lock} title={t('privacyTitle')}>
        <p>{t('privacyBody')}</p>
        <div className="flex flex-col gap-3">
          <Button variant="secondary" icon={Trash2} onClick={() => {
            if (!confirm(t('clearTempConfirm'))) return
            stopSpeaking(); stopCommandRecognition(); resetMicExplanation(); onClearTemp(); setNotice(t('cleared'))
          }}>{t('clearTemp')}</Button>
          <Button variant="danger" icon={Trash2} onClick={async () => {
            if (!confirm(t('clearAllConfirm'))) return
            stopSpeaking(); stopCommandRecognition(); resetMicExplanation(); onClearTemp()
            await reset()
            onResetAll()
          }}>{t('clearAll')}</Button>
        </div>
        <p role="status" className="flex items-center gap-2 font-medium text-teal-dark">
          {notice && <><CheckCircle2 aria-hidden className="size-5" />{notice}</>}
        </p>
      </Section>

      {onSystemStatus && (
        <Section icon={Info} title={t('aboutTitle')}>
          <button type="button" onClick={onSystemStatus}
            className="group flex min-h-12 w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left text-lg font-semibold hover:border-teal/40">
            <Activity aria-hidden className="size-5 shrink-0 text-ink-soft" />
            <span className="min-w-0 flex-1">{t('systemStatus')}</span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" />
          </button>
        </Section>
      )}
    </Screen>
  )
}
