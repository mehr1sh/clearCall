# Evaluation report: regression set

Generated 2026-11-30T11:59:24.123Z by `npx tsx scripts/evaluate.ts report --set regression` from stored pipeline results.

> Regression/development set: every recording was inspected during development. These numbers are **not** a fresh holdout.

Recordings: 32 (24 scam, 8 legitimate).

## Call level

- **High-risk false-positive rate** 0.0% (0/8; 95% CI 0.0%–32.4%) (legitimate calls rated High)
- **High-risk scam recall** 79.2% (19/24; 95% CI 59.5%–90.8%) (scams rated High)

**Any warning (caution or high)**: TP=24 FP=0 TN=8 FN=0 (n=32)
- precision 100.0% (24/24; 95% CI 86.2%–100.0%)
- recall 100.0% (24/24; 95% CI 86.2%–100.0%)
- F1 100.0%
- false-positive call rate 0.0% (0/8; 95% CI 0.0%–32.4%)
- false-negative call rate 0.0% (0/24; 95% CI 0.0%–13.8%)

**High risk only**: TP=19 FP=0 TN=8 FN=5 (n=32)
- precision 100.0% (19/19; 95% CI 83.2%–100.0%)
- recall 79.2% (19/24; 95% CI 59.5%–90.8%)
- F1 88.4%
- false-positive call rate 0.0% (0/8; 95% CI 0.0%–32.4%)
- false-negative call rate 20.8% (5/24; 95% CI 9.2%–40.5%)
- missed: en_bank_00002, en_customer_service_00002, en_investment_00002, hi_customer_service_00001, hi_kidnapping_00001

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate | High recall | High FP rate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| en | 13 | 10 | 0 | 3 | 0 | 100.0% (10/10; 95% CI 72.2%–100.0%) | 100.0% (10/10; 95% CI 72.2%–100.0%) | 0.0% (0/3; 95% CI 0.0%–56.2%) | 0.0% (0/10; 95% CI 0.0%–27.8%) | 70.0% (7/10; 95% CI 39.7%–89.2%) | 0.0% (0/3; 95% CI 0.0%–56.2%) |
| hi | 10 | 7 | 0 | 3 | 0 | 100.0% (7/7; 95% CI 64.6%–100.0%) | 100.0% (7/7; 95% CI 64.6%–100.0%) | 0.0% (0/3; 95% CI 0.0%–56.2%) | 0.0% (0/7; 95% CI 0.0%–35.4%) | 71.4% (5/7; 95% CI 35.9%–91.8%) | 0.0% (0/3; 95% CI 0.0%–56.2%) |
| hinglish | 9 | 7 | 0 | 2 | 0 | 100.0% (7/7; 95% CI 64.6%–100.0%) | 100.0% (7/7; 95% CI 64.6%–100.0%) | 0.0% (0/2; 95% CI 0.0%–65.8%) | 0.0% (0/7; 95% CI 0.0%–35.4%) | 100.0% (7/7; 95% CI 64.6%–100.0%) | 0.0% (0/2; 95% CI 0.0%–65.8%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| bank | 4 | 3 | 1 | 0 |
| customer_service | 4 | 2 | 2 | 0 |
| identity_theft | 3 | 3 | 0 | 0 |
| investment | 4 | 3 | 1 | 0 |
| kidnapping | 3 | 2 | 1 | 0 |
| legitimate | 8 | 0 | 0 | 8 |
| lottery | 3 | 3 | 0 | 0 |
| phishing | 3 | 3 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 8.

- event recall n/a (0/0; 95% CI n/a–n/a)
- event precision n/a (0/0; 95% CI n/a–n/a) (0 warning events)

| category | recall | precision |
|---|---|---|

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hi | 3 | 13.9% (23/166 words) | 7.1% (40/566 chars) |
| hinglish | 2 | 15.0% (15/100 words) | 9.8% (32/328 chars) |
| en | 3 | 13.8% (22/160 words) | 6.6% (43/650 chars) |

## Diarization

Samples with speakers and reference turns: 8.

- word speaker assignment accuracy 70.7% (294/416; 95% CI 66.1%–74.8%) (unknown words count as wrong)
- unknown attribution rate 3.3% (14/419; 95% CI 2.0%–5.5%)
- frame DER (10 ms, no collar) 38.8% over 163 s of reference speech

## Processing time

32 recordings, 1783 s audio, 121 s wall (RTF 0.07). Stage totals: preparing 24.8 s, transcribing 49.4 s, understanding 40.7 s, evaluating 0.1 s. Timings depend on what else used the GPU.
