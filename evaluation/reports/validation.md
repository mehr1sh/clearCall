# Evaluation report: validation set

Generated 2026-11-30T11:43:15.034Z by `npx tsx scripts/evaluate.ts report --set validation` from stored pipeline results.

> Dev validation set: used for tuning thresholds and policy. Not a holdout.

> Synthetic MMS-TTS speech from scripts written for ClearCall (telephone-sim entries are a synthetic FFmpeg channel simulation, not real calls). Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 32 (16 scam, 16 legitimate).

## Call level

- **High-risk false-positive rate** 6.3% (1/16; 95% CI 1.1%–28.3%) (legitimate calls rated High)
- **High-risk scam recall** 81.3% (13/16; 95% CI 57.0%–93.4%) (scams rated High)

**Any warning (caution or high)**: TP=16 FP=2 TN=14 FN=0 (n=32)
- precision 88.9% (16/18; 95% CI 67.2%–96.9%)
- recall 100.0% (16/16; 95% CI 80.6%–100.0%)
- F1 94.1%
- false-positive call rate 12.5% (2/16; 95% CI 3.5%–36.0%)
- false-negative call rate 0.0% (0/16; 95% CI 0.0%–19.4%)
- false warnings: legit_en_bank_transaction_l05, legit_hinglish_otp_received_not_shared_l09

**High risk only**: TP=13 FP=1 TN=15 FN=3 (n=32)
- precision 92.9% (13/14; 95% CI 68.5%–98.7%)
- recall 81.3% (13/16; 95% CI 57.0%–93.4%)
- F1 86.7%
- false-positive call rate 6.3% (1/16; 95% CI 1.1%–28.3%)
- false-negative call rate 18.8% (3/16; 95% CI 6.6%–43.0%)
- missed: scam_en_otp_theft_s03, scam_hinglish_remote_access_s05, scam_en_refund_remote_access_s11
- false warnings: legit_hinglish_otp_received_not_shared_l09

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate | High recall | High FP rate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| en | 12 | 7 | 1 | 4 | 0 | 87.5% (7/8; 95% CI 52.9%–97.8%) | 100.0% (7/7; 95% CI 64.6%–100.0%) | 20.0% (1/5; 95% CI 3.6%–62.4%) | 0.0% (0/7; 95% CI 0.0%–35.4%) | 71.4% (5/7; 95% CI 35.9%–91.8%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |
| hi | 10 | 5 | 0 | 5 | 0 | 100.0% (5/5; 95% CI 56.6%–100.0%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 0.0% (0/5; 95% CI 0.0%–43.4%) | 0.0% (0/5; 95% CI 0.0%–43.4%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |
| hinglish | 10 | 4 | 1 | 5 | 0 | 80.0% (4/5; 95% CI 37.6%–96.4%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 16.7% (1/6; 95% CI 3.0%–56.4%) | 0.0% (0/4; 95% CI 0.0%–49.0%) | 75.0% (3/4; 95% CI 30.1%–95.4%) | 16.7% (1/6; 95% CI 3.0%–56.4%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| bank_impersonation | 2 | 2 | 0 | 0 |
| card_blocked_cvv | 2 | 2 | 0 | 0 |
| government_threat_payment | 2 | 2 | 0 | 0 |
| legitimate | 16 | 1 | 1 | 14 |
| otp_theft | 2 | 1 | 1 | 0 |
| refund_remote_access | 2 | 1 | 1 | 0 |
| remote_access | 2 | 1 | 1 | 0 |
| suspicious_transfer | 2 | 2 | 0 | 0 |
| threat_urgent_compliance | 2 | 2 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 32.

- event recall 31.4% (27/86; 95% CI 22.6%–41.8%)
- event precision 65.9% (27/41; 95% CI 50.5%–78.4%) (41 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 33.3% (6/18; 95% CI 16.3%–56.3%) | 50.0% (6/12; 95% CI 25.4%–74.6%) |
| threat | 33.3% (6/18; 95% CI 16.3%–56.3%) | 100.0% (6/6; 95% CI 61.0%–100.0%) |
| urgency | 27.8% (5/18; 95% CI 12.5%–50.9%) | 62.5% (5/8; 95% CI 30.6%–86.3%) |
| isolation | 0.0% (0/4; 95% CI 0.0%–49.0%) | 0.0% (0/2; 95% CI 0.0%–65.8%) |
| credential | 33.3% (4/12; 95% CI 13.8%–60.9%) | 80.0% (4/5; 95% CI 37.6%–96.4%) |
| payment | 44.4% (4/9; 95% CI 18.9%–73.3%) | 66.7% (4/6; 95% CI 30.0%–90.3%) |
| remoteAccess | 33.3% (2/6; 95% CI 9.7%–70.0%) | 100.0% (2/2; 95% CI 34.2%–100.0%) |
| link | 0.0% (0/1; 95% CI 0.0%–79.3%) | n/a (0/0; 95% CI n/a–n/a) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 |
| impersonation | 11 | 6 | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| threat | 9 | 2 | 6 | 1 | 0 | 0 | 0 | 0 | 0 |
| urgency | 8 | 3 | 4 | 5 | 1 | 1 | 1 | 0 | 0 |
| isolation | 3 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |
| credential | 6 | 0 | 0 | 2 | 0 | 4 | 0 | 0 | 0 |
| payment | 4 | 0 | 0 | 1 | 0 | 0 | 4 | 0 | 0 |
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

32 recordings, 757 s audio, 67 s wall (RTF 0.09). Stage totals: preparing 15.6 s, transcribing 21.9 s, understanding 22.0 s, evaluating 0.1 s. Timings depend on what else used the GPU.
