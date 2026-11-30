/**
 * Role assignment, kept separate from diarization: diarization never identifies the caller.
 * Pure functions.
 */
import type { SpeakerInfo, SpeakerRole } from '../../src/analysis/types'
import type { DiarTurn } from './alignment'

/** User choice: speakerId -> role. Unmentioned speakers keep their current role. */
export function applyRoleMapping(
  speakers: readonly SpeakerInfo[],
  mapping: Readonly<Record<string, SpeakerRole>>,
): SpeakerInfo[] {
  return speakers.map((s) => {
    const role = mapping[s.speakerId]
    if (role === undefined) return { ...s }
    if (role === 'unknown') return { ...s, role: 'unknown', roleSource: 'unknown', confidence: null }
    return { ...s, role, roleSource: 'user_selected', confidence: 1 }
  })
}

export interface ReferenceTurn {
  /** Annotation label, e.g. 'A' / 'B'. */
  speaker: string
  start: number
  end: number
}

export interface AnnotationRoleResult {
  /** diarized speakerId -> role */
  roles: Record<string, SpeakerRole>
  /** diarized speakerId -> share of its overlapped time that falls on its matched reference label */
  confidence: Record<string, number>
  /** diarized speakerId -> matched reference label or null */
  labels: Record<string, string | null>
}

function intersect(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
}

/**
 * Map anonymous diarized speakers to reference labels by temporal overlap. A speaker gets
 * 'caller' if its majority label is callerLabel, 'recipient' if another label, and 'unknown'
 * when agreement < minAgreement (default 0.6), when it barely overlaps the reference, or when two
 * diarized speakers claim the same label.
 */
export function roleFromAnnotation(
  referenceTurns: readonly ReferenceTurn[],
  callerLabel: string,
  diarizedTurns: readonly DiarTurn[],
  opts: { minAgreement?: number } = {},
): AnnotationRoleResult {
  const minAgreement = opts.minAgreement ?? 0.6
  const ov = new Map<string, Map<string, number>>()
  for (const d of diarizedTurns) {
    const row = ov.get(d.speakerId) ?? new Map<string, number>()
    ov.set(d.speakerId, row)
    for (const r of referenceTurns) {
      const x = intersect(d.start, d.end, r.start, r.end)
      if (x > 0) row.set(r.speaker, (row.get(r.speaker) ?? 0) + x)
    }
  }
  const labels: Record<string, string | null> = {}
  const confidence: Record<string, number> = {}
  for (const [id, row] of ov) {
    const total = [...row.values()].reduce((a, b) => a + b, 0)
    let best: string | null = null
    let bestV = 0
    for (const [l, v] of row) if (v > bestV) (best = l), (bestV = v)
    const agree = total > 0 ? bestV / total : 0
    confidence[id] = Math.round(agree * 1000) / 1000
    labels[id] = best !== null && agree >= minAgreement ? best : null
  }
  // Two diarized speakers on the same label: ambiguous, so neither gets it.
  const claims = new Map<string, number>()
  for (const l of Object.values(labels)) if (l) claims.set(l, (claims.get(l) ?? 0) + 1)
  const roles: Record<string, SpeakerRole> = {}
  for (const id of Object.keys(labels)) {
    const l = labels[id]
    if (l && (claims.get(l) ?? 0) > 1) labels[id] = null
    const lab = labels[id]
    roles[id] = lab === null ? 'unknown' : lab === callerLabel ? 'caller' : 'recipient'
  }
  return { roles, confidence, labels }
}

/** Apply a roleFromAnnotation result to SpeakerInfo[] (roleSource dataset_annotation only when mapped). */
export function applyAnnotationRoles(speakers: readonly SpeakerInfo[], res: AnnotationRoleResult): SpeakerInfo[] {
  return speakers.map((s) => {
    const role = res.roles[s.speakerId] ?? 'unknown'
    if (role === 'unknown') return { ...s, role, roleSource: 'unknown', confidence: res.confidence[s.speakerId] ?? null }
    return { ...s, role, roleSource: 'dataset_annotation', confidence: res.confidence[s.speakerId] ?? null }
  })
}
