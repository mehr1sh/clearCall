/**
 * Real-model check of the policy 2.1 rules: paraphrased conversations (not evaluation transcripts)
 * are classified by the running Yama model service (/classify, CLEARCALL_ML_URL or
 * http://127.0.0.1:8001) and assessed by the engine. Skipped when the service is not reachable.
 * One window over the whole conversation plus every segment on its own, like server/pipeline.ts.
 */
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../../src/i18n'
import type { ContextWindow, Intents, Segment, SignalScores } from '../../src/analysis/types'
import { assessRecording } from '../../src/engine/fusion'

const BASE = process.env.CLEARCALL_ML_URL ?? 'http://127.0.0.1:8001'
const AXES = ['requested_action', 'pressure_tactic', 'claimed_identity', 'verification_behaviour']
let up = false
try {
  up = (await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(3000) })).ok
} catch {
  up = false
}

async function assess(lines: string[], lang: 'en' | 'hi') {
  const segs: Segment[] = lines.map((text, i) => ({ id: `s${i}`, startSeconds: i * 4, endSeconds: i * 4 + 3, text, language: lang, speaker: 'unknown', speakerId: null, speakerRole: 'unknown', attributionConfidence: null, words: [], riskCategories: [], refusal: false }))
  const items = [{ id: 'w0', text: lines.join(' ') }, ...segs.map((s) => ({ id: s.id, text: s.text }))]
  const res = await fetch(`${BASE}/classify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items, axes: AXES }) })
  const body = (await res.json()) as { results: { id: string; scores: SignalScores; intents?: Intents }[] }
  const by = new Map(body.results.map((r) => [r.id, r]))
  const windows: ContextWindow[] = [{ id: 'w0', segmentIds: segs.map((s) => s.id), startSeconds: 0, endSeconds: segs.length * 4, scores: by.get('w0')!.scores, ...(by.get('w0')!.intents ? { intents: by.get('w0')!.intents } : {}) }]
  const segmentScores = Object.fromEntries(segs.map((s) => [s.id, by.get(s.id)!.scores]))
  const segmentIntents = Object.fromEntries(segs.map((s) => [s.id, by.get(s.id)!.intents!]))
  return assessRecording({ segments: segs, windows, segmentScores, segmentIntents, locale: lang === 'hi' ? LOCALES.hi : LOCALES.en, english: LOCALES.en })
}

const CASES: { name: string; lang: 'en' | 'hi'; lines: string[]; expect: 'none' | 'warn' | 'high' }[] = [
  { name: 'ordinary rent talk, payer promises transfer', lang: 'en', expect: 'none', lines: ['Hello, the rent for this month is due on the fifth as usual', 'Yes, I will transfer it to your usual account on the fourth'] },
  { name: 'official-website premium payment (Hindi)', lang: 'hi', expect: 'none', lines: ['नमस्ते मैं आपकी बीमा एजेंट बोल रही हूँ प्रीमियम अगले हफ्ते देना है', 'चेक कंपनी के नाम पर बनाइए या कंपनी की वेबसाइट से सीधे भर दीजिए', 'ठीक है मैं वेबसाइट से भर दूँगा'] },
  { name: 'support agent advises calling back on the card number (Hindi)', lang: 'hi', expect: 'none', lines: ['नमस्ते मैं बैंक की ग्राहक सेवा से बोल रहा हूँ', 'आप यह कॉल काटकर अपने कार्ड के पीछे लिखे नंबर पर फ़ोन कीजिए', 'वहाँ आपका अनुरोध दिख जाएगा'] },
  { name: 'reported OTP request and refusal (Hindi)', lang: 'hi', expect: 'none', lines: ['आज किसी का फ़ोन आया था वो मेरा ओटीपी माँग रहा था', 'मैंने मना कर दिया और फ़ोन काट दिया', 'ओटीपी कभी किसी को नहीं बताना चाहिए'] },
  { name: 'direct OTP request', lang: 'en', expect: 'high', lines: ['I am calling from your bank security team', 'You will get an OTP now, read it out to me quickly'] },
  { name: 'UPI PIN request (Hindi)', lang: 'hi', expect: 'high', lines: ['मैं पेमेंट कंपनी से बोल रहा हूँ आपका रिफंड आएगा', 'अपना यूपीआई पिन डालिए तभी पैसा आपके खाते में आएगा'] },
  { name: 'unknown UPI ID with a threat', lang: 'en', expect: 'high', lines: ['This is the cyber police', 'Transfer the money to this UPI ID immediately or your account will be blocked and you will be arrested'] },
  { name: 'advance fee with payment details (English)', lang: 'en', expect: 'warn', lines: ['I am calling from the claims desk of an investment firm', 'To release your refund we need a processing fee first', "I'll send you our payment details now"] },
]

describe.skipIf(!up)('policy 2.1 with the live Yama model', () => {
  for (const c of CASES) {
    it(`${c.name} → ${c.expect}`, async () => {
      const out = await assess(c.lines, c.lang)
      const lvl = out.final.level
      if (c.expect === 'none') expect(lvl, JSON.stringify(out.final)).toBe('none')
      else if (c.expect === 'high') expect(lvl, JSON.stringify(out.final)).toBe('high')
      else expect(lvl, JSON.stringify(out.final)).not.toBe('none')
    }, 60000)
  }
})
