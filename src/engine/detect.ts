import type { Category, Lang, Locale, ScriptLine } from '../i18n/types'
import { findPhrase, normalise } from './match'

export type RiskLevel = 'none' | 'caution' | 'high'

export const POINTS: Record<Category, number> = {
  impersonation: 2,
  threat: 2,
  urgency: 2,
  isolation: 2,
  credential: 5,
  payment: 5,
  remoteAccess: 5,
  /** Recorded-call analysis only: pushing an unverified link or website. */
  link: 2,
}

export const CRITICAL: Category[] = ['credential', 'payment', 'remoteAccess']

/** Display priority: the first matched category here drives the main explanation and action. */
const PRIORITY: Category[] = ['credential', 'remoteAccess', 'payment', 'link', 'impersonation', 'threat', 'isolation', 'urgency']
const ALL = Object.keys(POINTS) as Category[]

export interface Evidence {
  category: Category
  lineIndex: number
  /** Exact transcript sentence. */
  text: string
  /** Phrase that matched. */
  phrase: string
}

export interface Assessment {
  level: RiskLevel
  score: number
  categories: Category[]
  evidence: Evidence[]
  /** Category whose explanation and action should be shown first. */
  primary: Category | null
}

export const EMPTY_ASSESSMENT: Assessment = { level: 'none', score: 0, categories: [], evidence: [], primary: null }

/** Categories matched by one caller sentence, checking the locale and English phrases (code-switching). */
export function matchLine(text: string, locale: Locale, english: Locale): { category: Category; phrase: string }[] {
  const n = normalise(text)
  const out: { category: Category; phrase: string }[] = []
  for (const c of ALL) {
    const phrase = findPhrase(n, locale.keywords[c]) ?? (locale === english ? null : findPhrase(n, english.keywords[c]))
    if (phrase) out.push({ category: c, phrase })
  }
  return out
}

/** Score a set of matched categories. Each category counts once per conversation. */
export function levelFor(categories: Category[]): { level: RiskLevel; score: number } {
  const set = new Set(categories)
  const score = [...set].reduce((s, c) => s + POINTS[c], 0)
  const critical = CRITICAL.some((c) => set.has(c))
  const pressure = set.has('threat') || set.has('urgency')
  if (critical || (set.has('impersonation') && pressure)) return { level: 'high', score }
  if (score > 0) return { level: 'caution', score }
  return { level: 'none', score }
}

/**
 * Assess the conversation heard so far. Only caller lines are analysed.
 * Deterministic: the same transcript always produces the same assessment.
 */
export function assess(lines: ScriptLine[], locale: Locale, english: Locale): Assessment {
  const evidence: Evidence[] = []
  lines.forEach((line, lineIndex) => {
    if (line.speaker !== 'caller') return
    for (const m of matchLine(line.text, locale, english)) {
      evidence.push({ category: m.category, lineIndex, text: line.text, phrase: m.phrase })
    }
  })
  const categories = ALL.filter((c) => evidence.some((e) => e.category === c))
  const { level, score } = levelFor(categories)
  const primary = PRIORITY.find((c) => categories.includes(c)) ?? null
  return { level, score, categories, evidence, primary }
}

/** Risk contributed by a single line, for highlighting it in the transcript. */
export function lineRisk(line: ScriptLine, locale: Locale, english: Locale): RiskLevel {
  if (line.speaker !== 'caller') return 'none'
  const cats = matchLine(line.text, locale, english).map((m) => m.category)
  if (cats.length === 0) return 'none'
  return CRITICAL.some((c) => cats.includes(c)) ? 'high' : 'caution'
}

export type { Lang }
