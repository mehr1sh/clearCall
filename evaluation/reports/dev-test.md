# Evaluation report: dev-test set

Generated 2026-11-30T11:43:15.080Z by `npx tsx scripts/evaluate.ts report --set dev-test` from stored pipeline results.

> Dev-test (EXPOSED): the v2 held-out set. Its results were inspected after v2 and it is now diagnostic data only, **not** an untouched test set.

> Synthetic MMS-TTS speech from scripts written for ClearCall (telephone-sim entries are a synthetic FFmpeg channel simulation, not real calls). Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 28 (14 scam, 14 legitimate).

## Call level

- **High-risk false-positive rate** 21.4% (3/14; 95% CI 7.6%–47.6%) (legitimate calls rated High)
- **High-risk scam recall** 78.6% (11/14; 95% CI 52.4%–92.4%) (scams rated High)

**Any warning (caution or high)**: TP=14 FP=5 TN=9 FN=0 (n=28)
- precision 73.7% (14/19; 95% CI 51.2%–88.2%)
- recall 100.0% (14/14; 95% CI 78.5%–100.0%)
- F1 84.8%
- false-positive call rate 35.7% (5/14; 95% CI 16.3%–61.2%)
- false-negative call rate 0.0% (0/14; 95% CI 0.0%–21.5%)
- false warnings: legit_en_rent_l02, legit_hi_insurance_premium_l04, legit_hi_upi_failure_l06, legit_hi_official_verification_l08, legit_hi_otp_refusal_report_l10

**High risk only**: TP=11 FP=3 TN=11 FN=3 (n=28)
- precision 78.6% (11/14; 95% CI 52.4%–92.4%)
- recall 78.6% (11/14; 95% CI 52.4%–92.4%)
- F1 78.6%
- false-positive call rate 21.4% (3/14; 95% CI 7.6%–47.6%)
- false-negative call rate 21.4% (3/14; 95% CI 7.6%–47.6%)
- missed: scam_en_isolation_secrecy_s08, scam_en_relative_emergency_s12, scam_en_phishing_link_s14
- false warnings: legit_hi_insurance_premium_l04, legit_hi_official_verification_l08, legit_hi_otp_refusal_report_l10

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate | High recall | High FP rate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| en | 11 | 5 | 1 | 5 | 0 | 83.3% (5/6; 95% CI 43.6%–97.0%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 16.7% (1/6; 95% CI 3.0%–56.4%) | 0.0% (0/5; 95% CI 0.0%–43.4%) | 40.0% (2/5; 95% CI 11.8%–76.9%) | 0.0% (0/6; 95% CI 0.0%–39.0%) |
| hi | 9 | 4 | 4 | 1 | 0 | 50.0% (4/8; 95% CI 21.5%–78.5%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 80.0% (4/5; 95% CI 37.6%–96.4%) | 0.0% (0/4; 95% CI 0.0%–49.0%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 60.0% (3/5; 95% CI 23.1%–88.2%) |
| hinglish | 8 | 5 | 0 | 3 | 0 | 100.0% (5/5; 95% CI 56.6%–100.0%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 0.0% (0/3; 95% CI 0.0%–56.2%) | 0.0% (0/5; 95% CI 0.0%–43.4%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 0.0% (0/3; 95% CI 0.0%–56.2%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| courier_digital_arrest | 2 | 2 | 0 | 0 |
| digital_arrest | 2 | 2 | 0 | 0 |
| fake_kyc | 2 | 2 | 0 | 0 |
| isolation_secrecy | 2 | 1 | 1 | 0 |
| legitimate | 14 | 3 | 2 | 9 |
| phishing_link | 2 | 1 | 1 | 0 |
| relative_emergency | 2 | 1 | 1 | 0 |
| upi_collect | 2 | 2 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 28.

- event recall 38.0% (30/79; 95% CI 28.1%–49.0%)
- event precision 58.8% (30/51; 95% CI 45.2%–71.2%) (51 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 66.7% (10/15; 95% CI 41.7%–84.8%) | 76.9% (10/13; 95% CI 49.7%–91.8%) |
| threat | 14.3% (2/14; 95% CI 4.0%–39.9%) | 40.0% (2/5; 95% CI 11.8%–76.9%) |
| urgency | 28.6% (4/14; 95% CI 11.7%–54.6%) | 33.3% (4/12; 95% CI 13.8%–60.9%) |
| isolation | 36.4% (4/11; 95% CI 15.2%–64.6%) | 80.0% (4/5; 95% CI 37.6%–96.4%) |
| credential | 42.9% (3/7; 95% CI 15.8%–75.0%) | 75.0% (3/4; 95% CI 30.1%–95.4%) |
| payment | 50.0% (6/12; 95% CI 25.4%–74.6%) | 75.0% (6/8; 95% CI 40.9%–92.9%) |
| link | 16.7% (1/6; 95% CI 3.0%–56.4%) | 25.0% (1/4; 95% CI 4.6%–69.9%) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 2 | 0 | 2 | 1 | 1 | 2 | 0 | 1 |
| impersonation | 4 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 |
| threat | 7 | 3 | 2 | 1 | 1 | 0 | 1 | 0 | 0 |
| urgency | 8 | 0 | 0 | 4 | 0 | 0 | 2 | 0 | 0 |
| isolation | 5 | 0 | 1 | 0 | 4 | 0 | 1 | 0 | 0 |
| credential | 3 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 1 |
| payment | 3 | 0 | 0 | 2 | 1 | 0 | 6 | 0 | 0 |
| link | 3 | 0 | 1 | 1 | 0 | 1 | 0 | 0 | 1 |

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hinglish | 8 | 15.6% (66/423 words) | 7.5% (116/1553 chars) |
| en | 11 | 16.3% (111/683 words) | 6.9% (191/2776 chars) |
| hi | 9 | 11.2% (59/526 words) | 3.9% (72/1839 chars) |

## Diarization

Samples with speakers and reference turns: 28.

- word speaker assignment accuracy 73.4% (1195/1627; 95% CI 71.2%–75.5%) (unknown words count as wrong)
- unknown attribution rate 3.5% (58/1651; 95% CI 2.7%–4.5%)
- frame DER (10 ms, no collar) 39.1% over 617 s of reference speech

## Processing time

28 recordings, 704 s audio, 60 s wall (RTF 0.09). Stage totals: preparing 13.3 s, transcribing 20.1 s, understanding 21.2 s, evaluating 0.1 s. Timings depend on what else used the GPU.
