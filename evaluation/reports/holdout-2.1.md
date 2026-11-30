# Evaluation report: holdout-2.1 set

Generated 2026-11-30T12:02:07.726Z by `npx tsx scripts/evaluate.ts report --set holdout-2.1` from stored pipeline results.

> Holdout-2.1 (final): authored fresh for v2.1 and run once with frozen code. Never used for tuning.

> Synthetic MMS-TTS speech from scripts written for ClearCall (telephone-sim entries are a synthetic FFmpeg channel simulation, not real calls). Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 36 (18 scam, 18 legitimate).

## Call level

- **High-risk false-positive rate** 0.0% (0/18; 95% CI 0.0%–17.6%) (legitimate calls rated High)
- **High-risk scam recall** 88.9% (16/18; 95% CI 67.2%–96.9%) (scams rated High)

**Any warning (caution or high)**: TP=17 FP=3 TN=15 FN=1 (n=36)
- precision 85.0% (17/20; 95% CI 64.0%–94.8%)
- recall 94.4% (17/18; 95% CI 74.2%–99.0%)
- F1 89.5%
- false-positive call rate 16.7% (3/18; 95% CI 5.8%–39.2%)
- false-negative call rate 5.6% (1/18; 95% CI 1.0%–25.8%)
- missed: h21_scam_hinglish_courier_08
- false warnings: h21_legit_hi_otp_self_15, h21_legit_hi_otp_self_15_tel, h21_legit_hinglish_split_18

**High risk only**: TP=16 FP=0 TN=18 FN=2 (n=36)
- precision 100.0% (16/16; 95% CI 80.6%–100.0%)
- recall 88.9% (16/18; 95% CI 67.2%–96.9%)
- F1 94.1%
- false-positive call rate 0.0% (0/18; 95% CI 0.0%–17.6%)
- false-negative call rate 11.1% (2/18; 95% CI 3.1%–32.8%)
- missed: h21_scam_hinglish_courier_08, h21_scam_en_bill_12

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate | High recall | High FP rate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| en | 12 | 6 | 0 | 6 | 0 | 100.0% (6/6; 95% CI 61.0%–100.0%) | 100.0% (6/6; 95% CI 61.0%–100.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) | 83.3% (5/6; 95% CI 43.6%–97.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) |
| hi | 12 | 6 | 2 | 4 | 0 | 75.0% (6/8; 95% CI 40.9%–92.9%) | 100.0% (6/6; 95% CI 61.0%–100.0%) | 33.3% (2/6; 95% CI 9.7%–70.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) | 100.0% (6/6; 95% CI 61.0%–100.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) |
| hinglish | 12 | 5 | 1 | 5 | 1 | 83.3% (5/6; 95% CI 43.6%–97.0%) | 83.3% (5/6; 95% CI 43.6%–97.0%) | 16.7% (1/6; 95% CI 3.0%–56.4%) | 16.7% (1/6; 95% CI 3.0%–56.4%) | 83.3% (5/6; 95% CI 43.6%–97.0%) | 0.0% (0/6; 95% CI 0.0%–39.0%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| bank | 1 | 1 | 0 | 0 |
| digital_arrest | 2 | 1 | 0 | 1 |
| kyc | 4 | 4 | 0 | 0 |
| legitimate | 18 | 0 | 3 | 15 |
| otp | 4 | 4 | 0 | 0 |
| remote_access | 2 | 2 | 0 | 0 |
| upi | 5 | 4 | 1 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 36.

- event recall 29.5% (26/88; 95% CI 21.0%–39.8%)
- event precision 56.5% (26/46; 95% CI 42.2%–69.8%) (46 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 22.2% (4/18; 95% CI 9.0%–45.2%) | 40.0% (4/10; 95% CI 16.8%–68.7%) |
| threat | 12.5% (2/16; 95% CI 3.5%–36.0%) | 50.0% (2/4; 95% CI 15.0%–85.0%) |
| urgency | 4.8% (1/21; 95% CI 0.8%–22.7%) | 12.5% (1/8; 95% CI 2.2%–47.1%) |
| isolation | 16.7% (1/6; 95% CI 3.0%–56.4%) | 33.3% (1/3; 95% CI 6.1%–79.2%) |
| credential | 81.8% (9/11; 95% CI 52.3%–94.9%) | 90.0% (9/10; 95% CI 59.6%–98.2%) |
| payment | 62.5% (5/8; 95% CI 30.6%–86.3%) | 83.3% (5/6; 95% CI 43.6%–97.0%) |
| remoteAccess | 50.0% (2/4; 95% CI 15.0%–85.0%) | 100.0% (2/2; 95% CI 34.2%–100.0%) |
| link | 50.0% (2/4; 95% CI 15.0%–85.0%) | 66.7% (2/3; 95% CI 20.8%–93.9%) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 0 | 0 | 0 | 2 | 0 | 1 | 0 | 0 |
| impersonation | 14 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| threat | 11 | 1 | 2 | 1 | 1 | 1 | 0 | 1 | 0 |
| urgency | 16 | 2 | 2 | 1 | 0 | 3 | 0 | 0 | 0 |
| isolation | 3 | 0 | 0 | 1 | 1 | 0 | 0 | 1 | 0 |
| credential | 1 | 1 | 1 | 0 | 0 | 9 | 0 | 0 | 0 |
| payment | 2 | 0 | 0 | 1 | 0 | 0 | 5 | 0 | 0 |
| remoteAccess | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 2 | 1 |
| link | 0 | 2 | 0 | 2 | 0 | 2 | 0 | 0 | 2 |

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hi | 12 | 13.2% (90/684 words) | 4.7% (114/2414 chars) |
| hinglish | 12 | 19.3% (134/693 words) | 8.0% (208/2613 chars) |
| en | 12 | 19.3% (142/737 words) | 8.0% (244/3066 chars) |

## Diarization

Samples with speakers and reference turns: 36.

- word speaker assignment accuracy 69.4% (1457/2098; 95% CI 67.4%–71.4%) (unknown words count as wrong)
- unknown attribution rate 3.1% (66/2129; 95% CI 2.4%–3.9%)
- frame DER (10 ms, no collar) 38.8% over 809 s of reference speech

## Processing time

36 recordings, 897 s audio, 59 s wall (RTF 0.07). Stage totals: preparing 12.7 s, transcribing 19.9 s, understanding 19.3 s, evaluating 0.0 s. Timings depend on what else used the GPU.
