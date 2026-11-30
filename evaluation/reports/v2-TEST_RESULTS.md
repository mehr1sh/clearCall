# Test results: ClearCall v2

Measured on 2026-11-30 on an RTX 4060 Laptop GPU (8 GB), 24 CPU threads and 30 GB RAM. All speech is **synthetic** (TTS). None of these numbers is evidence of real-world fraud-prevention performance. The v1 results are kept in [evaluation/reports/v1-TEST_RESULTS.md](evaluation/reports/v1-TEST_RESULTS.md).

## 1. Summary

| Question | Answer |
|---|---|
| Are the three known Hindi/Hinglish false positives fixed? | **Yes.** `legit_hi_family_fees`, `legit_hinglish_delivery` and `legit_hinglish_upi_help` get no warning on the live pipeline. |
| Did false alarms fall on fresh, held-out data? | **Partly.** On the untouched test split, legitimate calls with a **High** warning fell from 6/14 to 3/14. Legitimate calls with **any** warning fell only from 6/14 to 5/14. The intervals overlap. |
| Did scam detection hold? | **Yes.** Every test scam still gets a warning (14/14 in both v1 and v2), and 11/14 are High in both. |
| Did transcription change? | **No.** SraVaani and its preprocessing are unchanged, because no variant measurably helped (§5). |
| Is speaker attribution available? | Optional. pyannote Community-1 works; word-level speaker accuracy is 73–79 % on synthetic two-voice calls. Roles stay `unknown` unless a user or dataset annotation sets them. |

## 2. Evaluation sets and method

| Set | Recordings | Role | Notes |
|---|---|---|---|
| regression | 32 (24 scam, 8 legit) | development and regression | All 32 were inspected during v1 and v2 development, so this is **not** a holdout. |
| validation | 32 (16 / 16) | calibration | Written fresh for v2 (script groups L/S odd numbers). The only data used to tune v2 thresholds and rules. |
| test | 28 (14 / 14) | held-out | Even-numbered script groups, never used for tuning. |

- **Data and leakage:** sets are split by script group with no shared script, seed or group; details in [evaluation/README.md](evaluation/README.md) and [evaluation/DATASET_AUDIT.md](evaluation/DATASET_AUDIT.md). The new calls use the same two MMS-TTS voice models as the regression legitimate calls, so voice identity is shared across splits.
- **Runs:** the commands are `npx tsx scripts/evaluate.ts run --set <set>` then `report --set <set>`. Reports are in [evaluation/reports/](evaluation/reports/).
- **v1 baseline:** the v1 pipeline (commit `4ff5c23`, unchanged) was run on the same validation and test recordings; see [baseline-v1-validation.md](evaluation/reports/baseline-v1-validation.md) and [baseline-v1-test.md](evaluation/reports/baseline-v1-test.md).
- **Test split runs:** the test split was run with the frozen v2 code (commit `2444617`) once for the result. It was then run a second time with identical code, because I accidentally overwrote the raw result files while saving the baseline. The second run reproduced the first report exactly (timings aside). Nothing was changed between or after the two runs.

## 3. Detection (call level)

"Flagged" means any warning (caution or high). Intervals are Wilson 95 %.

### Held-out test split (14 scam, 14 legitimate)

| | v1 | v2 |
|---|---|---|
| Scams flagged | 14/14 | 14/14 (CI 78.5–100 %) |
| Scams at High | 11/14 | 11/14 |
| Legitimate calls with any warning | 6/14 (42.9 %) | **5/14 (35.7 %, CI 16.3–61.2 %)** |
| Legitimate calls with a High warning | 6/14 (42.9 %) | **3/14 (21.4 %, CI 7.6–47.6 %)** |
| Precision (any warning) | 70.0 % | 73.7 % (14/19) |
| Event recall / precision | 36.7 % / 55.8 % | 38.0 % / 58.8 % |

By language (legitimate calls with any warning, v1 → v2):

| Language | v1 | v2 |
|---|---|---|
| Hindi | 3/5 | 4/5 |
| Hinglish | 2/3 | 0/3 |
| English | 1/6 | 1/6 |

The v2 false warnings on the test split, reported as found and not tuned:

- `legit_hi_insurance_premium_l04` (High): Yama labels "वेबसाइट से सीधे भर दीजिए" ("pay directly on the website") as a suspicious link at 0.91, and the insurance agent's introduction as an institutional claim.
- `legit_hi_official_verification_l08` (High): a customer-service introduction plus a model "urgency" label on the agent *advising* the customer to hang up and call back.
- `legit_hi_otp_refusal_report_l10` (High): a sister reports that someone asked for her OTP. ASR heard "ओटीपी मान रहा था" instead of "मांग रहा था", so the quotation rule did not fire.
- `legit_en_rent_l02` (caution, payment): "I will transfer it to your usual account on the fourth".
- `legit_hi_upi_failure_l06` (caution, urgency): "अभी नकद दे देना" ("just give cash now").

