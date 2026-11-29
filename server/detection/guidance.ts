/**
 * Guidance is selected, never generated: warnings carry stable translation keys
 * (`categories.<category>.reason|action`, `ui.uncertainNote`) that resolve against the eight
 * ClearCall locale files. The React app resolves them in the user's chosen language.
 */
import { LOCALES } from '../../src/i18n'
import type { Lang } from '../../src/i18n/types'
import type { AnalysisWarning } from '../../src/analysis/types'
import { guidanceFor } from '../../src/engine/guidance'

export function verifyGuidanceKeys(warnings: AnalysisWarning[]): void {
  for (const w of warnings) {
    for (const lang of Object.keys(LOCALES) as Lang[]) {
      const g = guidanceFor(w, LOCALES[lang])
      if (g.reason === w.explanationKey || g.action === w.actionKey) throw new Error(`Missing guidance text for ${w.id} in ${lang}`)
    }
  }
}

export { guidanceFor }
