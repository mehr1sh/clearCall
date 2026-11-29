import type { ScenarioId, UiKey } from '../i18n'

/** Scenario metadata. The scripts themselves live in each locale (src/i18n/locales). */
export interface ScenarioMeta {
  id: ScenarioId
  title: UiKey
  desc: UiKey
  callerNumber: string
}

export const SCENARIOS: ScenarioMeta[] = [
  { id: 'police', title: 'scPolice', desc: 'scPoliceDesc', callerNumber: '+91 98XXX 41207' },
  { id: 'upi', title: 'scUpi', desc: 'scUpiDesc', callerNumber: '+91 70XXX 88315' },
  { id: 'kyc', title: 'scKyc', desc: 'scKycDesc', callerNumber: '+91 89XXX 20946' },
]
