import type { Lang, Locale } from './types'
import { en } from './locales/en'
import { hi } from './locales/hi'
import { ta } from './locales/ta'
import { te } from './locales/te'
import { bn } from './locales/bn'
import { mr } from './locales/mr'
import { kn } from './locales/kn'
import { ml } from './locales/ml'

export * from './types'

export const LANGUAGES: { code: Lang; native: string; english: string; bcp47: string }[] = [
  { code: 'en', native: 'English', english: 'English', bcp47: 'en-IN' },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi', bcp47: 'hi-IN' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil', bcp47: 'ta-IN' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu', bcp47: 'te-IN' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali', bcp47: 'bn-IN' },
  { code: 'mr', native: 'मराठी', english: 'Marathi', bcp47: 'mr-IN' },
  { code: 'kn', native: 'ಕನ್ನಡ', english: 'Kannada', bcp47: 'kn-IN' },
  { code: 'ml', native: 'മലയാളം', english: 'Malayalam', bcp47: 'ml-IN' },
]

const EN: Locale = en
export const LOCALES: Record<Lang, Locale> = { en: EN, hi, ta, te, bn, mr, kn, ml }

export const bcp47Of = (lang: Lang) => LANGUAGES.find((l) => l.code === lang)!.bcp47
