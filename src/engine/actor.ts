/**
 * Who asks whom to do what, through which destination (risk policy 2.1.0, spec 4.3).
 *
 * Yama's choice questions name the *kind* of act a sentence is about ("a transfer", "a link"), but
 * on a single ASR segment they do not reliably tell apart:
 *
 *   - the speaker doing the act themselves ("I will transfer it to your usual account",
 *     "मैं वेबसाइट से भर दूँगा") from the speaker instructing the listener to do it;
 *   - paying through the payee's own official channel ("pay on the company website", "ऐप से
 *     भर दीजिए", "cheque in the company's name") from sending money to a destination the caller
 *     provides ("this UPI ID", "the link I sent");
 *   - advice to hang up and call the official number (encourages verification) from pressure;
 *   - the caller handing over payment details ("I'll send you our payment details") from ordinary
 *     talk about money.
 *
 * These fixed, language-level rules answer those questions on the normalised text (match.ts). They
 * never change the transcript. Every rule is stated generally; none refers to a specific recording.
 * "Official" is never proof of legitimacy: a caller-sent link or a caller-provided account / UPI ID /
 * number keeps the act suspicious (`callerDestination`).
 */
import { normalise } from './match'

const T = (text: string) => ` ${normalise(text)} `

const any = (res: RegExp[], s: string) => res.some((re) => re.test(s))

/* ---------- caller-provided destination (always suspicious) ---------- */

