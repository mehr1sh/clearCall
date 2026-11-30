/** Normalise text for phrase matching across scripts. */
export function normalise(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"“”()।॥\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const LATIN = /^[a-z0-9' ]+$/

/** Devanagari letter names that ASR emits when an acronym is spelled out ("ओ टी पी", "यू पी आई"). */
const LETTER_NAMES = new Set(['ए', 'बी', 'सी', 'डी', 'ई', 'एफ', 'जी', 'एच', 'आई', 'जे', 'के', 'एल', 'एम', 'एन', 'ओ', 'पी', 'क्यू', 'आर', 'एस', 'टी', 'यू', 'वी', 'डब्ल्यू', 'एक्स', 'वाई', 'ज़ेड', 'जेड'])

/** Join runs of two or more spelled letters into one token: "ओ टी पी डालना" → "ओटीपी डालना". */
export function collapseSpelled(normalisedText: string): string {
  const out: string[] = []
  let run: string[] = []
  const flush = () => {
    if (run.length >= 2) out.push(run.join(''))
    else out.push(...run)
    run = []
  }
  for (const t of normalisedText.split(' ')) {
    if (LETTER_NAMES.has(t)) run.push(t)
    else {
      flush()
      out.push(t)
    }
  }
  flush()
  return out.join(' ')
}

/**
 * Find the first phrase that occurs in the text. Latin-script phrases must match on
 * word boundaries (so "pin" does not match "spinning"); Indic phrases match as substrings
 * because suffixes attach directly to words in those scripts.
 */
export function findPhrase(normalisedText: string, phrases: string[]): string | null {
  const direct = findIn(normalisedText, phrases)
  if (direct) return direct
  const collapsed = collapseSpelled(normalisedText)
  return collapsed === normalisedText ? null : findIn(collapsed, phrases)
}

function findIn(normalisedText: string, phrases: string[]): string | null {
  for (const raw of phrases) {
    const p = normalise(raw)
    if (!p) continue
    if (LATIN.test(p)) {
      const re = new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`)
      if (re.test(normalisedText)) return raw
    } else if (normalisedText.includes(p)) {
      return raw
    }
  }
  return null
}
