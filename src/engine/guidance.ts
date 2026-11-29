/**
 * Deterministic guidance: every sentence comes from the locale files, selected by the warning's
 * translation keys. No generated or dynamic advice.
 */
import type { Category, Locale, UiKey } from '../i18n/types'
import type { AnalysisWarning } from '../analysis/types'
import type { RiskLevel } from './detect'

export interface Guidance {
  level: RiskLevel
  label: string
  reason: string
  action: string
  /** Shown when evidence is incomplete or contradictory. */
  uncertainty: string | null
  /** Text to speak aloud. */
  spoken: string
}

export function resolveKey(locale: Locale, key: string): string {
  const [ns, a, b] = key.split('.')
  if (ns === 'categories') return locale.categories[a as Category]?.[b as 'reason' | 'action' | 'label'] ?? key
  if (ns === 'ui') return locale.ui[a as UiKey] ?? key
  return key
}

export function guidanceFor(w: Pick<AnalysisWarning, 'riskLevel' | 'primary' | 'explanationKey' | 'actionKey' | 'uncertain'>, locale: Locale): Guidance {
  const label = locale.categories[w.primary].label
  const reason = resolveKey(locale, w.explanationKey)
  const action = resolveKey(locale, w.actionKey)
  const uncertainty = w.uncertain ? locale.ui.uncertainNote : null
  const heading = w.riskLevel === 'high' ? locale.ui.statusDanger : locale.ui.statusCaution
  const spoken = [heading + '.', reason, uncertainty, action].filter(Boolean).join(' ')
  return { level: w.riskLevel, label, reason, action, uncertainty, spoken }
}
