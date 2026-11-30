/**
 * Pure metric functions for ClearCall evaluation (no I/O, no engine imports).
 * Used by scripts/evaluate.ts and unit-tested in evaluation/metrics.test.ts.
 */

export const CATEGORIES = ['impersonation', 'threat', 'urgency', 'isolation', 'credential', 'payment', 'remoteAccess', 'link'] as const
export type Cat = (typeof CATEGORIES)[number]

/* ---------------- intervals and call-level metrics ---------------- */

export interface Interval { lo: number; hi: number }

/** Wilson score interval for k successes out of n (95 % by default). NaN bounds when n = 0. */
export function wilson(k: number, n: number, z = 1.96): Interval {
  if (n === 0) return { lo: NaN, hi: NaN }
  const p = k / n
  const d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) }
}

export interface Rate { k: number; n: number; value: number; ci: Interval }
export const rate = (k: number, n: number): Rate => ({ k, n, value: n ? k / n : NaN, ci: wilson(k, n) })

export interface CallMetrics {
  n: number
  tp: number; fp: number; tn: number; fn: number
  precision: Rate
  recall: Rate
  f1: number
  /** False warnings on legitimate calls: fp / (fp + tn). */
  falsePositiveRate: Rate
  /** Missed scams: fn / (fn + tp). */
  falseNegativeRate: Rate
  falsePositives: string[]
  falseNegatives: string[]
}

export function callMetrics(items: { id: string; fraud: boolean; flagged: boolean }[]): CallMetrics {
  let tp = 0, fp = 0, tn = 0, fn = 0
  const falsePositives: string[] = [], falseNegatives: string[] = []
  for (const it of items) {
    if (it.fraud && it.flagged) tp++
    else if (it.fraud) { fn++; falseNegatives.push(it.id) }
    else if (it.flagged) { fp++; falsePositives.push(it.id) }
    else tn++
  }
  const precision = rate(tp, tp + fp), recall = rate(tp, tp + fn)
  const f1 = precision.value + recall.value ? (2 * precision.value * recall.value) / (precision.value + recall.value) : NaN
  return { n: items.length, tp, fp, tn, fn, precision, recall, f1, falsePositiveRate: rate(fp, fp + tn), falseNegativeRate: rate(fn, fn + tp), falsePositives, falseNegatives }
}

/* ---------------- ASR: WER / CER ---------------- */

/** NFC, lower case, punctuation and symbols removed (Unicode classes, incl. danda), whitespace collapsed. */
export function normalizeText(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\s+/g, ' ').trim()
}

