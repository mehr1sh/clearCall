import type { AnalysisWarning } from './types'
import type { RiskLevel } from '../engine/detect'

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const RANK: Record<RiskLevel, number> = { none: 0, caution: 1, high: 2 }

/** Warnings whose evidence has been heard by playback time `t`. */
export function warningsHeard<W extends Pick<AnalysisWarning, 'timestampSeconds'>>(warnings: W[], t: number): W[] {
  return warnings.filter((w) => w.timestampSeconds <= t + 0.05)
}

/** Highest risk level reached by playback time `t`. */
export function levelAt(warnings: Pick<AnalysisWarning, 'timestampSeconds' | 'riskLevel'>[], t: number): RiskLevel {
  return warningsHeard(warnings, t).reduce<RiskLevel>((l, w) => (RANK[w.riskLevel] > RANK[l] ? w.riskLevel : l), 'none')
}