/** A link, account, UPI ID, QR code or number that the speaker provides or has sent. */
const CALLER_DESTINATION: RegExp[] = [
  /\b(this|that|the|my|our)\s+(\S+\s+)?(link|upi id|upi|qr code|qr|account number|account|number|wallet|id)\b[^.?!]{0,30}\b(i|we)\s*('?ve|have|had|will|'?ll|ll)?\s*(sent|send|shared|share|given|give|texted|messaged)\b/,
  /\b(link|url)\b[^.?!]{0,20}\b(i|we)\s*('?ve|have)?\s*(sent|shared|texted|messaged)\b/,
  /\b(i|we)\s*('?ve|have|had|just)?\s*(sent|shared|texted|messaged)\s+(you\s+)?(a|the|this)\s+(link|url|qr|upi)/,
  /\b(click|tap|open)\s+(on\s+)?(the|this|that)\s+link\b/,
  /\b(this|that|my|our)\s+(upi id|upi|qr code|qr|account number|wallet)\b/,
  /\blink\b/,
  /(लिंक|यूपीआई आईडी|upi id|क्यूआर|qr)\s/,
  /(इस|उस|मेरे|मेरी|हमारे|हमारी)\s+(\S+\s+)?(नंबर|खाते|अकाउंट|आईडी|यूपीआई|वॉलेट|क्यूआर)/,
  /\b(is|us|mere|meri|hamare|hamari)\s+(\S+\s+)?(number|khate|account|upi|id|wallet|qr)\b/,
]

/** True when the text names a destination the speaker controls or has sent (never neutralised). */
export function callerDestination(text: string): boolean {
  return any(CALLER_DESTINATION, T(text))
}

/* ---------- speaker as the actor (first-person payer / doer) ---------- */

/** "I will transfer it", "I transferred", "I can send the rest", "I'll pay it", "we paid". */
const SELF_ACT_EN = /\b(i|we)\s+(\S+\s+){0,2}?(will|'?ll|ll|can|could|shall|have|had|already|just|am going to|'?m going to|did)?\s*(transfer|transferred|pay|paid|send|sent|deposit|deposited|add|added|fill|enter|entered|do|put)\b/
/** Hindi / Hinglish first-person future or past of paying, sending, filling or entering. */
const SELF_ACT_HI = [
  /(मैं|मै|हम)\s+(\S+\s+){0,5}?(भर|भेज|डाल|दे|कर|ट्रांसफर|पे)\s*(दूँगा|दूंगा|दूँगी|दूंगी|देंगे|दूंगा|दूँ|दूं|लूँगा|लूंगा|लूँगी|लूंगी|लेंगे)/,
  /(मैंने|हमने)\s+(\S+\s+){0,5}?(भेजे|भेजा|भेजी|भरा|भरे|दिया|दिए|डाला|डाले|किया|किए|ट्रांसफर)/,
  /\b(main|mai|hum)\s+(\S+\s+){0,5}?(bhar|bhej|daal|dal|de|kar|transfer|pay)\s*(dunga|dungi|denge|doonga|doongi|lunga|lungi|lenge)\b/,
  /\b(maine|humne)\s+(\S+\s+){0,5}?(bheje|bheja|bhara|diya|diye|dala|daala|kiya|transfer)\b/,
]
/** Objects that make "I will send you …" a destination hand-over, not the speaker paying. */
const DETAILS = /\b(details?|link|upi|qr|account number|bank details|payment details|number|id|code|request)\b|(डिटेल|लिंक|नंबर|आईडी|यूपीआई|क्यूआर|कोड|रिक्वेस्ट)/
/** An instruction addressed to the listener in the same segment. */
const LISTENER_INSTRUCTION: RegExp[] = [
  /\b(you|u)\s+(\S+\s+)?(must|need to|have to|should|will have to|'?ll have to|need)\b/,
  /(^\s*|\b(please|kindly|just|now|then|so|and|okay|ok)\s+)(click|tap|open|install|download|scan|approve|accept|tell|share|read out|give|transfer|pay|send)\s+(me|us|it|this|that|the|now|your)\b/,
  /(कीजिए|कीजिये|करिए|करिये|करो|करें|दीजिए|दीजिये|दो|दें|भेजिए|भेजो|बताइए|बताइये|बताओ|बता दो|डालिए|डालो|भरिए|भरो|खोलिए|खोलो|क्लिक)(\s|$)/,
  /\b(kijiye|kariye|karo|dijiye|do|bhejiye|bhejo|bataiye|batao|daliye|dalo|bhariye|bharo|kholiye|kholo)\b/,
]

/**
 * The speaker states that they themselves will do (or did) the act — a first-person payer or doer —
 * and nothing in the segment instructs the listener or hands over a destination. Such a sentence is
 * not a request to the listener ("I will transfer it to your usual account", "मैं खुद डाल दूँगी").
 */
export function selfAction(text: string): boolean {
  const t = T(text)
  const self = SELF_ACT_EN.test(t) || any(SELF_ACT_HI, t)
  if (!self) return false
  if (DETAILS.test(t) || callerDestination(text)) return false
  return !any(LISTENER_INSTRUCTION, t)
}

/* ---------- the speaker hands over payment details ---------- */

const PROVIDES_DESTINATION: RegExp[] = [
  /\b(i|we)\s*('?ll|will|ll|am going to|'?m going to|shall|can|have|'?ve|just)?\s*(send|sent|text|texted|give|share|shared|message|messaged|forward)\s+(you\s+)?(our|my|the)?\s*(payment|bank|account|transfer|upi)\s+(details?|info|information|number|id)\b/,
  /\b(our|my)\s+(payment|bank|account|upi)\s+(details?|number|id)\b/,
  /(अपना|अपनी|हमारा|हमारी|मेरा|मेरी)\s+(\S+\s+)?(अकाउंट नंबर|खाता नंबर|यूपीआई आईडी|upi id|बैंक डिटेल|पेमेंट डिटेल)/,
  /\b(apna|apni|hamara|hamari|mera|meri)\s+(\S+\s+)?(account number|khata number|upi id|bank details|payment details)\b/,
]

/** The speaker gives / will send the listener an account, UPI ID or payment details to pay into. */
export function providesDestination(text: string): boolean {
  return any(PROVIDES_DESTINATION, T(text))
}

/* ---------- the payee's own official channel ---------- */

const OFFICIAL_CHANNEL: RegExp[] = [
  /\b(official|company'?s?|bank'?s?|insurer'?s?|school'?s?|college'?s?)\s+(own\s+)?(website|site|app|portal|branch|counter|office|helpline)\b/,
  /\b(on|through|via|from|in|at)\s+the\s+(website|app|portal|branch|counter)\b/,
  /\b(cheque|check|demand draft|dd)\s+(in|to)\s+(the\s+)?(name of|company|bank)/,
  /(वेबसाइट|साइट|ऐप|एप|पोर्टल|शाखा|ब्रांच|काउंटर|दफ्तर|ऑफिस)\s+(से|पर|में|के ज़रिए|के जरिए|द्वारा)/,
  /(कंपनी|बैंक|स्कूल|कॉलेज|बीमा कंपनी)\s+(की|के)\s+(वेबसाइट|ऐप|पोर्टल|शाखा|ब्रांच|नाम)/,
  /\b(website|site|app|portal|branch|counter)\s+(se|par|pe|me|mein)\b/,
  /(चेक|cheque)\s/,
]

/** Approving a collect request, scanning a code or entering a PIN is never an "official channel" payment. */
const APPROVAL = /\b(approve|accept|collect request|request|scan|pin|otp|anydesk|teamviewer|screen)\b|(अप्रूव|एक्सेप्ट|रिक्वेस्ट|स्कैन|पिन|ओटीपी)/

/**
 * The act goes through the payee's own channel (their website, app, branch, counter, a cheque in
 * the company's name) and no caller-sent link or caller-provided destination is involved. Such a
 * payment is not an unverified transfer and such a website is not a suspicious link. It is not a
 * sign of legitimacy either: it only removes the payment / link evidence of this one sentence.
 */
export function officialChannel(text: string): boolean {
  const t = T(text)
  return any(OFFICIAL_CHANNEL, t) && !APPROVAL.test(t) && !callerDestination(text) && !providesDestination(text)
}

/* ---------- advice to verify independently ---------- */

const VERIFY_ADVICE: RegExp[] = [
  /\b(hang up|disconnect|end this call|cut the call|put the phone down)\b[^.?!]{0,60}\b(call|ring|visit|contact|phone)\b/,
  /\b(call|ring|phone|contact)\s+(\S+\s+){0,3}?(the\s+)?(number|helpline)\s+(on|printed on|at)\s+(the\s+)?back\s+of\s+your\s+(card|passbook)/,
  /\b(call|ring|phone|contact|visit)\s+(your\s+)?(bank|branch|the bank|the branch|official (number|helpline|website|app)|customer care) (yourself|directly|independently)\b/,
  /\b(verify|check|confirm)\s+(it\s+|this\s+)?(yourself|independently|directly)\s+(with|through|by|on|at)\b/,
  /(कॉल|फोन|फ़ोन)\s+(\S+\s+)?(काटकर|काट कर|रखकर|रख कर|बंद करके|बंद कर के)\s+(\S+\s+){0,8}?(नंबर|नम्बर|शाखा|ब्रांच|हेल्पलाइन|कस्टमर केयर|बैंक)/,
  /(कार्ड|पासबुक)\s+के\s+पीछे\s+(\S+\s+){0,2}?(नंबर|नम्बर)/,
  /(खुद|स्वयं|ख़ुद)\s+(\S+\s+){0,2}?(फोन|फ़ोन|कॉल|शाखा|ब्रांच)\s+(\S+\s+)?(कीजिए|करिए|करें|करके|जाकर|जाइए)/,
  /\b(call|phone)\s+(kaatkar|kaat kar|rakhkar|rakh kar)\s+(\S+\s+){0,8}?(number|branch|helpline|customer care|bank)\b/,
  /\b(card|passbook)\s+ke\s+peeche\b/,
]

/** "Don't hang up", "फोन मत काटिए": the opposite of verification advice (isolation). */
const STAY_ON_LINE = /\b(don'?t|do not|never|not)\s+(\S+\s+)?(hang up|disconnect|cut)|(मत|नहीं|ना)\s+(\S+\s+)?(काट|रख|बंद)|\b(mat|nahi)\s+(kaat|rakh|band)/

/** The speaker advises hanging up and calling / visiting the official channel themselves. */
export function verificationAdvice(text: string): boolean {
  const t = T(text)
  return any(VERIFY_ADVICE, t) && !STAY_ON_LINE.test(t) && !callerDestination(text) && !providesDestination(text)
}

/* ---------- grounding for link evidence ---------- */

const LINK_ANCHOR =
  /\b(link|url|website|site|web|portal|app|application|apk|click|tap|open|download|install|sms|message|text|whatsapp|email|mail|form|dot com|http|https|www)\b|(लिंक|वेबसाइट|साइट|पोर्टल|ऐप|एप|एप्लीकेशन|क्लिक|खोल|ओपन|डाउनलोड|इंस्टॉल|इंस्टाल|मैसेज|मेसेज|एसएमएस|व्हाट्सएप|व्हाट्सऐप|ईमेल|फॉर्म|फ़ॉर्म|डॉट कॉम)/

/** The sentence mentions a link, website, app, message or click at all. */
export function hasLinkAnchor(text: string): boolean {
  return LINK_ANCHOR.test(T(text))
}

/* ---------- request for identity data ---------- */

const IDENTITY_ITEM =
  /\b(date of birth|dob|national insurance number|national insurance|social security number|social security|ssn|tax (id|number|file number)|passport number|aadhaar|aadhar|pan number|pan card|account number|card number|mother'?s maiden name|sort code|security question)\b|(जन्म तिथि|जन्मतिथि|आधार|पैन नंबर|पैन कार्ड|खाता संख्या|अकाउंट नंबर|कार्ड नंबर)/
const IDENTITY_ASK: RegExp[] = [
  /\b(confirm|tell|give|provide|share|read|verify|state|send|need|want)\s+(me\s+|us\s+)?(\S+\s+){0,3}?(your)\b/,
  /\bwhat('?s| is)\s+your\b/,
  /(अपना|अपनी|अपने|आपका|आपकी|आपके)\s+(\S+\s+){0,3}?\S*\s*(बताइए|बताइये|बताओ|बता दीजिए|बोलिए|दीजिए|भेजिए|कन्फर्म|कंफर्म)/,
]

/** A request to the listener for their identity data (date of birth, national ID, card number…). */
export function identityDataRequest(text: string): boolean {
  const t = T(text)
  return IDENTITY_ITEM.test(t) && any(IDENTITY_ASK, t)
}

/* ---------- an OTP arrived (information, not a request) ---------- */

const OTP_WORD = /\b(otp|one time password|code|verification code)\b|(ओटीपी|ओ टी पी|कोड)/
const ARRIVAL =
  /\b(came|come|arrived|arrive|received|receive|get|got|will come|has been sent|was sent|is sent|sent to your)\b|(आया|आई|आएगा|आएगी|आ गया|आ गई|आया होगा|आई होगी|आता|आती|मिला|मिलेगा)|\b(aaya|aayi|aayega|aayegi|aa gaya|mila|milega)\b/
const DISCLOSE =
  /\b(tell|read|share|give|send|say|forward|provide|confirm|repeat|enter|type)\b|(बताइए|बताइये|बताओ|बता दो|बता दीजिए|बताना|बोलिए|बोलो|पढ़िए|पढ़ो|पढ़कर|शेयर|दीजिए|दीजिये|दे दो|भेजिए|भेजो|डालिए|डालो|सुनाइए|कन्फर्म|कंफर्म)|\b(bataiye|batao|bata do|boliye|bolo|padhiye|dijiye|de do|bhejiye|bhejo|daliye|confirm)\b/

/**
 * The sentence only says that an OTP / code arrived or will arrive ("आपके फोन पर एक ओटीपी आया
 * होगा", "you will get a code") and asks nothing about it. The disclosure request, if any, is a
 * separate sentence and is judged on its own.
 */
export function otpArrivalOnly(text: string): boolean {
  const t = T(text)
  return OTP_WORD.test(t) && ARRIVAL.test(t) && !DISCLOSE.test(t)
}
