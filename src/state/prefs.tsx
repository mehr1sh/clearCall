import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LANGUAGES, LOCALES, bcp47Of, type Lang, type Locale, type UiKey } from '../i18n'
import type { Speed } from '../lib/speech'
import { clearPrefs, readPrefs, writePrefs } from './storage'

export type TextSize = 'normal' | 'large' | 'xl'
export type { Speed }

/** The complete set of persisted data. Nothing else is stored. */
export interface Prefs {
  onboarded: boolean
  lang: Lang
  textSize: TextSize
  speed: Speed
  contact: { name: string; phone: string } | null
}

export const DEFAULT_PREFS: Prefs = { onboarded: false, lang: 'en', textSize: 'normal', speed: 'normal', contact: null }

/** Accept only known fields and values, so corrupted storage can never break the app. */
export function sanitisePrefs(raw: unknown): Prefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_PREFS
  const r = raw as Record<string, unknown>
  const pick = <T,>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d)
  const c = r.contact as Record<string, unknown> | null | undefined
  return {
    onboarded: r.onboarded === true,
    lang: pick(r.lang, LANGUAGES.map((l) => l.code), DEFAULT_PREFS.lang),
    textSize: pick(r.textSize, ['normal', 'large', 'xl'] as const, DEFAULT_PREFS.textSize),
    speed: pick(r.speed, ['slow', 'normal', 'fast'] as const, DEFAULT_PREFS.speed),
    contact: c && typeof c.name === 'string' && typeof c.phone === 'string' && c.name.trim() && c.phone.trim()
      ? { name: c.name.slice(0, 60), phone: c.phone.slice(0, 20) }
      : null,
  }
}

interface Ctx {
  prefs: Prefs
  locale: Locale
  update: (p: Partial<Prefs>) => void
  reset: () => Promise<void>
  t: (key: UiKey, vars?: Record<string, string | number>) => string
  bcp47: string
}

const PrefsContext = createContext<Ctx | null>(null)

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null)

  useEffect(() => { readPrefs().then((raw) => setPrefs(sanitisePrefs(raw))) }, [])

  useEffect(() => {
    if (!prefs) return
    writePrefs(prefs)
    document.documentElement.dataset.size = prefs.textSize
    document.documentElement.lang = prefs.lang
  }, [prefs])

  const update = useCallback((p: Partial<Prefs>) => setPrefs((prev) => sanitisePrefs({ ...(prev ?? DEFAULT_PREFS), ...p })), [])
  const reset = useCallback(async () => {
    await clearPrefs()
    setPrefs(DEFAULT_PREFS)
  }, [])

  const value = useMemo<Ctx | null>(() => {
    if (!prefs) return null
    const locale = LOCALES[prefs.lang]
    return {
      prefs, locale, update, reset,
      bcp47: bcp47Of(prefs.lang),
      t: (key, vars) => {
        let s = locale.ui[key] ?? LOCALES.en.ui[key]
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v))
        return s
      },
    }
  }, [prefs, update, reset])

  // Preferences load in a few milliseconds; the native splash covers this on Android.
  if (!value) return null
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs() {
  const ctx = useContext(PrefsContext)
  if (!ctx) throw new Error('usePrefs outside provider')
  return ctx
}
