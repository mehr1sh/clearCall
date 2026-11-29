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

/**
 * Find the first phrase that occurs in the text. Latin-script phrases must match on
 * word boundaries (so "pin" does not match "spinning"); Indic phrases match as substrings
 * because suffixes attach directly to words in those scripts.
 */
export function findPhrase(normalisedText: string, phrases: string[]): string | null {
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
