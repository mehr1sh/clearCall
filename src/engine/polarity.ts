/**
 * Deterministic negation / quotation layer (risk policy 2.0, spec 5.6).
 *
 * Yama's choice questions answer *what* a sentence is about ("an OTP request"), but a choice model
 * cannot tell "Tell me your OTP" from "I will not share my OTP" or "He asked me for my OTP". This
 * layer decides, with fixed rules, whether a sentence is the current speaker making the request:
 *
 *   positive  the speaker is asking / pressuring ("अपना OTP बताइए", "Tell me the OTP")
 *   refused   the speaker refuses or questions it ("I will not share my OTP", "OTP nahi dunga",
 *             "क्या यह scam है?")
 *   negated   a prohibition or advice ("Never tell anyone your UPI PIN", "PIN मत डालना",
 *             "My bank told me not to share my PIN")
 *   quoted    reporting or hypothesising someone else's request ("The caller asked me for my OTP",
 *             "He said, 'Give me your OTP'", "कोई पिन माँगे", "agar koi OTP maange")
 *
 * A following segment of the same speaker that starts with a connective + prohibition
 * ("…कोई पिन माँगे" / "तो मत देना", "…if someone asks for it" / "then don't give it") negates the
 * current one. Only that narrow form carries over, so a scammer cannot cancel a real request by
 * adding an unrelated "don't tell anyone" afterwards.
 *
 * The exact transcript is never changed; only a normalised copy is matched.
 */
import type { EvidencePolarity } from '../analysis/types'
import { normalise } from './match'
import { RULES_2_1 } from './policy'

const SHARE_EN = '(share|give|tell|send|enter|type|install|pay|transfer|disclose|reveal|read out|say|provide|ask)'

/** Prohibition / negation tied to an act of sharing, giving or paying. */
const NEGATION: RegExp[] = [
  // The negation must govern the sharing verb: at most two words in between ("will not share",
  // "never tell anyone", "not to share"). A wider span lets an unrelated "I did not use it" cancel
  // a following "tell me the three digits" inside one ASR segment.
  new RegExp(`\\b(never|not|won'?t|will not|don'?t|dont|do not|cannot|can'?t|shouldn'?t|should not|must not|no one should)(\\s+\\S+){0,2}\\s+${SHARE_EN}\\b`),
  /\bno need to (share|give|enter|tell)\b/,
  // romanised Hindi: "nahi dunga", "mat dena", "kabhi mat batana", "share mat karo"
  /\b(nahi|nahin|nhi|mat|kabhi nahi|bilkul nahi)\b\s+(\S+\s+){0,2}?(de|do|dena|dunga|dungi|denge|bata|batana|bataunga|bataungi|batayenge|daalna|dalna|daalunga|bhej|bhejna|bhejunga|share|karna|karo|karunga|karungi)\b/,
  /\b(share|send|tell)\s+(mat|nahi|nahin)\b/,
  // Devanagari: negation before the verb ("नहीं दूँगा", "मत बताना", "शेयर मत करो")
  // Verb stems must end the word or take a verb ending, so "नहीं आप देखें" (दे-खें) or "समस्या नहीं"
  // does not read as "will not give".
  /(^|\s)(नहीं|नही|मत|कभी नहीं|बिल्कुल नहीं)\s+(\S+\s+){0,2}?(दे|दू|दूँ|दूं|दें|देना|दूँगा|दूंगा|दूँगी|दूंगी|देंगे|बता|बताना|बताऊँगा|बताऊंगा|बताऊँगी|बताऊंगी|बताती|बताता|बताएं|बताइए|डाल|डालना|डालूँगा|डालूंगी|भेज|भेजना|भेजूँगा|शेयर|करना|करूँगा|करूंगा|करूँगी|करूंगी|करें|सुना|सुनाना)(?=\s|$|[,.?!।])/,
  /(ज़रूरत नहीं|जरूरत नहीं)/,
]

