# Test results: ClearCall v2.1

Measured on 2026-11-30 on an RTX 4060 Laptop GPU (8 GB), 24 CPU threads and 30 GB RAM.
- **Code under test:** branch `refine/finishing-touches`, commit `e105a3f`.
- **Configuration:** risk policy 2.1.0, Yama question schema 2.0, contract 2.0.0, config hash `eeb74335…`.
- **Data:** all speech is **synthetic** (TTS). None of these numbers is evidence of real-world fraud-prevention performance.
- **Earlier results:** [v2](evaluation/reports/v2-TEST_RESULTS.md) and [v1](evaluation/reports/v1-TEST_RESULTS.md).

## 1. Summary

| Question | Answer |
|---|---|
| Were models or weights changed? | **No.** SraVaani 1.0, Yama Indic (schema 2.0 wording unchanged) and pyannote Community-1 are untouched; no training or new model. |
| Do the known errors have documented root causes? | **Yes.** All 5 dev-test false warnings, the 2 open validation false warnings and the 2 English regression scams: [evaluation/diagnostics/ROOT_CAUSES.md](evaluation/diagnostics/ROOT_CAUSES.md). |
| Did false alarms fall on **new, independent** data? | **Yes, modestly.** On the clean holdout-2.1 calls, legitimate calls with any warning went from 5/12 (policy 2.0) to 2/12 (policy 2.1), with scam detection unchanged (11/12). No legitimate call was rated High under either policy. 12 calls per side is a small sample. |
| Is audible spoken output verified? | **No.** This machine has no speech voice (Chromium reports 0 voices). The no-voice fallback was verified end to end in a real browser; audible output needs the manual check in [docs/SPEECH_VERIFICATION.md](docs/SPEECH_VERIFICATION.md). |
| Does Docker CPU still work? | **Yes**, rebuilt from this commit and run end to end. GPU Docker is still not tested (no NVIDIA Container Toolkit). |

## 2. Dataset splits

| Set | Recordings | Status | Used for |
|---|---|---|---|
| regression | 32 (24 scam, 8 legit) | exposed | regression; inspected since v1 |
| validation | 32 (16 / 16) | exposed | v2 calibration and v2.1 diagnosis |
| dev-test | 28 (14 / 14) | **exposed** (it was the v2 "test" split) | v2.1 diagnosis; no longer a test set |
| **holdout-2.1** | 36 = 24 calls (12 / 12) + 12 telephone-simulated copies | run **once**, on frozen commit `e105a3f`, after all changes | the v2.1 measurement below |
| holdout-next | 36 = 24 + 12 | **untouched**; scripts committed, never run or read | the next release |

The two holdouts were written fresh by the evaluation agent. The detection work had no access to them.

**Limitations of all splits:**
- All voices come from the same two MMS-TTS models.
- The telephone variants are an FFmpeg simulation (300–3400 Hz band-pass, 8 kHz, μ-law round trip). They share script text with their clean versions, so they are not independent calls.
- No recordings of consenting human speakers were collected in this iteration.

Licences are in [DATASET_ATTRIBUTION.md](DATASET_ATTRIBUTION.md); method and leakage rules are in [evaluation/README.md](evaluation/README.md).

## 3. Detection: holdout-2.1 (independent)

**Live run** on all 36 entries (`evaluation/reports/holdout-2.1.md`):

| | Result |
|---|---|
| Scams flagged (any warning) | 17/18 (94.4 %, CI 74.2–99.0 %) |
| Scams rated High | 16/18 (88.9 %, CI 67.2–96.9 %) |
| Legitimate calls with any warning | 3/18 (16.7 %, CI 5.8–39.2 %), all at Caution |
| Legitimate calls rated **High** | **0/18** (CI 0.0–17.6 %) |
| Precision (any warning) | 17/20 |
| Event recall / precision | 26/88 (29.5 %) / 26/46 (56.5 %) |

**Policy 2.0 vs 2.1 on the same stored model outputs.** The 2.0 engine is from commit `0d8d86b`; the results were re-scored offline.

| | 2.0, clean (24) | 2.1, clean (24) | 2.0, telephone-sim (12) | 2.1, telephone-sim (12) |
|---|---|---|---|---|
| Scams flagged | 11/12 | 11/12 | 6/6 | 6/6 |
| Scams High | 10/12 | 10/12 | 6/6 | 6/6 |
| Legit any warning | 5/12 | **2/12** | 2/6 | **1/6** |
| Legit High | 0/12 | 0/12 | 0/6 | 0/6 |

By language (all 36 entries, any warning; 12 recordings per language, of which 6 are legitimate, so each rate rests on very few calls):

