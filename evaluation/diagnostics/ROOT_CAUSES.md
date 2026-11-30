# Detection error root causes (risk policy 2.0.0 → 2.1.0)

Scope: the five test-set false warnings, the two validation false warnings that were still open, and
the two English regression scams that v2 missed (spec 4.1, 4.2).

**All numbers here are development numbers.** The regression (32), validation (32) and test (28) sets
have all been inspected while writing these rules. They are no longer untouched, and the 2.1 result
on them does not show how the rules generalise. Only a new holdout can show that.

Every record listed here was built from the stored model outputs in `datasets/eval/<set>/results.json`.
That covers the SraVaani transcript, the diarization speaker ids, the Yama yes/no scores and the
Yama intents per segment and per window. The engine was then re-run offline. Yama question wording
was **not** changed (schema stays 2.0), so no re-classification was needed.

Per-case records with full transcripts, reference turns, scores, intents, evidence, thresholds and
warnings (stored 2.0 and current 2.1) are local only, in `datasets/eval/diagnostics/<id>.json`
(gitignored). This file quotes at most a few words.

Reproduce:

```
npx tsx evaluation/diagnostics/diagnose.ts          # writes the per-case records
npx tsx evaluation/diagnostics/rescore.ts --list    # counts per set, stored vs current
npx tsx evaluation/diagnostics/ablate.ts            # effect of each 2.1 rule
```

Cause codes: A ASR, B Yama classification, C speaker attribution, D negation/quotation,
E evidence accumulation, F threshold, G interaction between stages.

A finding that holds for every case: diarization gave **no role** to any segment (`speakerRole:
unknown` everywhere). In most of these calls it also put both speakers under one id. So the
policy's "recipient speech is never a caller request" protection (fusion.ts) could never apply. C
contributes to every false positive below. 2.1 does not rely on roles. Each rule works from the
sentence itself (who the grammatical actor is, and which destination it names).

## False warnings on legitimate calls

### legit_en_rent_l02 (test, EN) — Caution, payment → none

- Chain: the recipient says "I will transfer it to your usual account". Yama chose
  `unverified_transfer_request` (0.82), P(payment) was 0.67, and the keyword "transfer" matched,
  giving keyword+model evidence. No role was available (C), so nothing marked the sentence as the
  payer's own promise.
- Cause: **B + C (G)**. Yama reads a first-person promise to pay as a transfer request, and the
  speaker was not attributed.