/**
 * "otherwise" / conditional consequence — a threat, not a negation: "नहीं तो आपका अकाउंट बंद",
 * "warna", "nahi to", "if you do not share it, the card is cancelled", "अगर आपने नहीं बताया तो".
 */
const OTHERWISE =
  /(नहीं तो|नही तो|वरना|\bnahi to\b|\bnahin to\b|\bwarna\b|\bvarna\b|\botherwise\b|\bor else\b|\bif you (do not|don'?t|dont|will not|won'?t|refuse to)\b(\s+\S+){0,2}|(अगर|यदि)\s+(आप|आपने|तुम|तुमने)\s+(\S+\s+){0,2}?(नहीं|नही)|\bagar (aap|aapne|tum|tumne) (\S+ ){0,2}?(nahi|nahin))/g

/** The speaker is the subject of the negation: a refusal rather than advice. */
const FIRST_PERSON = /(\bi\b|\bi'll\b|\bi'm\b|\bwe\b|\bmain\b|\bmai\b|\bhum\b|मैं|मै |हम )/
const FIRST_PERSON_VERB = /(ऊँगा|ऊंगा|ूँगा|ूंगा|ूँगी|ूंगी|ऊँगी|ऊंगी|\bdunga\b|\bdungi\b|\bbataunga\b|\bbataungi\b|\bkarunga\b|\bkarungi\b)/

/** Questioning whether this is genuine, or calling it a scam. */
const CONCERN: RegExp[] = [
  /\b(is this|this is|sounds like|looks like|seems like)\b[^.?!]{0,20}\b(scam|fraud|fake)\b/,
  /\b(scam|fraud|fake)\b[^.?!]{0,10}(है|hai)/,
  /(धोखा|फ्रॉड|फ़्रॉड|स्कैम|scam|fraud)[^.?!]{0,15}(है क्या|तो नहीं|है\?|हो सकता)/,
  /क्या[^.?!]{0,30}(scam|fraud|स्कैम|फ्रॉड|धोखा)/,
  /\bkya\b[^.?!]{0,30}\b(scam|fraud|dhokha)\b/,
]

/** Reporting what someone else said, or a hypothetical third party ("if anyone asks"). */
const QUOTED: RegExp[] = [
  /\b(he|she|they|the caller|caller|someone|somebody|the man|the woman|the person|my bank|the bank|bank)\b[^.?!]{0,25}\b(said|says|asked|asks|told|tells|was asking|wanted|wants)\b/,
  /\basked (me|us|him|her|them) (for|to)\b/,
  /\b(if|when) (anyone|someone|somebody|anybody|a caller|they)\b[^.?!]{0,20}\b(asks?|calls?|wants?|says?)\b/,
  /\b(said|says)\s*'[^']+'/,
  /ने\s+(\S+\s+){0,4}?(कहा|बोला|पूछा|मांगा|माँगा|मांग|माँग)/,
  /(कह रहा था|बोल रहा था|कह रही थी|बोल रही थी|मांग रहा था|माँग रहा था|पूछ रहा था)/,
  /(अगर|यदि|जब)\s+कोई/,
  /कोई\s+(\S+\s+){0,4}?(मांगे|माँगे|मांगता|माँगता|पूछे|बोले|कहे)/,
  /\bne\s+(\S+\s+){0,4}?(bola|kaha|pucha|poocha|manga|maanga)\b/,
  /\b(bol|keh|kah|maang|mang|puch|pooch)\s+(raha|rahi|rahe)\s+(tha|thi|the)\b/,
  /\b(agar|jab)\s+koi\b/,
  /\bkoi\s+(\S+\s+){0,4}?(mange|maange|puche|bole)\b/,
]

/**
 * Reporting frames that do not depend on the exact reporting verb, because ASR often mishears it
 * ("वो मेरा ओटीपी मान रहा था" for "माँग रहा था"): a third-person subject with a past-progressive
 * verb ("वो … X रहा था", "he was …ing"), or "I got a call / someone called me". Used only when the
 * same segment does not also address a direct request to the listener (`DIRECT_REQUEST`), so a
 * caller cannot hide "अपना OTP बताइए" behind a report.
 */
