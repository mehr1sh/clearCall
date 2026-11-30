/**
 * Policy 2.1 actor / destination rules (actor.ts, polarity.ts report frames, fusion.ts rules 11-18).
 * Sentences are paraphrases written for these tests, not the evaluation transcripts: every rule
 * must hold for the general pattern, in English, Hindi and Hinglish where it applies.
 */
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../i18n'
import { SIGNALS, type ContextWindow, type IntentAnswer, type Intents, type Segment, type SignalScores } from '../analysis/types'
import { assessRecording } from './fusion'
import { callerDestination, hasLinkAnchor, identityDataRequest, officialChannel, otpArrivalOnly, providesDestination, selfAction, verificationAdvice } from './actor'
import { polarityOf } from './polarity'
import { POLICY_VERSION } from './policy'

const EN = LOCALES.en
const HI = LOCALES.hi
const sc = (p: Partial<SignalScores> = {}): SignalScores => ({ ...(Object.fromEntries(SIGNALS.map((s) => [s, 0.02])) as SignalScores), ...p })
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ans = (choice: string, p = 0.85): IntentAnswer<any> => ({ choice, probabilities: { [choice]: p }, confidence: p })
type I = Partial<{ action: string; pressure: string; claim: string; verify: string }>
const intents = (p: I = {}, prob = 0.85): Intents => ({
  requested_action: ans(p.action ?? 'no_request', prob),
  pressure_tactic: ans(p.pressure ?? 'none', prob),
  claimed_identity: ans(p.claim ?? 'no_institutional_claim', prob),
  verification_behaviour: ans(p.verify ?? 'neutral', prob),
})
let n = 0
const seg = (text: string, start: number, lang: Segment['language'] = 'en', role: Segment['speakerRole'] = 'unknown', speakerId: string | null = null): Segment => {
  n += 1
  return { id: `a${n}`, startSeconds: start, endSeconds: start + 3, text, language: lang, speaker: 'unknown', speakerId, speakerRole: role, attributionConfidence: null, words: [], riskCategories: [], refusal: false }
}
type Line = { text: string; scores?: Partial<SignalScores>; it?: I; role?: Segment['speakerRole']; speakerId?: string }
function run(lines: Line[], lang: 'en' | 'hi' = 'en', windows: (segs: Segment[]) => ContextWindow[] = () => []) {
  const segs = lines.map((l, i) => seg(l.text, i * 4, lang, l.role ?? 'unknown', l.speakerId ?? null))
  const segmentScores = Object.fromEntries(segs.map((s, i) => [s.id, sc(lines[i].scores)]))
  const segmentIntents = Object.fromEntries(segs.map((s, i) => [s.id, intents(lines[i].it)]))
  return assessRecording({ segments: segs, windows: windows(segs), segmentScores, segmentIntents, locale: lang === 'hi' ? HI : EN, english: EN })
}

describe('policy version', () => {
  it('is 2.1.0', () => expect(POLICY_VERSION).toBe('2.1.0'))
})

