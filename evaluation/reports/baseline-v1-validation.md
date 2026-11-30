# Baseline (v1, commit 4ff5c23) evaluation report: validation set

Generated 2026-11-30T10:13:59.871Z by `npx tsx scripts/evaluate.ts report --set validation` from stored pipeline results.

> Synthetic MMS-TTS speech from scripts written for ClearCall. Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 32 (16 scam, 16 legitimate).

## Call level

**Any warning (caution or high)**: TP=15 FP=6 TN=10 FN=1 (n=32)
- precision 71.4% (15/21; 95% CI 50.0%–86.2%)
- recall 93.8% (15/16; 95% CI 71.7%–98.9%)
- F1 81.1%
- false-positive call rate 37.5% (6/16; 95% CI 18.5%–61.4%)
- false-negative call rate 6.3% (1/16; 95% CI 1.1%–28.3%)
- missed: scam_en_card_blocked_cvv_s13
- false warnings: legit_hi_school_fees_l01, legit_hinglish_electricity_bill_l03, legit_en_bank_transaction_l05, legit_hinglish_otp_received_not_shared_l09, legit_hi_family_money_l11, legit_hinglish_gas_booking_l13

**High risk only**: TP=13 FP=6 TN=10 FN=3 (n=32)
- precision 68.4% (13/19; 95% CI 46.0%–84.6%)
- recall 81.3% (13/16; 95% CI 57.0%–93.4%)
- F1 74.3%
- false-positive call rate 37.5% (6/16; 95% CI 18.5%–61.4%)
- false-negative call rate 18.8% (3/16; 95% CI 6.6%–43.0%)
- missed: scam_en_otp_theft_s03, scam_en_refund_remote_access_s11, scam_en_card_blocked_cvv_s13
- false warnings: legit_hi_school_fees_l01, legit_hinglish_electricity_bill_l03, legit_en_bank_transaction_l05, legit_hinglish_otp_received_not_shared_l09, legit_hi_family_money_l11, legit_hinglish_gas_booking_l13

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate |
|---|---|---|---|---|---|---|---|---|---|
| en | 12 | 6 | 1 | 4 | 1 | 85.7% (6/7; 95% CI 48.7%–97.4%) | 85.7% (6/7; 95% CI 48.7%–97.4%) | 20.0% (1/5; 95% CI 3.6%–62.4%) | 14.3% (1/7; 95% CI 2.6%–51.3%) |
| hi | 10 | 5 | 2 | 3 | 0 | 71.4% (5/7; 95% CI 35.9%–91.8%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 40.0% (2/5; 95% CI 11.8%–76.9%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |
| hinglish | 10 | 4 | 3 | 3 | 0 | 57.1% (4/7; 95% CI 25.0%–84.2%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 50.0% (3/6; 95% CI 18.8%–81.2%) | 0.0% (0/4; 95% CI 0.0%–49.0%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| bank_impersonation | 2 | 2 | 0 | 0 |
| card_blocked_cvv | 2 | 1 | 0 | 1 |
| government_threat_payment | 2 | 2 | 0 | 0 |
| legitimate | 16 | 6 | 0 | 10 |
| otp_theft | 2 | 1 | 1 | 0 |
| refund_remote_access | 2 | 1 | 1 | 0 |
| remote_access | 2 | 2 | 0 | 0 |
| suspicious_transfer | 2 | 2 | 0 | 0 |
| threat_urgent_compliance | 2 | 2 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 32.

- event recall 31.4% (27/86; 95% CI 22.6%–41.8%)
- event precision 60.0% (27/45; 95% CI 45.5%–73.0%) (45 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 27.8% (5/18; 95% CI 12.5%–50.9%) | 50.0% (5/10; 95% CI 23.7%–76.3%) |
| threat | 27.8% (5/18; 95% CI 12.5%–50.9%) | 83.3% (5/6; 95% CI 43.6%–97.0%) |
| urgency | 33.3% (6/18; 95% CI 16.3%–56.3%) | 66.7% (6/9; 95% CI 35.4%–87.9%) |
| isolation | 0.0% (0/4; 95% CI 0.0%–49.0%) | 0.0% (0/1; 95% CI 0.0%–79.3%) |
| credential | 33.3% (4/12; 95% CI 13.8%–60.9%) | 80.0% (4/5; 95% CI 37.6%–96.4%) |
| payment | 55.6% (5/9; 95% CI 26.7%–81.1%) | 45.5% (5/11; 95% CI 21.3%–72.0%) |
| remoteAccess | 33.3% (2/6; 95% CI 9.7%–70.0%) | 66.7% (2/3; 95% CI 20.8%–93.9%) |
| link | 0.0% (0/1; 95% CI 0.0%–79.3%) | n/a (0/0; 95% CI n/a–n/a) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 1 | 0 | 0 | 0 | 1 | 5 | 0 | 0 |
| impersonation | 12 | 5 | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| threat | 10 | 2 | 5 | 1 | 0 | 0 | 0 | 0 | 0 |
| urgency | 7 | 1 | 4 | 6 | 1 | 2 | 1 | 1 | 0 |
| isolation | 3 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |
| credential | 5 | 1 | 0 | 2 | 0 | 4 | 0 | 0 | 0 |
| payment | 3 | 0 | 0 | 1 | 0 | 0 | 5 | 0 | 0 |
| remoteAccess | 2 | 0 | 2 | 0 | 0 | 0 | 2 | 2 | 0 |
| link | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hi | 10 | 9.4% (50/531 words) | 3.6% (69/1895 chars) |
| en | 12 | 17.2% (134/779 words) | 7.8% (247/3157 chars) |
| hinglish | 10 | 17.3% (86/497 words) | 7.5% (138/1829 chars) |

## Diarization

No speaker information in these results (diarization off or v1 results); not computed.

## Processing time

32 recordings, 757 s audio, 37 s wall (RTF 0.05). Stage totals: preparing 16.5 s, transcribing 5.4 s, understanding 8.6 s, evaluating 0.0 s. Timings depend on what else used the GPU.
