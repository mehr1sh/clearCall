import type { Command, Locale } from '../i18n/types'
import { findPhrase, normalise } from './match'

export type CommandResult = { kind: 'command'; command: Command } | { kind: 'unclear'; heard: string }

/** Below this recogniser confidence we ask the user to repeat instead of acting. */
export const MIN_CONFIDENCE = 0.35

/**
 * Map recogniser alternatives to exactly one allowed command.
 * Never guesses: no match, several different matches, or low confidence all return "unclear".
 */
export function parseCommand(
  alternatives: string[],
  allowed: Command[],
  locale: Locale,
  english: Locale,
  confidences: number[] = [],
): CommandResult {
  const heard = alternatives[0] ?? ''
  const top = confidences[0]
  if (!heard.trim() || (typeof top === 'number' && top >= 0 && top < MIN_CONFIDENCE)) return { kind: 'unclear', heard }

  // Use the best alternative that produces a match, in recogniser order.
  for (const alt of alternatives) {
    const n = normalise(alt)
    const found = new Set<Command>()
    for (const c of allowed) {
      // "What should I do?" contains words from other commands, so check longer intents first.
      if (findPhrase(n, locale.commands[c]) || findPhrase(n, english.commands[c])) found.add(c)
    }
    if (found.has('what')) { found.clear(); found.add('what') }
    if (found.size === 1) return { kind: 'command', command: [...found][0] }
    if (found.size > 1) return { kind: 'unclear', heard }
  }
  return { kind: 'unclear', heard }
}
