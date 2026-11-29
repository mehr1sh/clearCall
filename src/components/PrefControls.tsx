import { Check, Volume2 } from 'lucide-react'
import { LANGUAGES } from '../i18n'
import { usePrefs, type Speed, type TextSize } from '../state/prefs'
import { speak } from '../lib/speech'
import { useState } from 'react'
import { Button, Segmented, TextField } from './ui'

export function LanguagePicker() {
  const { prefs, update, t } = usePrefs()
  return (
    <fieldset>
      <legend className="mb-3 text-lg font-semibold">{t('chooseLanguage')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {LANGUAGES.map((l) => {
          const active = prefs.lang === l.code
          return (
            <label
              key={l.code}
              lang={l.code}
              className={`relative flex min-h-[4rem] cursor-pointer flex-col justify-center rounded-2xl border-2 px-4 py-2 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal ${
                active ? 'border-teal bg-teal-soft' : 'border-line bg-surface hover:border-teal/40'
              }`}
            >
              <input type="radio" name="lang" className="sr-only" checked={active} onChange={() => update({ lang: l.code })} />
              <span className="text-lg font-semibold leading-tight">{l.native}</span>
              {l.code !== 'en' && <span className="text-sm text-ink-soft">{l.english}</span>}
              {active && <Check aria-hidden className="absolute right-3 top-3 size-5 text-teal" strokeWidth={3} />}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export function TextSizePicker() {
  const { prefs, update, t } = usePrefs()
  const sizes: { value: TextSize; label: string; px: string }[] = [
    { value: 'normal', label: t('sizeNormal'), px: '18px' },
    { value: 'large', label: t('sizeLarge'), px: '22px' },
    { value: 'xl', label: t('sizeXl'), px: '27px' },
  ]
  return (
    <Segmented
      label={t('textSize')}
      value={prefs.textSize}
      onChange={(textSize) => update({ textSize })}
      options={sizes.map((s) => ({ value: s.value, label: s.label, sample: <span aria-hidden className="font-bold leading-none" style={{ fontSize: s.px }}>Aa</span> }))}
    />
  )
}

export function SpeedPicker() {
  const { prefs, update, t, bcp47, locale } = usePrefs()
  const [noVoice, setNoVoice] = useState(false)
  const speeds: Speed[] = ['slow', 'normal', 'fast']
  const labels = { slow: t('speedSlow'), normal: t('speedNormal'), fast: t('speedFast') }
  return (
    <div className="space-y-3">
      <Segmented label={t('speechSpeed')} value={prefs.speed} onChange={(speed) => update({ speed })} options={speeds.map((s) => ({ value: s, label: labels[s] }))} />
      <Button variant="ghost" icon={Volume2} onClick={async () => setNoVoice(!(await speak(locale.ui.welcomeBody, bcp47, prefs.speed)).spoken)}>
        {t('preview')}
      </Button>
      {noVoice && <p role="status" className="text-ink-soft">{t('voiceUnavailable')}</p>}
    </div>
  )
}

export function ContactFields({ name, phone, onChange }: { name: string; phone: string; onChange: (v: { name: string; phone: string }) => void }) {
  const { t } = usePrefs()
  return (
    <div className="space-y-3">
      <TextField label={t('contactName')} value={name} autoComplete="name" onChange={(e) => onChange({ name: e.target.value, phone })} />
      <TextField label={t('contactPhone')} value={phone} type="tel" inputMode="tel" autoComplete="tel" onChange={(e) => onChange({ name, phone: e.target.value })} />
    </div>
  )
}