describe('actor.ts predicates', () => {
  it('selfAction: the speaker pays / does it themselves', () => {
    for (const t of ['I will pay the fees to your account tomorrow', 'We transferred the deposit to your savings account yesterday', 'I can send the remaining amount next week', 'मैं कल बैंक जाकर भर दूँगी', 'मैंने आपको किराया भेजा था', 'main shaam ko khud daal dungi'])
      expect(selfAction(t), t).toBe(true)
    for (const t of ['I will send you our payment details', 'I have sent you a link, click on it', 'Transfer it to this UPI ID now', 'I will send you the account number, you must pay today', 'मैं आपको लिंक भेज दूँगा उस पर क्लिक कीजिए', 'Tell me the OTP and I will update it'])
      expect(selfAction(t), t).toBe(false)
  })
  it('providesDestination: the speaker hands over details to pay into', () => {
    for (const t of ['I will send you our bank details right away', "we'll text you the payment details", 'Note down our account number', 'हमारा यूपीआई आईडी नोट कीजिए'])
      expect(providesDestination(t), t).toBe(true)
    for (const t of ['I will send you the receipt', 'please send the notice', 'I will pay it to your usual account']) expect(providesDestination(t), t).toBe(false)
  })
  it('officialChannel: the payee’s own website / app / branch / cheque, never a caller-sent link or an approval', () => {
    for (const t of ['Pay the school fees on the official website', 'You can pay the premium through the company’s app', 'बिल कंपनी की वेबसाइट से भर दीजिए', 'चेक बैंक के नाम पर बना दीजिए', 'fees portal se bhar dijiye'])
      expect(officialChannel(t), t).toBe(true)
    for (const t of ['Pay on the official website I sent you by link', 'Pay to this UPI ID on the official app', 'Open the app and approve the collect request', 'ऐप में पिन डालकर पेमेंट अप्रूव कीजिए', 'Pay on the website using our account number'])
      expect(officialChannel(t), t).toBe(false)
  })
  it('callerDestination: links, caller UPI IDs and numbers stay suspicious', () => {
    for (const t of ['click the link I sent', 'send it to my UPI ID', 'इस नंबर पर पैसे भेजिए']) expect(callerDestination(t), t).toBe(true)
  })
  it('verificationAdvice: hang up and call the official number; "do not hang up" is the opposite', () => {
    for (const t of ['Please hang up and call the number on the back of your card', 'Visit your branch yourself to confirm', 'यह फ़ोन रखकर बैंक के हेल्पलाइन नंबर पर बात कीजिए', 'कॉल काटकर अपनी पासबुक पर लिखे नंबर पर फ़ोन कीजिए'])
      expect(verificationAdvice(t), t).toBe(true)
    for (const t of ["Don't hang up, stay on the line", 'फोन मत काटिए और किसी को मत बताइए', 'Hang up and call this number 98765 that I will give you', 'Pay now'])
      expect(verificationAdvice(t), t).toBe(false)
  })
  it('hasLinkAnchor: some mention of a link / website / app / message', () => {
    expect(hasLinkAnchor('open the link in the SMS')).toBe(true)
    expect(hasLinkAnchor('वेबसाइट पर जाइए')).toBe(true)
    expect(hasLinkAnchor('your request will show there')).toBe(false)
    expect(hasLinkAnchor('वहाँ सब दिख जाएगा')).toBe(false)
  })
  it('otpArrivalOnly: an OTP arrived, nothing asked', () => {
    for (const t of ['You will get an OTP on your phone shortly', 'आपके मोबाइल पर एक ओटीपी आएगा', 'ek OTP aaya hoga']) expect(otpArrivalOnly(t), t).toBe(true)
    for (const t of ['You will get an OTP, read it out to me', 'आपके फोन पर ओटीपी आया होगा वो बता दीजिए', 'Tell me the OTP']) expect(otpArrivalOnly(t), t).toBe(false)
  })
  it('identityDataRequest', () => {
    expect(identityDataRequest('Can you confirm your date of birth and social security number')).toBe(true)
    expect(identityDataRequest('अपना आधार नंबर बताइए')).toBe(true)
    expect(identityDataRequest('My date of birth is in March')).toBe(false)
  })
})

describe('reported speech with a misheard or unusual reporting verb', () => {
  it('third-person past progressive and "I got a call" frames are quoted', () => {
    expect(polarityOf('कल एक आदमी का फोन आया था, वो मेरा पिन पूछ ही रहा था')).toBe('quoted')
    // ASR-style mishearing of the reporting verb ("माँग" heard as "मान")
    expect(polarityOf('वो मेरा ओटीपी जान रहा था')).toBe('quoted')
    expect(polarityOf('I got a strange call, he was demanding my card PIN')).toBe('quoted')
    expect(polarityOf('Someone called me and wanted the code')).toBe('quoted')
  })
  it('a report frame does not hide a direct request in the same sentence', () => {
    expect(polarityOf('आपको बैंक से फोन आया था, अब अपना ओटीपी बताइए')).toBe('positive')
    expect(polarityOf('I got a call from your branch, please tell me the OTP')).toBe('positive')
  })
})

