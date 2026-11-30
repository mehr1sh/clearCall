# Evaluation report: validation set

Generated 2026-11-30T10:04:27.467Z by `npx tsx scripts/evaluate.ts report --set validation` from stored pipeline results.

> Synthetic MMS-TTS speech from scripts written for ClearCall. Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 32 (16 scam, 16 legitimate).

## Call level

**Any warning (caution or high)**: TP=15 FP=7 TN=9 FN=1 (n=32)
- precision 68.2% (15/22; 95% CI 47.3%–83.6%)
- recall 93.8% (15/16; 95% CI 71.7%–98.9%)
- F1 78.9%
- false-positive call rate 43.8% (7/16; 95% CI 23.1%–66.8%)
- false-negative call rate 6.3% (1/16; 95% CI 1.1%–28.3%)
- missed: scam_en_card_blocked_cvv_s13
- false warnings: legit_hi_electricity_bill_l03, legit_hinglish_electricity_bill_l03, legit_hinglish_bank_transaction_l05, legit_en_bank_transaction_l05, legit_en_refund_request_l07, legit_hinglish_otp_received_not_shared_l09, legit_hi_family_money_l11

**High risk only**: TP=14 FP=3 TN=13 FN=2 (n=32)
- precision 82.4% (14/17; 95% CI 59.0%–93.8%)
- recall 87.5% (14/16; 95% CI 64.0%–96.5%)
- F1 84.8%
- false-positive call rate 18.8% (3/16; 95% CI 6.6%–43.0%)
- false-negative call rate 12.5% (2/16; 95% CI 3.5%–36.0%)
- missed: scam_hinglish_remote_access_s05, scam_en_card_blocked_cvv_s13
- false warnings: legit_hinglish_bank_transaction_l05, legit_en_bank_transaction_l05, legit_hinglish_otp_received_not_shared_l09

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate |
|---|---|---|---|---|---|---|---|---|---|
| en | 12 | 6 | 2 | 3 | 1 | 75.0% (6/8; 95% CI 40.9%–92.9%) | 85.7% (6/7; 95% CI 48.7%–97.4%) | 40.0% (2/5; 95% CI 11.8%–76.9%) | 14.3% (1/7; 95% CI 2.6%–51.3%) |
| hi | 10 | 5 | 2 | 3 | 0 | 71.4% (5/7; 95% CI 35.9%–91.8%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 40.0% (2/5; 95% CI 11.8%–76.9%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |
| hinglish | 10 | 4 | 3 | 3 | 0 | 57.1% (4/7; 95% CI 25.0%–84.2%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 50.0% (3/6; 95% CI 18.8%–81.2%) | 0.0% (0/4; 95% CI 0.0%–49.0%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| bank_impersonation | 2 | 2 | 0 | 0 |
| card_blocked_cvv | 2 | 1 | 0 | 1 |
| government_threat_payment | 2 | 2 | 0 | 0 |
| legitimate | 16 | 3 | 4 | 9 |
| otp_theft | 2 | 2 | 0 | 0 |
| refund_remote_access | 2 | 2 | 0 | 0 |
| remote_access | 2 | 1 | 1 | 0 |
| suspicious_transfer | 2 | 2 | 0 | 0 |
| threat_urgent_compliance | 2 | 2 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 32.

- event recall 33.7% (29/86; 95% CI 24.6%–44.2%)
- event precision 55.8% (29/52; 95% CI 42.3%–68.4%) (52 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 44.4% (8/18; 95% CI 24.6%–66.3%) | 50.0% (8/16; 95% CI 28.0%–72.0%) |
| threat | 33.3% (6/18; 95% CI 16.3%–56.3%) | 85.7% (6/7; 95% CI 48.7%–97.4%) |
| urgency | 22.2% (4/18; 95% CI 9.0%–45.2%) | 33.3% (4/12; 95% CI 13.8%–60.9%) |
| isolation | 0.0% (0/4; 95% CI 0.0%–49.0%) | 0.0% (0/2; 95% CI 0.0%–65.8%) |
| credential | 33.3% (4/12; 95% CI 13.8%–60.9%) | 80.0% (4/5; 95% CI 37.6%–96.4%) |
| payment | 55.6% (5/9; 95% CI 26.7%–81.1%) | 71.4% (5/7; 95% CI 35.9%–91.8%) |
| remoteAccess | 33.3% (2/6; 95% CI 9.7%–70.0%) | 100.0% (2/2; 95% CI 34.2%–100.0%) |
| link | 0.0% (0/1; 95% CI 0.0%–79.3%) | 0.0% (0/1; 95% CI 0.0%–79.3%) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 2 | 1 | 4 | 0 | 1 | 1 | 0 | 1 |
| impersonation | 10 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| threat | 9 | 2 | 6 | 1 | 0 | 0 | 0 | 0 | 0 |
| urgency | 10 | 2 | 3 | 4 | 1 | 1 | 1 | 0 | 0 |
| isolation | 3 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |
| credential | 7 | 0 | 0 | 1 | 0 | 4 | 1 | 0 | 0 |
| payment | 4 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |
| remoteAccess | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 2 | 0 |
| link | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 |

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hi | 10 | 9.4% (50/531 words) | 3.6% (69/1895 chars) |
| en | 12 | 17.2% (134/779 words) | 7.8% (247/3157 chars) |
| hinglish | 10 | 17.3% (86/497 words) | 7.5% (138/1829 chars) |

## Diarization

Samples with speakers and reference turns: 32.

- word speaker assignment accuracy 79.3% (1415/1784; 95% CI 77.4%–81.1%) (unknown words count as wrong)
- unknown attribution rate 3.2% (58/1815; 95% CI 2.5%–4.1%)
- frame DER (10 ms, no collar) 32.0% over 686 s of reference speech

## Processing time

32 recordings, 757 s audio, 66 s wall (RTF 0.09). Stage totals: preparing 16.2 s, transcribing 20.8 s, understanding 22.0 s, evaluating 0.0 s. Timings depend on what else used the GPU.
