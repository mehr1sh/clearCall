import { describe, expect, it } from 'vitest'
import { LANGUAGES, LOCALES, type Command } from '../i18n'
import { parseCommand } from './commands'

const EN = LOCALES.en
const ALL: Command[] = ['repeat', 'explain', 'what', 'stop', 'start', 'police', 'upi', 'kyc']

describe('command parsing', () => {
  it('understands natural English phrasing', () => {
    expect(parseCommand(['Can you repeat that'], ALL, EN, EN)).toEqual({ kind: 'command', command: 'repeat' })
    expect(parseCommand(['What should I do now?'], ALL, EN, EN)).toEqual({ kind: 'command', command: 'what' })
  })
  it('does not guess when nothing matches', () => {
    expect(parseCommand(['the weather is nice'], ALL, EN, EN).kind).toBe('unclear')
    expect(parseCommand([''], ALL, EN, EN).kind).toBe('unclear')
  })
  it('does not guess when two different commands match', () => {
    expect(parseCommand(['repeat and stop'], ALL, EN, EN).kind).toBe('unclear')
  })
  it('rejects low-confidence results', () => {
    expect(parseCommand(['repeat'], ALL, EN, EN, [0.1]).kind).toBe('unclear')
    expect(parseCommand(['repeat'], ALL, EN, EN, [0.9]).kind).toBe('command')
  })
  it('only accepts commands allowed on the current screen', () => {
    expect(parseCommand(['UPI scam'], ['repeat', 'explain', 'what', 'stop'], EN, EN).kind).toBe('unclear')
  })
  it('falls back to later recogniser alternatives', () => {
    expect(parseCommand(['ripped', 'repeat'], ALL, EN, EN)).toEqual({ kind: 'command', command: 'repeat' })
  })
  it('accepts English commands while another language is selected', () => {
    expect(parseCommand(['stop'], ALL, LOCALES.ta, EN)).toEqual({ kind: 'command', command: 'stop' })
  })
})

describe.each(LANGUAGES.map((l) => l.code))('command dictionary for %s', (lang) => {
  const loc = LOCALES[lang]
  it.each(ALL)('every %s phrase maps back to that command only', (cmd) => {
    expect(loc.commands[cmd].length).toBeGreaterThan(0)
    for (const phrase of loc.commands[cmd]) {
      expect(parseCommand([phrase], ALL, loc, EN), `"${phrase}"`).toEqual({ kind: 'command', command: cmd })
    }
  })
})