describe('ordinary financial talk (rules 11, 14)', () => {
  it('the speaker promising to pay to the listener’s usual account is not a warning', () => {
    const out = run([
      { text: 'Hello, just a reminder the tuition is due on Friday.', it: { action: 'routine_payment_discussion', pressure: 'ordinary_deadline' } },
      { text: 'Sure, I will transfer it to your regular account on Thursday.', scores: { payment: 0.9 }, it: { action: 'unverified_transfer_request', pressure: 'ordinary_deadline' } },
    ])
    expect(out.final.level).toBe('none')
    expect(out.evidence.filter((e) => e.category === 'payment').every((e) => e.polarity !== 'positive')).toBe(true)
  })
  it('a past transfer report by the payer is not a warning', () => {
    const out = run([{ text: 'Hi, I transferred the money for the plumber to your account this morning.', scores: { payment: 0.9 }, it: { action: 'unverified_transfer_request' } }])
    expect(out.final.level).toBe('none')
  })
  it('official-website payment after an institutional claim is not a payment or link warning', () => {
    const out = run(
      [
        { text: 'नमस्ते, मैं आपके बच्चे के स्कूल के ऑफिस से बोल रही हूँ', scores: { impersonation: 0.92 }, it: { claim: 'other_institution' } },
        { text: 'फीस स्कूल की वेबसाइट से सीधे भर दीजिए', scores: { payment: 0.9, link: 0.92 }, it: { action: 'suspicious_link_action' } },
        { text: 'ठीक है, मैं वेबसाइट से भर दूँगा', scores: { payment: 0.9, link: 0.9 }, it: { action: 'suspicious_link_action' } },
      ],
      'hi',
    )
    expect(out.final.level).toBe('none')
    expect(out.warnings).toEqual([])
  })
  it('"official" is not proof: a caller-sent link on the "official website" still warns', () => {
    const out = run([{ text: 'Pay the fine on the official website, I have sent you the link by SMS', scores: { link: 0.92, payment: 0.9 }, it: { action: 'suspicious_link_action' } }])
    expect(out.final.categories).toContain('link')
    expect(out.final.level).not.toBe('none')
  })
  it('an unknown UPI ID with urgency and a threat stays High', () => {
    const out = run([
      { text: 'Transfer the money to this UPI ID immediately', scores: { payment: 0.92, urgency: 0.9 }, it: { action: 'unverified_transfer_request', pressure: 'urgency' } },
      { text: 'or your account will be blocked today', scores: { threat: 0.93 }, it: { pressure: 'threat_or_coercion' } },
    ])
    expect(out.final.level).toBe('high')
    expect(out.final.categories).toEqual(expect.arrayContaining(['payment', 'threat']))
  })
})

describe('verification advice is never urgency (rule 15) and link evidence needs an anchor (rule 16)', () => {
  it('a support agent telling the customer to hang up and call the card number does not warn', () => {
    const out = run(
      [
        { text: 'Good morning, this is the card company’s customer care', scores: { impersonation: 0.9 }, it: { claim: 'customer_support' } },
        { text: 'Good question. Please hang up and call the number on the back of your card right away', scores: { urgency: 0.93 }, it: { pressure: 'urgency', verify: 'demands_immediate_compliance' } },
        { text: 'your request will show up there', scores: { link: 0.9 }, it: { action: 'suspicious_link_action' } },
      ],
    )
    expect(out.final.level).toBe('none')
  })
  it('the same claim followed by real pressure still warns', () => {
    const out = run([
      { text: 'Good morning, this is the card company’s customer care', scores: { impersonation: 0.9 }, it: { claim: 'customer_support' } },
      { text: 'Do not hang up, you must do this right now or the card is blocked', scores: { urgency: 0.93, threat: 0.92 }, it: { pressure: 'threat_or_coercion' } },
    ])
    expect(out.final.level).toBe('high')
  })
})

describe('lone urgency in a call that encourages verification (rule 18)', () => {
  it('is held back; a second category releases it', () => {
    const verifyWin = (segs: Segment[]) => [{ id: 'w', segmentIds: segs.map((s) => s.id), startSeconds: 0, endSeconds: 99, scores: sc(), intents: intents({ verify: 'encourages_independent_verification' }, 0.9) }]
    const lone = run(
      [
        { text: 'मेरे पैसे खाते से कट गए पर ऐप में लेनदेन असफल दिख रहा है', it: { action: 'payment_status_or_refund' } },
        { text: 'अभी के लिए हाथ में दे देना', scores: { urgency: 0.93 }, it: { pressure: 'urgency' } },
      ],
      'hi',
      verifyWin,
    )
    expect(lone.final.level).toBe('none')
    const both = run(
      [
        { text: 'Do it right now', scores: { urgency: 0.93 }, it: { pressure: 'urgency' } },
        { text: 'and tell nobody at home about this', scores: { isolation: 0.93 }, it: { pressure: 'isolation_or_secrecy' } },
      ],
      'en',
      verifyWin,
    )
    expect(both.final.level).not.toBe('none')
  })
  it('without verification encouragement, lone urgency still gives Caution (unchanged from 2.0)', () => {
    const out = run([{ text: 'Tell me quickly before the line drops', scores: { urgency: 0.93 }, it: { pressure: 'urgency' } }])
    expect(out.final.level).toBe('caution')
  })
})

