import type { en } from './locales/en'

export type Lang = 'en' | 'hi' | 'ta' | 'te' | 'bn' | 'mr' | 'kn' | 'ml'
export type ScenarioId = 'police' | 'upi' | 'kyc'

/** Scam behaviour categories used by the detection engine. */
export type Category = 'impersonation' | 'threat' | 'urgency' | 'isolation' | 'credential' | 'payment' | 'remoteAccess' | 'link'

/** Voice commands understood by ClearCall. */
export type Command = 'repeat' | 'explain' | 'what' | 'stop' | 'start' | 'police' | 'upi' | 'kyc'

export type UiKey = keyof typeof en.ui

export interface ScriptLine {
  speaker: 'caller' | 'you'
  text: string
}

export interface Locale {
  ui: Record<UiKey, string>
  /** Plain-language label, reason and single safe action per category. */
  categories: Record<Category, { label: string; reason: string; action: string }>
  /** Lowercase phrases (native script plus common transliterations / Hinglish). */
  commands: Record<Command, string[]>
  /** Lowercase detection phrases. English phrases are always checked too, for code-switching. */
  keywords: Record<Category, string[]>
  scenarios: Record<ScenarioId, { lines: ScriptLine[]; detail: string }>
}
