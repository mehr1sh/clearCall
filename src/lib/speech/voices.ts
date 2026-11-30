/**
 * Browser voice discovery and per-language voice selection (Web Speech API).
 *
 * Rules:
 *  - Never trust the first getVoices(): Chrome returns [] until 'voiceschanged' fires.
 *  - Exact locale (hi-IN) first, then the same base language (hi, hi-XX), labelled 'fallback'.
 *  - A voice for a different language is never chosen: Tamil text is never read by a Hindi voice.
 */

export type VoiceState = 'loading' | 'available' | 'fallback' | 'unavailable' | 'unsupported'

export interface VoiceInfo { name: string; lang: string; localService: boolean }

export interface VoiceStatus {
  state: VoiceState
  /** The requested BCP-47 tag, e.g. "ta-IN". */
  language: string
  /** Chosen voice, present for 'available' and 'fallback'. */
  voice?: VoiceInfo
  /** Number of voices the engine reported (0 can mean "none installed"). */
  voiceCount?: number
}

export type VoiceMatch = { voice: SpeechSynthesisVoice; match: 'exact' | 'base' } | { voice: undefined; match: 'none' }

const norm = (tag: string) => tag.replace(/_/g, '-').toLowerCase()
const base = (tag: string) => norm(tag).split('-')[0]

/** Pick a voice for `tag`: exact locale, then base language. Local (offline) voices preferred within each tier. */
export function selectVoice(all: readonly SpeechSynthesisVoice[], tag: string): VoiceMatch {
  const want = norm(tag)
  const pick = (vs: SpeechSynthesisVoice[]) => vs.find((v) => v.localService) ?? vs[0]
  const exact = pick(all.filter((v) => norm(v.lang) === want))
  if (exact) return { voice: exact, match: 'exact' }
  const b = base(tag)
  const sameBase = pick(all.filter((v) => base(v.lang) === b))
  if (sameBase) return { voice: sameBase, match: 'base' }
  return { voice: undefined, match: 'none' }
}

export const getSynth = (): SpeechSynthesis | undefined =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis ? window.speechSynthesis : undefined

/**
 * Resolve the installed voices. Waits for 'voiceschanged' (or `timeoutMs`) when the list is empty.
 * Resolves `null` when the engine never reported anything within the timeout, so callers can
 * tell "still unknown" apart from a confirmed empty list.
 */
export function loadVoices(synth: SpeechSynthesis | undefined = getSynth(), timeoutMs = 2500): Promise<SpeechSynthesisVoice[] | null> {
  if (!synth) return Promise.resolve([])
  const now = safeVoices(synth)
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    let settled = false
    const finish = (v: SpeechSynthesisVoice[] | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      synth.removeEventListener?.('voiceschanged', onChange)
      resolve(v)
    }
    const onChange = () => { const v = safeVoices(synth); if (v.length) finish(v) }
    const timer = setTimeout(() => { const v = safeVoices(synth); finish(v.length ? v : null) }, timeoutMs)
    synth.addEventListener?.('voiceschanged', onChange)
  })
}

function safeVoices(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  try { return synth.getVoices() ?? [] } catch { return [] }
}

const info = (v: SpeechSynthesisVoice): VoiceInfo => ({ name: v.name, lang: v.lang, localService: v.localService })

/** Voice status for one language in this browser. */
export async function checkVoice(tag: string, opts: { synth?: SpeechSynthesis; timeoutMs?: number } = {}): Promise<VoiceStatus> {
  const synth = 'synth' in opts ? opts.synth : getSynth()
  if (!synth) return { state: 'unsupported', language: tag }
  const all = await loadVoices(synth, opts.timeoutMs)
  if (all === null) return { state: 'unavailable', language: tag, voiceCount: 0 }
  const m = selectVoice(all, tag)
  if (m.match === 'none') return { state: 'unavailable', language: tag, voiceCount: all.length }
  return { state: m.match === 'exact' ? 'available' : 'fallback', language: tag, voice: info(m.voice), voiceCount: all.length }
}
