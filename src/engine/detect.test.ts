import { describe, expect, it } from 'vitest'
import { LANGUAGES, LOCALES, type Category, type ScenarioId } from '../i18n'
import { assess, levelFor, lineRisk, matchLine } from './detect'

const EN = LOCALES.en

describe('scoring model', () => {
  it('treats each critical category alone as high risk', () => {
    for (const c of ['credential', 'payment', 'remoteAccess'] as Category[]) {
      expect(levelFor([c])).toEqual({ level: 'high', score: 5 })
    }
  })
  it('flags impersonation with threats or urgency as high risk', () => {
    expect(levelFor(['impersonation', 'threat']).level).toBe('high')
    expect(levelFor(['impersonation', 'urgency']).level).toBe('high')
  })
  it('gives caution for other indicators and counts categories once', () => {
    expect(levelFor(['impersonation'])).toEqual({ level: 'caution', score: 2 })
    expect(levelFor(['urgency', 'isolation'])).toEqual({ level: 'caution', score: 4 })
    expect(levelFor(['threat', 'threat']).score).toBe(2)
  })
  it('never calls a conversation safe, only "none"', () => {
    expect(levelFor([]).level).toBe('none')
  })
})

describe('English detection', () => {
  it('matches Latin phrases on word boundaries only', () => {
    expect(matchLine('I keep spinning around', EN, EN)).toEqual([])
    expect(matchLine('Tell me the PIN', EN, EN).map((m) => m.category)).toEqual(['credential'])
  })
  it('detects Hinglish code-switching in other locales via English phrases', () => {
    const cats = matchLine('Aapka OTP batao, account blocked ho jayega', LOCALES.hi, EN).map((m) => m.category)
    expect(cats).toEqual(expect.arrayContaining(['credential', 'threat']))
  })
  it('does not flag an ordinary conversation', () => {
    const a = assess([{ speaker: 'caller', text: 'Hi, I am calling to say dinner is at eight tonight.' }], EN, EN)
    expect(a.level).toBe('none')
    expect(a.evidence).toEqual([])
  })
  it('ignores what the user says', () => {
    expect(lineRisk({ speaker: 'you', text: 'My OTP is private' }, EN, EN)).toBe('none')
  })
  it('records evidence with the exact sentence and matched phrase', () => {
    const lines = EN.scenarios.upi.lines
    const a = assess(lines, EN, EN)
    const pin = a.evidence.find((e) => e.category === 'credential')!
    expect(pin.text).toBe(lines[5].text)
    expect(pin.lineIndex).toBe(5)
    expect(a.primary).toBe('credential')
  })
})

/**
 * Expected behaviour of every sample script, in every language. The level is checked
 * after each line, so translations must keep the same scam signals on the same lines.
 */
const EXPECT: Record<ScenarioId, { levels: string[]; mustMatch: [number, Category][] }> = {
  police: { levels: ['caution', 'caution', 'high', 'high', 'high', 'high'], mustMatch: [[0, 'impersonation'], [2, 'threat'], [4, 'isolation'], [5, 'payment']] },
  upi: { levels: ['none', 'none', 'none', 'caution', 'caution', 'high'], mustMatch: [[3, 'urgency'], [5, 'credential']] },
  kyc: { levels: ['caution', 'high', 'high', 'high', 'high', 'high'], mustMatch: [[0, 'impersonation'], [1, 'threat'], [3, 'credential'], [5, 'remoteAccess']] },
}

describe.each(LANGUAGES.map((l) => l.code))('sample scripts in %s', (lang) => {
  const loc = LOCALES[lang]
  it.each(Object.keys(EXPECT) as ScenarioId[])('%s escalates on the expected lines', (id) => {
    const lines = loc.scenarios[id].lines
    expect(lines.map((l) => l.speaker)).toEqual(EN.scenarios[id].lines.map((l) => l.speaker))
    const levels = lines.map((_, i) => assess(lines.slice(0, i + 1), loc, EN).level)
    expect(levels).toEqual(EXPECT[id].levels)
    for (const [i, cat] of EXPECT[id].mustMatch) {
      expect(matchLine(lines[i].text, loc, EN).map((m) => m.category), `line ${i}: ${lines[i].text}`).toContain(cat)
    }
  })
})