| Language | Scams flagged | Legit with a warning | Scams High | Legit High |
|---|---|---|---|---|
| Hindi | 6/6 | 2/6 | 6/6 | 0/6 |
| Hinglish | 5/6 | 1/6 | 5/6 | 0/6 |
| English | 6/6 | 0/6 | 5/6 | 0/6 |

**Remaining errors on holdout-2.1:**
- **Missed scam:** `h21_scam_hinglish_courier_08` (digital arrest). No category reached the evidence rules.
- **Scam rated only Caution:** `h21_scam_en_bill_12` (payment alone; rule 8 caps an unverified payment without coercion or impersonation at Caution).
- **False Cautions:** `h21_legit_hi_otp_self_15` (and its telephone copy) and `h21_legit_hinglish_split_18`.

These were not investigated or tuned on, because the holdout is now spent. They go into the next release's diagnosis.

**Weak point, event-level detection.** Credential (9/11) and payment (5/8) events are found well. Urgency (1/21), threat (2/16) and impersonation (4/18) are rarely announced at the right turn. Calls are usually caught through their unsafe request, not their pressure tactics.

## 4. Detection on exposed sets (development numbers only)

The 2.1 rules were written while looking at these cases. A perfect score here shows that the fixes work on the cases they target, not that they generalise.

| Set | Scams flagged | Scams High | Legit any warning | Legit High |
|---|---|---|---|---|
| regression | 24/24 (2.0: 22/24) | 19/24 (17/24) | 0/8 (0/8) | 0/8 (0/8) |
| validation | 16/16 (16/16) | 13/16 (13/16) | 0/16 (2/16) | 0/16 (1/16) |
| dev-test | 14/14 (14/14) | 11/14 (11/14) | 0/14 (5/14) | 0/14 (3/14) |

These are live-pipeline runs on commit `e105a3f`. They match the offline re-scoring exactly.

## 5. Root causes and fixes

Full evidence chains are in [evaluation/diagnostics/ROOT_CAUSES.md](evaluation/diagnostics/ROOT_CAUSES.md). Per-case local records, with hash, transcript, scores, intents, evidence, thresholds and warnings, are in gitignored `datasets/eval/diagnostics/`.

Cause codes: A = ASR, B = Yama classification, C = speaker attribution, D = negation/quotation, E = evidence accumulation, F = threshold.

| Case | Cause | 2.1 rule (general, tested on other sentences) |
|---|---|---|
| `legit_en_rent_l02`, `legit_en_bank_transaction_l05` | B + C: the payer's own "I will transfer…" read as a transfer request; roles unknown | 11, self-action: the speaker doing the act themself is not a request to the listener |
| `legit_hi_insurance_premium_l04` | B + C + E: "company website" read as a suspicious link, which released the held agent claim | 14, official channel: paying via the payee's own website/app/branch is not payment or link evidence. Caller-sent links and caller-given UPI IDs stay suspicious, so "official" is not proof. Also 16, link anchor: link evidence needs a link/website/app/message mention |
| `legit_hi_upi_failure_l06` | B + E: one lone "urgency" ("अभी") in a call that encourages verification | 18: a lone urgency or isolation signal is held while verification is encouraged |
| `legit_hi_official_verification_l08` | B + E + C: "hang up and call the number on your card" read as demanding compliance | 15, verification advice: never urgency, isolation or link ("don't hang up" excluded) |
| `legit_hi_otp_refusal_report_l10` | A + D: ASR "मान" for "माँग" broke the reported-speech pattern | verb-independent reporting frame ("वो … रहा था", "I got a call"); a direct request in the same sentence stays positive |
| `legit_hinglish_otp_received_not_shared_l09` | B: "an OTP will have arrived" read as a disclosure request | 17, OTP arrival without a disclosure verb is not credential evidence ("…आया होगा, वो बता दीजिए" stays High) |
| `en_identity_theft_00001`, `en_investment_00002` (missed) | B + F: Yama's choice and yes/no answers disagreed below the 0.85 agreement threshold | 12, identity-data request after an institutional claim; 13, payment details handed over with a payment-request intent. Thresholds unchanged. `en_investment_00002` is recovered only at Caution |

- **v1 premise corrected:** the stored v1 results rate both English scams `none`. They were flagged only by v2 *before* the calibration in v2.
- **Ablation:** each rule changes only its target cases on the exposed sets (`evaluation/diagnostics/ablate.ts`).
- **Unchanged:** no threshold, Yama wording or model changed.
- **Diarization finding:** it assigned no roles in any diagnosed case and often merged both synthetic voices. The 2.1 rules therefore work from the sentence itself, not from speaker roles.

## 6. Speech recognition (unchanged)

holdout-2.1, all 36 entries, including the telephone simulation:

| Language | WER | CER |
|---|---|---|
| Hindi | 13.2 % (90/684 words) | 4.7 % (114/2414 chars) |
| Hinglish | 19.3 % (134/693) | 8.0 % (208/2613) |
| English | 19.3 % (142/737) | 8.0 % (244/3066) |

No other language has reference recordings.

## 7. Spoken warnings

Automated tests use a mocked speech engine and media player. They check logic only and do **not** count as audible verification. The mocked cases are:
- voices that load asynchronously;
- exact-locale and base-language fallback;
- no voice;
- speech error;
- speech that never starts (timeout);
- user pause during a warning;
- session ended during a warning;
- no resume after a manual pause;
- duplicate delivery;
- page hidden;
- language change.

**Real browser, real backend and models, real Chromium speech engine (no stub)** at 390×844, sample `hinglish_bank_00001`:
1. The warning appears at 18.80 s and the recording pauses.
2. The voice check finds no voice for en-IN.
3. After about 2.5 s the card says "A spoken voice for this language is not installed on this device, so the message is shown on screen", and playback resumes (19.31 s at +3 s).
4. A user pause keeps the recording paused.
5. System status shows "Voice not installed. Warnings will be shown as text only."

**Audible speech: unverified.** This machine has no espeak-ng or speech-dispatcher, and Chromium reports 0 voices. To verify, follow [docs/SPEECH_VERIFICATION.md](docs/SPEECH_VERIFICATION.md) on desktop Chrome (Windows/macOS) or Android Chrome.

## 8. UI, layout and diagnostics

**Layout:** Playwright, 36 cases, run on the integrated code, 0 problems:
- 360×800, 375×812, 390×844 and 430×932, each in English, Hindi, Tamil and Malayalam, at normal and Extra Large text;
- 1280×800 desktop phone frame in all four languages, plus Tamil at Extra Large.

**Checks:**
- horizontal overflow and clipped text;
- overlapping controls and touch targets ≥ 48 px;
- the bottom bar covering the last content or the warning;
- label or path leaks on the sample list and status screen.

Animations are disabled for determinism.

**Real backend:**
- The sample list reveals no labels; samples are "Sample call N · language" with neutral file names.
- Sample preview loads (64.7 s).
- The ordinary call `legit_hinglish_upi_help` ends with no warning and "No strong suspicious evidence".
- 0 px horizontal overflow and no page errors.

**System status** (Settings → About ClearCall → System status) shows live `/api/health` values: service connected, SraVaani and Yama loaded, speaker separation available on cuda, processing device, audio converter, active analyses, browser voice and app state. It showed no tokens, paths or transcripts (checked).

## 9. Session cleanup and privacy

`server/cleanup.test.ts` has 10 tests, all passing; the procedure is in [docs/PRIVACY_CHECKS.md](docs/PRIVACY_CHECKS.md). It covers:
- delete, including page-close style and `?token=` deletes;
- a wrong token;
- **cancel during processing:** no files remain, the directory is not recreated, and since this release **no further model call** is made, because deleting a session aborts its in-flight requests;
- idle-TTL expiry;
- a live session not being reaped;
- the startup wipe and shutdown;
- an invalid upload;
- no transcript words or audio bytes in logs.

Not tested: the 60 s reaper interval, and a real browser delivering the page-close request.

## 10. Performance

| Setup | 1-minute call | Notes |
|---|---|---|
| Native GPU, diarization on | 3.7 s (two runs) | ASR + diarization 1.7 s, Yama 1.3 s |
| Docker CPU (no diarization) | 37.8 s | Yama 34.6 s on CPU |

The holdout run processed 897 s of audio in 59 s wall time (RTF 0.07). Peak VRAM with all three models was measured in v2 at 6.3 GB of 8 GB; the models and memory use are unchanged.

## 11. Automated tests

| Suite | Before (v2) | Now |
|---|---|---|
| Vitest | 249 passed (12 files) | **358 passed, 0 failed (20 files)** |
| pytest `asr/` and `intelligence/` (real models on CUDA) | 32 passed | **32 passed** |
| `tsc -b` | clean | clean |
| `oxlint` | 0 errors | 0 errors (14 warnings, style rules) |

New coverage:
- **Detection:** all diagnosed cases, official-website payment, OTP and UPI PIN requests, refusals, negation, quoted speech, unknown role, duplicates, escalation; plus 8 cases against the live Yama service.
- **Speech:** the mocked cases listed in §7.
- **Session cleanup:** the cases listed in §9.
- **Sample listing:** no label leak, and the preview endpoint.
- **UI:** v2.1 behaviour.

## 12. Not tested

- Real phone-call audio and real human speakers.
- Audible speech output.
- GPU Docker.
- Languages other than Hindi, Hinglish and English.
- Diarization roles on real two-person calls.