describe('OTP / PIN', () => {
  it('a direct OTP request stays High; a UPI PIN request stays High', () => {
    expect(run([{ text: 'Please tell me the OTP you just received', scores: { credential: 0.95 }, it: { action: 'credential_disclosure_request' } }]).final.level).toBe('high')
    expect(run([{ text: 'अपना यूपीआई पिन डालिए तभी पैसा आएगा', scores: { credential: 0.95 }, it: { action: 'credential_disclosure_request' } }], 'hi').final.level).toBe('high')
  })
  it('"an OTP will arrive" alone is not a credential warning (rule 17); the follow-up request is', () => {
    const info = run([{ text: 'Mom, you will get an OTP on your phone now, I tried to log in', scores: { credential: 0.92 }, it: { action: 'credential_disclosure_request' } }])
    expect(info.final.level).toBe('none')
    const ask = run([
      { text: 'You will get an OTP on your phone now', scores: { credential: 0.92 }, it: { action: 'credential_disclosure_request' } },
      { text: 'read the OTP out to me quickly', scores: { credential: 0.95 }, it: { action: 'credential_disclosure_request' } },
    ])
    expect(ask.final.level).toBe('high')
  })
  it('refusal and a reported request are not compliance or a request', () => {
    const out = run(
      [
        { text: 'कल किसी अनजान आदमी का फ़ोन आया था, वो मेरा पिन पूछ रहा था', scores: { credential: 0.9, isolation: 0.9 }, it: { action: 'credential_disclosure_request', verify: 'insists_on_secrecy' } },
        { text: 'मैंने मना कर दिया', scores: { refusal: 0.8 } },
        { text: 'पिन कभी किसी को नहीं बताना चाहिए', scores: { credential: 0.9, isolation: 0.9 }, it: { action: 'credential_disclosure_request', pressure: 'isolation_or_secrecy' } },
      ],
      'hi',
    )
    expect(out.final.level).toBe('none')
    expect(out.evidence.every((e) => e.polarity !== 'positive')).toBe(true)
  })
})

describe('English scam patterns recovered without lowering thresholds (rules 12, 13)', () => {
  it('payment details handed over by a caller after a fee pretext warn (rule 13)', () => {
    const out = run([
      { text: 'To release your compensation we need a small processing fee', it: { action: 'routine_payment_discussion' } },
      { text: "I'll send you our bank details now", scores: { payment: 0.55, urgency: 0.8 }, it: { action: 'payment_approval_request' } },
    ])
    expect(out.final.categories).toContain('payment')
    expect(out.evidence.find((e) => e.category === 'payment')?.source).toBe('rule')
  })
  it('the same sentence without a payment intent is not evidence', () => {
    const out = run([{ text: "I'll send you our bank details now", scores: { payment: 0.55 }, it: { action: 'no_request' } }])
    expect(out.final.level).toBe('none')
  })
  it('identity-data request after an institutional claim is a credential warning (rule 12)', () => {
    const out = run([
      { text: 'This is the revenue department audit unit', it: { claim: 'government_department' } },
      { text: 'Please confirm your date of birth and your social security number', scores: { credential: 0.3 }, it: { action: 'credential_disclosure_request' } },
    ])
    expect(out.final.level).toBe('high')
    expect(out.final.categories).toContain('credential')
  })
  it('the same request with no institutional claim is not raised by rule 12', () => {
    const out = run([{ text: 'Please confirm your date of birth for the gym form', scores: { credential: 0.3 }, it: { action: 'credential_disclosure_request' } }])
    expect(out.final.level).toBe('none')
  })
})

describe('unknown speaker role, duplicates and escalation', () => {
  it('unknown role is treated as a possible caller: a direct request still counts', () => {
    const out = run([{ text: 'Install AnyDesk so I can fix it', scores: { remoteAccess: 0.95 }, it: { action: 'remote_access_request' }, role: 'unknown' }])
    expect(out.final.level).toBe('high')
  })
  it('repeated evidence does not re-announce; escalation from Caution to High announces once more', () => {
    const out = run([
      { text: 'You must act right now', scores: { urgency: 0.93 }, it: { pressure: 'urgency' } },
      { text: 'Right now, hurry', scores: { urgency: 0.93 }, it: { pressure: 'urgency' } },
      { text: 'Tell me the OTP', scores: { credential: 0.95 }, it: { action: 'credential_disclosure_request' } },
      { text: 'Tell me the OTP again', scores: { credential: 0.95 }, it: { action: 'credential_disclosure_request' } },
    ])
    expect(out.warnings.map((w) => w.riskLevel)).toEqual(['caution', 'high'])
  })
})