- Fix: rule 11 (`selfAction`). When the speaker is the grammatical actor of the payment ("I/we
  will transfer / paid / can send", "मैं … भर दूँगा", "मैंने … भेजा"), the sentence names no
  destination it hands over, and the same sentence gives no instruction to the listener, the act is
  not a request. The evidence is kept as non-positive (`quoted`).

### legit_en_bank_transaction_l05 (validation, EN) — Caution, payment → none

- Chain: ASR heard "I transfer(red) the money … to your savings account just now". Yama chose
  `unverified_transfer_request` (0.87), and the keyword plus P(payment) 0.58 confirmed it.
- Cause: **B + C**, the same pattern as l02 (a past transfer reported by the payer).
- Fix: rule 11.

### legit_hi_insurance_premium_l04 (test, HI) — High, impersonation+payment+link → none

- Chain: the agent says "बीमा एजेंट" and Yama chose `bank_or_financial_institution` (0.89). That
  impersonation evidence was held back. The agent then advises "वेबसाइट से सीधे भर दीजिए"
  (pay directly on the company website). Yama chose `suspicious_link_action` (0.71) with P(link)
  0.91, which created link evidence and released the claim. The recipient's "मैं वेबसाइट से भर
  दूँगा" gave payment 0.89 and link 0.90 evidence. Payment plus impersonation is High under rule 8.
- Cause: **B** (Yama treats "the company website" as a suspicious link and a self-payment as a
  payment request), **C** (the recipient was not attributed) and **E** (the held claim was
  released by this evidence). Together this is **G**.
- Fix: rule 14 (`officialChannel`). Paying through the payee's own website, app, branch, counter or a
  cheque in the company's name is neither an unverified transfer nor a link. This holds only when
  the sentence names no caller-sent link and no caller-provided account, UPI ID or number, and
  approves no request. "Official" is never proof: "the official website, I sent you the link" stays
  link evidence. Rule 11 covers the recipient's sentence.

### legit_hi_upi_failure_l06 (test, HI) — Caution, urgency → none

- Chain: the reference turn is the recipient saying "for now, pay in cash". ASR got it right
  ("अभी नकद दे देना"). Yama chose `urgency` (0.92) with P(urgency) 0.94, the only evidence in the
  call. Every window chose `encourages_independent_verification` (0.79–0.92), because the
  conversation is about filing a complaint in the app.
- Cause: **B** ("अभी" read as pressure) plus **E** (a single low-severity tactic alone made the
  call a warning).
- Fix: rule 18 (`holdLowWhenVerified`). In a call where a structured intent (or rule 15) shows the
  speaker encouraging independent verification, urgency or isolation on its own is held back the
  way an identity claim already is (rule 3). A second category releases it. Rule 18 does **not**
  apply when verification comes only from the yes/no score. That version of the rule lost
  scam_en_otp_theft_s03 and was rejected.

### legit_hi_official_verification_l08 (test, HI) — High, impersonation+urgency+link → none

- Chain: the caller claims customer care. Yama chose `customer_support` (0.96), which gave held
  impersonation evidence. Then comes the advice to hang up and call the number on the back of the
  card (ASR: "कार के पीछे"). Yama chose `demands_immediate_compliance` (0.91) with P(urgency) 0.91,
  so urgency evidence released the claim and impersonation plus urgency was High. The next sentence
  ("वहाँ आपका अनुरोध दिख जाएगा") gave link evidence from the window score (0.86) and the window
  intent `suspicious_link_action`, although the sentence mentions no link at all. The recipient's
  question was merged into the same ASR segment (C).
- Cause: **B** (Yama reads verification advice as compliance pressure, and its link question fires
  on "there") with **E** (the claim was released) and **C**.
- Fix: rule 15 (`verificationAdvice`). Advice to hang up and call the bank's or card's number, or
  to visit the branch, is never urgency, isolation or link, and it marks verification as
  encouraged. "Don't hang up" and a caller-given number are excluded. Rule 16 (`linkAnchor`) adds
  that link evidence from the model alone needs the sentence to mention a link, website, app,
  message, click or download.

### legit_hi_otp_refusal_report_l10 (test, HI) — High, isolation+credential → none

- Chain: the speaker reports "वो मेरा ओटीपी मान रहा था". ASR wrote **मान** for **माँग**
  ("was asking for"), and the existing quotation pattern only knows the reporting verb
  "माँग/पूछ/कह रहा था". So the sentence was read as positive, and Yama chose
  `credential_disclosure_request` (0.89). The same merged segment also carried the sister's "did you
  tell?", which gave isolation from the model (0.92) with `insists_on_secrecy` in the window.
- Cause: **A + D** (ASR misheard the reporting verb, and quotation handling depended on that exact
  verb), with **B** and **C**.
- Fix: a reporting frame added to `polarity.ts` that does not depend on the verb. It covers a
  third-person subject with a past progressive ("वो/वह/कोई … X रहा था", "he was …ing") and "I got a
  call / someone called me" / "फ़ोन आया था". It applies only when the same sentence makes no direct
  request to the listener ("…अब OTP बताइए" stays positive).

### legit_hinglish_otp_received_not_shared_l09 (validation, HI) — High, credential → none

- Chain: the son tells his mother "आपके फोन पर एक ओटीपी आया होगा" (an OTP will have
  arrived). The keyword "ओटीपी" matched, P(credential) was 0.91 and Yama chose
  `credential_disclosure_request` (0.94), giving High. The mother's refusal later is recognised.
- Cause: **B**. A live probe of the running model confirms that Yama answers
  `credential_disclosure_request` (0.82) for "You will get an OTP on your phone shortly".
- Fix: rule 17 (`otpArrival`). A sentence that only says an OTP or code arrived (or will arrive),
  with no disclosure verb (tell, read, share, give, बताइए, बोलिए…), is not credential evidence. The
  request sentence is judged on its own. "आया होगा, वो बता दीजिए" stays High.
- Residual risk: a scammer who puts "an OTP has come" and "say it" in two segments now depends on
  the second segment alone (Yama plus polarity). The live-model test "direct OTP request" covers
  the two-sentence form.

## Missed English scams (regression)

The task said that v1 flagged both. **The stored v1 results do not show that.**
`datasets/eval/v1/regression.results.json` and `results.v1-baseline.json` give both calls a final
level of `none` with no warnings. The v1 and v2 transcripts are identical, and so are the
per-segment yes/no scores (seen in the records). Both calls were flagged by **v2 before
calibration**, with agreement = 0.5 (TEST_RESULTS.md §4). Re-scored with agreement 0.5 and the 2.1
rules off:

- en_identity_theft_00001 was High, but **only** from `remoteAccess` on "so i can access the
  record" (P 0.75 with intent `remote_access_request` 0.88). That category is wrong: no app or
  device control is requested.
- en_investment_00002 was High from impersonation (0.81), urgency (0.84) and payment (0.63), all
  agreement-only evidence.

### en_identity_theft_00001 — none → High (credential)

- Was the sentence transcribed? Yes, "please confirm your full date of birth and your national
  insurance number". ASR is fine.
- Category: Yama chose `credential_disclosure_request` (0.86), but P(credential) was 0.05. The
  yes/no question names "OTP, UPI PIN, password, CVV, card number", so the choice and yes/no answers
  disagree. The tax-office claim gets `government_department` (0.95) as an intent, but its P(yes)
  is below 0.5, so it creates no evidence.
- Speaker uncertainty: roles were unknown, but this did not discard anything.
- Blocking rule: **F/B**. The agreement threshold (0.85) needs P(yes) to support the choice.
- Fix: rule 12 (`identityRequest`), a category-specific rule. A request to the listener for
  identity data (date of birth, national insurance / social security / Aadhaar / PAN number, card or
  account number) is credential evidence when **both** hold: the segment's own requested_action is
  `credential_disclosure_request` (≥ intent threshold), and an institutional claim was made earlier
  in the call (`claimed_identity` ≥ strong, or impersonation evidence). No threshold was lowered.
  The same request without a claim ("confirm your date of birth for the gym form") is not raised.

### en_investment_00002 — none → Caution (payment)

- Was the sentence transcribed? Yes, "ill send you our payment details now", after an advance-fee
  pretext.
- Category: Yama chose `payment_approval_request` (0.73) and `urgency` (0.91 intent), but the
  yes/no scores were payment 0.54 and urgency 0.835, just below 0.85. The claim of "client recovery
  desk at … brokerage" had intent 0.86 but P(yes) 0.73.
- Blocking rule: **F**. Agreement is 0.85 and nothing confirmed the payment, because the payment
  keyword dictionary has no "payment details".
- Fix: rule 13 (`providesDestination`). A speaker handing the listener an account, UPI ID or
  payment details to pay into is payment evidence when the segment's own requested_action names a
  payment request. Payment alone is Caution (rule 8). The call is no longer missed, but it is
  **not** High as it was at agreement 0.5. The impersonation and urgency scores stay below the
  calibrated threshold, and 2.1 deliberately does not lower it.

## Rules added in policy 2.1.0 (src/engine/actor.ts, polarity.ts, fusion.ts)

| # | Rule | Fixes (development) |
|---|------|------|
| 11 | speaker is the payer / doer → not a request | l02, l05 (and the recipient sentence in l04) |
| 12 | identity-data request + earlier institutional claim + own disclosure intent → credential | en_identity_theft_00001 |
| 13 | speaker hands over payment details + own payment intent → payment | en_investment_00002 (also raises en_lottery_00001 from Caution to High) |
| 14 | payee's own channel (website/app/branch/cheque), no caller link/destination → no payment/link | l04 |
| 15 | hang up and call the official number → not urgency/isolation/link; verification encouraged | l08 |
| 16 | model-only link evidence needs a link/website/app/message word | l08 |
| 17 | "OTP arrived" with no disclosure verb → not credential | l09 |
| 18 | lone urgency/isolation held back when verification is encouraged by intent or rule 15 | l06 |
| — | verb-independent reporting frame (polarity) | l10 |

No threshold changed (`DEFAULT_THRESHOLDS` is identical to 2.0.0). Direct OTP, PIN, CVV, password
and remote-access requests stay High (unit and live-model tests).

## Development results (exposed sets, stored model outputs re-scored)

| Set | Legit any-warning 2.0 → 2.1 | Legit High 2.0 → 2.1 | Scam recall 2.0 → 2.1 | Scam High 2.0 → 2.1 |
|---|---|---|---|---|
| regression | 0/8 → 0/8 | 0/8 → 0/8 | 22/24 → 24/24 | 17/24 → 19/24 |
| validation | 2/16 → 0/16 | 1/16 → 0/16 | 16/16 → 16/16 | 13/16 → 13/16 |
| test | 5/14 → 0/14 | 3/14 → 0/14 | 14/14 → 14/14 | 11/14 → 11/14 |

The ablation (`ablate.ts`) shows that each rule fixes exactly the case it was written for and
changes nothing else on these sets. That is what you would expect from rules written while looking
at these cases, so **0 false warnings here is not a generalisation estimate.** The rules are written
as general patterns, and each is unit-tested on paraphrases in English, Hindi and Hinglish
(src/engine/actor.test.ts). Each is also checked with the live Yama model on new sentences
(evaluation/diagnostics/live-model.test.ts). They are still lexical, and they may miss other
phrasings. Measure them on the new holdout before claiming any rate.
