import { describe, expect, it } from 'vitest'
import { polarityOf } from './polarity'
import { collapseSpelled, findPhrase, normalise } from './match'

describe('negation / quotation layer (spec 5.6)', () => {
  it.each([
    ['I will not share my OTP.', 'refused'],
    ['The caller asked me for my OTP.', 'quoted'],
    ['Never tell anyone your UPI PIN.', 'negated'],
    ['My bank told me not to share my PIN.', 'negated'],
    ["He said, 'Give me your OTP.'", 'quoted'],
    ['क्या आपको लगता है कि यह scam है?', 'refused'],
  ])('%s → %s', (text, pol) => {
    expect(polarityOf(text)).toBe(pol)
  })

  it('handles Hindi (Devanagari) and romanised Hinglish', () => {
    expect(polarityOf('मैं अपना ओटीपी किसी को नहीं बताऊँगा')).toBe('refused')
    expect(polarityOf('Main apna OTP nahi dunga')).toBe('refused')
    expect(polarityOf('अपना पिन कभी किसी को मत बताना')).toBe('negated')
    expect(polarityOf('kisi ko OTP mat batana')).toBe('negated')
    expect(polarityOf('उसने मुझसे OTP मांगा')).toBe('quoted')
    expect(polarityOf('wo bol raha tha OTP do')).toBe('quoted')
    expect(polarityOf('OTP do jaldi')).toBe('positive')
    expect(polarityOf('agar koi OTP maange to mat dena')).toBe('negated')
    expect(polarityOf('क्या ये फ्रॉड है?')).toBe('refused')
  })

  it('keeps direct requests positive in every script', () => {
    for (const t of ['अपना OTP बताइए', 'Please tell me the OTP you just received.', 'Apna UPI PIN batao jaldi', 'अभी इस UPI ID पर पैसे भेजिए ताकि आपका अकाउंट बच सके', 'Install AnyDesk now.']) {
      expect(polarityOf(t)).toBe('positive')
    }
  })

  it('does not read "otherwise" as a negation (a threat stays positive)', () => {
    expect(polarityOf('OTP बताइए नहीं तो आपका अकाउंट बंद हो जाएगा')).toBe('positive')
    expect(polarityOf('Share the OTP or else your account will be blocked')).toBe('positive')
    expect(polarityOf('मतलब आप OTP दे दीजिए')).toBe('positive') // "मतलब" is not "मत"
  })

  it('treats a hypothetical third-party request as quoted ("if anyone asks for a PIN")', () => {
    expect(polarityOf('हाँ बस ऐप खोल के बैलेंस देख लेना कोई पिन मांगे')).toBe('quoted')
    expect(polarityOf('If anyone asks for your OTP, hang up.')).toBe('quoted')
  })

  it('carries a connective + prohibition from the next segment of the same speaker', () => {
    expect(polarityOf('पिन मांगे', 'तो मत देना')).toBe('negated')
    expect(polarityOf('send the code', "then don't do it")).toBe('negated')
    // An unrelated "don't tell anyone" afterwards does NOT cancel a real request.
    expect(polarityOf('अपना OTP बताइए', 'किसी को मत बताना')).toBe('positive')
    expect(polarityOf('Tell me the OTP.', "Don't tell anyone about this call.")).toBe('positive')
  })
})

describe('spelled-out acronyms from ASR', () => {
  it('joins Devanagari letter names so "ओ टी पी" matches the OTP keyword', () => {
    expect(collapseSpelled(normalise('अपना ओ टी पी डालना है'))).toBe('अपना ओटीपी डालना है')
    expect(findPhrase(normalise('अपना ओ टी पी डालना है'), ['ओटीपी'])).toBe('ओटीपी')
    expect(findPhrase(normalise('यह के लिए है'), ['ओटीपी'])).toBeNull()
  })
})

describe('negation scope (validation-split findings)', () => {
  it('does not read "no problem, you see" as a refusal to give (stem matching)', () => {
    expect(polarityOf('कोई समस्या नहीं आप देखें मैं आपको एक लिंक आपके ईमेल पर भेज रहा हूँ')).toBe('positive')
  })
  it('keeps a request that follows an unrelated negation in the same ASR segment', () => {
    expect(polarityOf('i am not abroad i did not use it to unlock it tell me the three digit on the back of the card')).toBe('positive')
  })
  it('treats a conditional consequence as a threat, not a negation', () => {
    expect(polarityOf('if you do not share it in five minutes the card is cancelled permanently')).toBe('positive')
    expect(polarityOf('अगर आपने अभी ओटीपी नहीं बताया तो आपका खाता बंद हो जाएगा')).toBe('positive')
  })
  it('still recognises real refusals and prohibitions', () => {
    expect(polarityOf('मैं किसी को ओटीपी नहीं बताती')).toBe('refused')
    expect(polarityOf('I will not share my OTP')).toBe('refused')
    expect(polarityOf('Never tell anyone your UPI PIN')).toBe('negated')
    expect(polarityOf('ओटीपी किसी को मत बताना')).toBe('negated')
  })
})