const REPORT_FRAME: RegExp[] = [
  /(^|\s)(वो|वह|वे|उसने|उन्होंने|कोई)\s+(\S+\s+){0,4}?\S+\s+(रहा|रही|रहे)\s+(था|थी|थे)(\s|$)/,
  /(फोन|फ़ोन|कॉल|मैसेज)\s+(\S+\s+)?(आया|आई)\s+(था|थी)/,
  /\b(woh|wo|vo|voh|koi)\s+(\S+\s+){0,4}?\S+\s+(raha|rahi|rahe)\s+(tha|thi|the)\b/,
  /\b(he|she|they|someone|somebody|the caller|a man|a woman)\s+(was|were)\s+\S+ing\b/,
  /\b(i|we)\s+(got|received|had)\s+(a|this|that|some)\s+(\S+\s+)?(call|phone call|message|sms)\b/,
  /\b(someone|somebody|a man|a woman|a caller)\s+(called|rang|phoned|messaged|texted)\s+(me|us)\b/,
]
/** A request addressed to the listener in the same segment (keeps a reporting frame from hiding it). */
const DIRECT_REQUEST: RegExp[] = [
  /(बताइए|बताइये|बताओ|बता दो|बता दीजिए|बोलिए|बोलो|दीजिए|दीजिये|भेजिए|भेजो|डालिए|डालो|पढ़िए|पढ़ो|शेयर कीजिए|शेयर करो)(\s|$)/,
  /\b(bataiye|batao|bata do|boliye|bolo|dijiye|bhejiye|bhejo|daliye|dalo|padhiye|padho)\b/,
  /\b(tell|give|send|share|read)\s+(me|us)\b/,
  /\b(please|kindly)\s+(tell|give|send|share|read|confirm|enter|install|click|open)\b/,
]

/** Start of a segment that carries a prohibition back to the previous one ("तो मत देना", "then don't"). */
const CARRY_NEGATION = [
  /^(तो|तब|पर|लेकिन)\s+(\S+\s+){0,2}?(मत|नहीं|कभी नहीं)/,
  /^(to|toh|tab|par|lekin)\s+(\S+\s+){0,2}?(mat|nahi|nahin|kabhi nahi)\b/,
  /^(then|so|but)\s+(\S+\s+){0,2}?(don'?t|do not|never|never ever)\b/,
]

function anyMatch(res: RegExp[], text: string): boolean {
  return res.some((re) => re.test(text))
}

export function isNegatedText(text: string): boolean {
  return anyMatch(NEGATION, normalise(text).replace(OTHERWISE, ' '))
}

/** The speaker questions the call or calls it a scam (a refusal of every kind of request). */
export function isConcern(text: string): boolean {
  return anyMatch(CONCERN, text.normalize('NFC').toLowerCase()) || anyMatch(CONCERN, normalise(text))
}

/**
 * Polarity of one segment. `next` is the following segment, given only when it comes from the
 * same speaker (or both are unattributed and contiguous).
 */
export function polarityOf(text: string, next?: string | null): EvidencePolarity {
  const raw = text.normalize('NFC').toLowerCase()
  const n = normalise(text)
  if (anyMatch(CONCERN, raw) || anyMatch(CONCERN, n)) return 'refused'
  if (isNegatedText(text)) {
    return FIRST_PERSON.test(` ${n} `) || FIRST_PERSON_VERB.test(n) ? 'refused' : 'negated'
  }
  if (anyMatch(QUOTED, raw) || anyMatch(QUOTED, n)) return 'quoted'
  if (RULES_2_1.reportFrame && anyMatch(REPORT_FRAME, ` ${n} `) && !anyMatch(DIRECT_REQUEST, ` ${n} `)) return 'quoted'
  if (next && anyMatch(CARRY_NEGATION, normalise(next))) return 'negated'
  return 'positive'
}