export function editDistance<T>(a: T[], b: T[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

export interface ErrorCount { errors: number; length: number }

export function wer(ref: string, hyp: string): ErrorCount {
  const r = normalizeText(ref).split(' ').filter(Boolean), h = normalizeText(hyp).split(' ').filter(Boolean)
  return { errors: editDistance(r, h), length: r.length }
}

/** Character error rate over Unicode code points, spaces removed. */
export function cer(ref: string, hyp: string): ErrorCount {
  const r = [...normalizeText(ref).replace(/ /g, '')], h = [...normalizeText(hyp).replace(/ /g, '')]
  return { errors: editDistance(r, h), length: r.length }
}

/* ---------------- event level ---------------- */

export interface RefTurn { speaker: string; role?: string; text: string; start: number; end: number; expectedCategories?: string[] }
export interface PredEvent { t: number; category: string }

export interface EventResult {
  refEvents: number
  matchedRef: number
  predEvents: number
  correctPred: number
  /** matrix[expected][predicted]; 'none' row = predicted with no annotated event nearby, 'none' column = missed. */
  confusion: Record<string, Record<string, number>>
}

const near = (t: number, turn: RefTurn, tol: number) => t >= turn.start - tol && t <= turn.end + tol

/**
 * A reference event (turn, category) is matched when a predicted event of that category falls within the
 * turn's time ± tol. A predicted event is correct when some annotated turn within ± tol expects its category.
 */
export function eventMatch(turns: RefTurn[], preds: PredEvent[], tol = 2): EventResult {
  const confusion: Record<string, Record<string, number>> = {}
  const bump = (e: string, p: string) => { (confusion[e] ??= {})[p] = (confusion[e][p] ?? 0) + 1 }
  let refEvents = 0, matchedRef = 0, correctPred = 0
  for (const turn of turns) for (const e of turn.expectedCategories ?? []) {
    refEvents++
    const nearby = preds.filter((p) => near(p.t, turn, tol))
    if (nearby.some((p) => p.category === e)) { matchedRef++; bump(e, e) }
    else if (nearby.length) for (const c of new Set(nearby.map((p) => p.category))) bump(e, c)
    else bump(e, 'none')
  }
  for (const p of preds) {
    const annotated = turns.filter((t) => near(p.t, t, tol) && t.expectedCategories?.length)
    if (annotated.some((t) => t.expectedCategories!.includes(p.category))) correctPred++
    else if (!annotated.length) bump('none', p.category)
  }
  return { refEvents, matchedRef, predEvents: preds.length, correctPred, confusion }
}

export function mergeConfusion(into: Record<string, Record<string, number>>, add: Record<string, Record<string, number>>) {
  for (const [e, row] of Object.entries(add)) for (const [p, n] of Object.entries(row)) (into[e] ??= {})[p] = (into[e][p] ?? 0) + n
  return into
}

/** Predicted events from warnings (tolerates v1 results: newCategories/evidence optional). */
export function warningEvents(warnings: { timestampSeconds: number; categories?: string[]; newCategories?: string[]; evidence?: { category: string; startSeconds?: number; timestampSeconds?: number }[] }[]): PredEvent[] {
  const out: PredEvent[] = []
  for (const w of warnings) {
    const cats = w.newCategories?.length ? w.newCategories : (w.categories ?? [])
    for (const c of cats) {
      const ev = w.evidence?.find((e) => e.category === c)
      out.push({ t: ev?.timestampSeconds ?? w.timestampSeconds, category: c })
    }
  }
  return out
}

/* ---------------- diarization ---------------- */

export interface HypWord { start: number; end: number; speakerId?: string | null }

export interface DiarizationResult {
  words: number
  /** Words inside a reference turn. */
  scored: number
  correct: number
  unknown: number
  accuracy: Rate
  unknownRate: Rate
  mapping: Record<string, string>
}

/**
 * Word-level speaker assignment accuracy. Anonymous hypothesis ids are mapped to reference speakers by the
 * mapping that maximises agreement (greedy on overlap counts; exact for two speakers in practice).
 * Unknown (null) speakers count as wrong for accuracy and are reported separately.
 */
export function speakerAssignment(turns: RefTurn[], words: HypWord[]): DiarizationResult {
  const refOf = (w: HypWord) => {
    const mid = (w.start + w.end) / 2
    return turns.find((t) => mid >= t.start && mid <= t.end)?.speaker ?? null
  }
  const pairs = words.map((w) => ({ ref: refOf(w), hyp: w.speakerId ?? null }))
  const counts = new Map<string, number>()
  for (const p of pairs) if (p.ref && p.hyp) counts.set(`${p.hyp}\u0000${p.ref}`, (counts.get(`${p.hyp}\u0000${p.ref}`) ?? 0) + 1)
  const mapping: Record<string, string> = {}
  const usedRef = new Set<string>()
  for (const [k] of [...counts].sort((a, b) => b[1] - a[1])) {
    const [h, r] = k.split('\u0000')
    if (h in mapping || usedRef.has(r)) continue
    mapping[h] = r; usedRef.add(r)
  }
  const scoredPairs = pairs.filter((p) => p.ref)
  const correct = scoredPairs.filter((p) => p.hyp && mapping[p.hyp] === p.ref).length
  const unknown = pairs.filter((p) => !p.hyp).length
  return { words: words.length, scored: scoredPairs.length, correct, unknown, accuracy: rate(correct, scoredPairs.length), unknownRate: rate(unknown, words.length), mapping }
}

/**
 * Frame-based diarization error rate (10 ms frames, no collar, overlap not modelled in the reference because
 * synthetic turns never overlap). hyp intervals come from AnalysisResult.speakers[].intervals.
 */
export function der(turns: RefTurn[], hyp: { speakerId: string; start: number; end: number }[], step = 0.01): { der: number; miss: number; falseAlarm: number; confusion: number; refFrames: number } {
  const end = Math.max(0, ...turns.map((t) => t.end), ...hyp.map((h) => h.end))
  const frames = Math.ceil(end / step)
  const ref: (string | null)[] = Array(frames).fill(null), hy: (string | null)[] = Array(frames).fill(null)
  for (const t of turns) for (let i = Math.floor(t.start / step); i < Math.min(frames, Math.ceil(t.end / step)); i++) ref[i] = t.speaker
  for (const h of hyp) for (let i = Math.floor(h.start / step); i < Math.min(frames, Math.ceil(h.end / step)); i++) hy[i] ??= h.speakerId
  const m = speakerAssignment(turns, hy.map((s, i) => ({ start: i * step, end: i * step, speakerId: s })).filter((_, i) => ref[i] && hy[i]))
  let miss = 0, fa = 0, conf = 0, refFrames = 0
  for (let i = 0; i < frames; i++) {
    if (ref[i]) refFrames++
    if (ref[i] && !hy[i]) miss++
    else if (!ref[i] && hy[i]) fa++
    else if (ref[i] && hy[i] && m.mapping[hy[i]!] !== ref[i]) conf++
  }
  return { der: refFrames ? (miss + fa + conf) / refFrames : NaN, miss, falseAlarm: fa, confusion: conf, refFrames }
}
