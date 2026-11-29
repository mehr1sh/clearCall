import { useState } from 'react'
import { Mic, Lock, UserRound } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { Button, Card, Logo } from '../components/ui'
import { useBackHandler } from '../lib/backButton'
import { ContactFields, LanguagePicker, SpeedPicker, TextSizePicker } from '../components/PrefControls'

const TOTAL = 4

export function Setup({ onDone }: { onDone: () => void }) {
  const { t, prefs, update } = usePrefs()
  const [step, setStep] = useState(1)
  const [contact, setContact] = useState(prefs.contact ?? { name: '', phone: '' })

  // Android back steps backwards through setup instead of leaving the app.
  useBackHandler(() => { if (step > 1) { setStep(step - 1); return true } return false })

  const next = () => {
    if (step === 3) update({ contact: contact.name.trim() && contact.phone.trim() ? contact : null })
    if (step < TOTAL) setStep(step + 1)
    else { update({ onboarded: true }); onDone() }
  }

  return (
    <div className="mx-auto flex min-h-[var(--app-h)] w-full max-w-xl flex-col">
      <header className="flex items-center justify-between px-4 pt-5 sm:px-6">
        <Logo />
        <span className="text-sm font-medium text-ink-soft">{t('stepOf', { n: step, total: TOTAL })}</span>
      </header>
      <div className="mx-4 mt-4 flex gap-1.5 sm:mx-6" aria-hidden>
        {Array.from({ length: TOTAL }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < step ? 'bg-teal' : 'bg-line'}`} />
        ))}
      </div>

      <main key={step} className="cc-enter flex flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {step === 1 && (
          <>
            <div>
              <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t('welcomeTitle')}</h1>
              <p className="mt-3 text-lg text-ink-soft">{t('welcomeBody')}</p>
            </div>
            <LanguagePicker />
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="text-3xl font-bold">{t('textSize')}</h1>
            <TextSizePicker />
            <SpeedPicker />
          </>
        )}
        {step === 3 && (
          <>
            <div className="flex items-start gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal"><UserRound aria-hidden className="size-7" /></span>
              <div>
                <h1 className="text-3xl font-bold">{t('trustedContact')}</h1>
                <p className="mt-2 text-ink-soft">{t('trustedOptional')}</p>
              </div>
            </div>
            <ContactFields {...contact} onChange={setContact} />
          </>
        )}
        {step === 4 && (
          <>
            <h1 className="text-3xl font-bold">{t('micTitle')}</h1>
            <Card className="flex gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal"><Mic aria-hidden className="size-7" /></span>
              <p className="text-lg">{t('micBody')}</p>
            </Card>
            <Card className="flex gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal"><Lock aria-hidden className="size-7" /></span>
              <p className="text-lg">{t('privacyBody')}</p>
            </Card>
          </>
        )}
      </main>

      <div className="sticky bottom-0 flex gap-3 border-t border-line bg-canvas/95 px-4 py-4 backdrop-blur sm:px-6">
        {step > 1 && <Button variant="secondary" onClick={() => setStep(step - 1)}>{t('back')}</Button>}
        <Button className="flex-1" onClick={next}>{t('continue')}</Button>
      </div>
    </div>
  )
}