**Conclusion:** v2 makes fewer High false alarms on fresh data, but Hindi conversations about paying through official channels still trigger warnings. The sample is too small to claim more than a modest improvement.

### Validation split (used for calibration, so optimistic)

| | v1 | v2 |
|---|---|---|
| Scams flagged | 15/16 | 16/16 |
| Scams at High | 13/16 | 13/16 |
| Legitimate calls with any warning | 6/16 | 2/16 |
| Legitimate calls with a High warning | 6/16 | 1/16 |

### Regression set (inspected during development)

v2 gives no warning on any of the 8 legitimate calls (v1: 3/8). It flags 22/24 scams (v1: 21/24), 17 at High. It misses `en_identity_theft_00001` and `en_investment_00002`. Both were flagged before the agreement-threshold calibration (§4); that is the cost of fewer false alarms.

## 4. Calibration and policy changes (validation split only)

Policy `2.0.0` (`src/engine/policy.ts`) keeps the v1 scoring (`detect.ts levelFor`) and gates what may create evidence:

- **Payment** evidence needs a suspicious `requested_action` (`unverified_transfer_request` or `payment_approval_request`). Routine payment, routine service payment, payment status/refund and known-beneficiary payment contribute nothing.
- **Negation layer:** a deterministic negation/quotation/refusal layer (`src/engine/polarity.ts`) decides whether the current speaker is making the request. Only positive evidence counts.
- **Speaker roles:** evidence from a speaker with role `recipient` never counts as a caller request.
- **Identity claims:** an identity claim alone is held back until another tactic appears.
- **Payment level:** an unverified payment alone is capped at Caution.
- **Duplicates:** repeated evidence never re-announces a warning.

| Threshold | Baseline | v2 | How it was chosen |
|---|---|---|---|
| strong (model-only evidence) | 0.85 | 0.85 | Swept 0.80 / 0.85 / 0.90 on validation. 0.80 added a false warning; 0.90 lost 2 scams. |
| support (keyword confirmation) | 0.50 | 0.50 | unchanged |
| refusal | 0.60 | 0.60 | unchanged |
| intent (minimum choice probability) | none | 0.50 | equal to `support` |
| **agreement** (yes/no score when the segment's choice answer names the category) | 0.50 (implicit) | **0.85** | Swept 0.5–0.9: legitimate false warnings 7 → 2 of 16 with recall unchanged (16/16). The value equals the baseline `strong`. |
| per-category (credential, remote access, transfer, link, threat, urgency, isolation, impersonation, verification discouragement) | — | all 0.85 | **Not separately calibrated.** 16 validation examples per class is too few; kept at the baseline as required. |

Three negation bugs found on validation were fixed. Each has a regression test in `src/engine/polarity.test.ts` and `src/engine/fusion.test.ts`:

1. **Hindi verb-stem prefixes:** "नहीं आप देखें" was read as "won't give" (दे-खें).
2. **Over-wide English scope:** "I did not use it … tell me the three digits" cancelled the request.
3. **Conditional threats and pressure:** "if you do not share it, the card is cancelled" was read as a negation, and a negation cancelled pressure tactics phrased as prohibitions ("किसी से नहीं बात करें").

**Known residual (validation):** `legit_hinglish_otp_received_not_shared_l09`. A son says an OTP must have reached his mother's phone, and Yama scores that as a credential request at 0.94. I did not special-case it.

## 5. Speech recognition (SraVaani, unchanged)

WER and CER on the full transcript against reference turns (NFC, lower case, punctuation removed; CER without spaces):

| Language | Regression (8 calls) | Validation (32) | Test (28) |
|---|---|---|---|
| Hindi | 13.9 % / 7.1 % (166 words) | 9.4 % / 3.6 % (531) | 11.2 % / 3.9 % (526) |
| Hinglish | 15.0 % / 9.8 % (100) | 17.3 % / 7.5 % (497) | 15.6 % / 7.5 % (423) |
| English | 13.8 % / 6.6 % (160) | 17.2 % / 7.8 % (779) | 16.3 % / 6.9 % (683) |

- **Languages:** only Hindi, Hinglish and English were tested. There are no reference recordings for Tamil, Telugu, Bengali, Marathi, Kannada or Malayalam, so no scores are given for them.
- **Preprocessing variants:** 9 variants and 4 degradations were benchmarked ([evaluation/ASR_REPORT.md](evaluation/ASR_REPORT.md)). Chunk overlap and energy VAD made WER worse; chunk length trades Hindi against Hinglish; gentle RMS gain was within noise. The baseline (loudnorm, 30 s chunks, no overlap) was kept.
- **Degradations:** 10 dB noise raises WER to about 19–24 %, and the telephone band to about 15–21 % (Hindi). A speaker 20 dB quieter causes no measurable loss, because loudnorm compensates.
- **Chunk boundaries:** a real 187 s file (7 chunks) showed no word repeated across a chunk cut. Insertions and deletions were within 5 % and 8 %.
- **Domain terms (synthetic TTS):** 9/14 recognised in Hindi and 4/14 in English. Misses include AnyDesk→एनीगेस्क and UPI→"a pie". The English rate mostly reflects TTS mispronouncing spelled-out acronyms.

## 6. Speaker diarization (pyannote Community-1, optional)

| | Regression legit (8) | Validation (32) | Test (28) |
|---|---|---|---|
| Word speaker-assignment accuracy | 70.7 % | 79.3 % | 73.4 % |
| Unknown attribution rate | 3.3 % | 3.2 % | 3.5 % |
| Frame DER (no collar) | 38.8 % | 32.0 % | 39.1 % |

- **Synthetic voices:** the second voice in these calls is a pitch-shifted copy of the same TTS voice, which is hard for diarization. Real calls may do better or worse; this was not measured.
- **Effect on risk:** diarization does not change risk decisions unless a role is set. Speakers are shown as "Speaker 1 / 2". Role mapping comes only from the user (`POST /api/sessions/:id/speakers`) or a dataset annotation.
- **When it fails:** the analysis continues with `diarization.status` `skipped`, `unavailable` or `failed`. All three paths are tested.
- **Device:** GPU real-time factor 0.026–0.034, and CPU about 8 times slower ([diarization/BENCHMARK.md](diarization/BENCHMARK.md)).

## 7. Performance

GPU timings are wall time through the real API with all three models on CUDA. Diarization was on except where noted.

| Recording | v2 with diarization | v2 without diarization |
|---|---|---|
| 1 minute | 5.3–5.9 s | 3.8 s |
| 30 minutes (limits raised for this test; the app allows 5 minutes) | 153 s | 98 s |
| Test split, 704 s total | 60 s (RTF 0.09) | — (v1: 30 s, RTF 0.04) |

**Where the time goes:**
- Diarization adds about 1.9 s per minute.
- The four Yama choice questions make the understanding stage about 2.5 times slower than v1 (21.2 s vs 8.4 s over the test split).
- FFmpeg with loudnorm (unchanged from v1) takes about 1.5 s per minute.

**Memory:**
- Peak device VRAM with all three models is **6,325 MiB** of 8,188 MiB.
- Torch peak in the main model service is 3,593 MB.
- pyannote allocates about 1.6 GB; the rest is CUDA contexts.

**CPU fallback:**

| Setup | 1-minute call | Breakdown |
|---|---|---|
| Native, all three models on CPU | 78 s | Yama 53 s, ASR + diarization 23 s |
| Docker, CPU, no diarization | 38 s | Yama 35 s |

**GPU Docker:** not tested, because the NVIDIA Container Toolkit is not installed here.

## 8. Automated tests

| Suite | Result |
|---|---|
| Vitest (whole repo, 12 files) | 249 passed, 0 failed |
| pytest `asr/` and `intelligence/` (real SraVaani and Yama on CUDA) | 32 passed, 0 failed |
| `tsc -b` | clean |
| `oxlint` | 0 errors, 3 warnings (React hook style) |

- **API tests:** the new server tests cover the v2 contract validation, diarization skipped/unreachable/failed, speaker alignment, and user role selection. One case shows the same "tell me the OTP" giving High when its speaker is marked as caller and no credential warning when marked as recipient.
- **Real-model tests:** the Yama tests cover the three former false positives, the spec 5.6 negation/quotation sentences, direct OTP/PIN/AnyDesk requests, a UPI transfer request, a bank claim alone, and police threat plus impersonation.

## 9. Browser tests (Chromium via Playwright)

- **Layout:** 26 cases: 360×800, 375×812, 390×844 and 430×932 in English, Hindi, Tamil and Malayalam at normal text, plus 360×800 and 390×844 at Extra Large text, plus the 1280×800 desktop frame. They checked horizontal overflow, overlapping controls, header collisions, touch targets ≥ 48 px, clipped text, the bottom bar covering content or the warning, attribution wording and "Jump to current". The final run had 0 problems. One earlier run hit a click timeout on an animating button (flaky test step) and passed on re-run. These runs use a fixture result. The desktop frame is checked only for loading.
- **Real backend** (390×844, `hinglish_bank_00001`, real models): the warning appears at 0:18 and the recording **pauses at 18.80 s**. The en-IN guidance is passed to `speechSynthesis` while paused, and playback **resumes** afterwards (at 20.13 s). Horizontal overflow was 0 px.
- **Spoken audio:** **not verified.** This machine has no speech-synthesis voice or engine (no espeak-ng or speech-dispatcher), so the test used a stub voice that records what would be spoken. Without a voice the app shows "voice not installed" and the text.

## 10. Not tested

- Real phone-call audio and real human speakers.
- Languages other than Hindi, Hinglish and English.
- GPU Docker.
- Actual audible speech output.
- Diarization on real two-person calls with ground truth.
