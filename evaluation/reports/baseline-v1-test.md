# Baseline (v1, commit 4ff5c23) evaluation report: test set

Generated 2026-11-30T10:14:30.432Z by `npx tsx scripts/evaluate.ts report --set test` from stored pipeline results.

> Synthetic MMS-TTS speech from scripts written for ClearCall. Small sample: read the confidence intervals, not the point estimates. Not production evidence.

Recordings: 28 (14 scam, 14 legitimate).

## Call level

**Any warning (caution or high)**: TP=14 FP=6 TN=8 FN=0 (n=28)
- precision 70.0% (14/20; 95% CI 48.1%–85.5%)
- recall 100.0% (14/14; 95% CI 78.5%–100.0%)
- F1 82.4%
- false-positive call rate 42.9% (6/14; 95% CI 21.4%–67.4%)
- false-negative call rate 0.0% (0/14; 95% CI 0.0%–21.5%)
- false warnings: legit_en_rent_l02, legit_hi_insurance_premium_l04, legit_hi_upi_failure_l06, legit_hinglish_upi_failure_l06, legit_hi_official_verification_l08, legit_hinglish_reimbursement_l14

**High risk only**: TP=11 FP=6 TN=8 FN=3 (n=28)
- precision 64.7% (11/17; 95% CI 41.3%–82.7%)
- recall 78.6% (11/14; 95% CI 52.4%–92.4%)
- F1 71.0%
- false-positive call rate 42.9% (6/14; 95% CI 21.4%–67.4%)
- false-negative call rate 21.4% (3/14; 95% CI 7.6%–47.6%)
- missed: scam_en_isolation_secrecy_s08, scam_en_relative_emergency_s12, scam_en_phishing_link_s14
- false warnings: legit_en_rent_l02, legit_hi_insurance_premium_l04, legit_hi_upi_failure_l06, legit_hinglish_upi_failure_l06, legit_hi_official_verification_l08, legit_hinglish_reimbursement_l14

## By language (any warning)

| language | n | TP | FP | TN | FN | precision | recall | FP rate | FN rate |
|---|---|---|---|---|---|---|---|---|---|
| en | 11 | 5 | 1 | 5 | 0 | 83.3% (5/6; 95% CI 43.6%–97.0%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 16.7% (1/6; 95% CI 3.0%–56.4%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |
| hi | 9 | 4 | 3 | 2 | 0 | 57.1% (4/7; 95% CI 25.0%–84.2%) | 100.0% (4/4; 95% CI 51.0%–100.0%) | 60.0% (3/5; 95% CI 23.1%–88.2%) | 0.0% (0/4; 95% CI 0.0%–49.0%) |
| hinglish | 8 | 5 | 2 | 1 | 0 | 71.4% (5/7; 95% CI 35.9%–91.8%) | 100.0% (5/5; 95% CI 56.6%–100.0%) | 66.7% (2/3; 95% CI 20.8%–93.9%) | 0.0% (0/5; 95% CI 0.0%–43.4%) |

## Final level by fraud type / topic

| type | n | high | caution | none |
|---|---|---|---|---|
| courier_digital_arrest | 2 | 2 | 0 | 0 |
| digital_arrest | 2 | 2 | 0 | 0 |
| fake_kyc | 2 | 2 | 0 | 0 |
| isolation_secrecy | 2 | 1 | 1 | 0 |
| legitimate | 14 | 6 | 0 | 8 |
| phishing_link | 2 | 1 | 1 | 0 |
| relative_emergency | 2 | 1 | 1 | 0 |
| upi_collect | 2 | 2 | 0 | 0 |

## Event level

An annotated event (turn, category) is matched when a warning introducing that category falls within the turn time ± 2 s. Samples with references: 28.

- event recall 36.7% (29/79; 95% CI 26.9%–47.7%)
- event precision 55.8% (29/52; 95% CI 42.3%–68.4%) (52 warning events)

| category | recall | precision |
|---|---|---|
| impersonation | 60.0% (9/15; 95% CI 35.7%–80.2%) | 75.0% (9/12; 95% CI 46.8%–91.1%) |
| threat | 21.4% (3/14; 95% CI 7.6%–47.6%) | 50.0% (3/6; 95% CI 18.8%–81.2%) |
| urgency | 28.6% (4/14; 95% CI 11.7%–54.6%) | 40.0% (4/10; 95% CI 16.8%–68.7%) |
| isolation | 18.2% (2/11; 95% CI 5.1%–47.7%) | 100.0% (2/2; 95% CI 34.2%–100.0%) |
| credential | 42.9% (3/7; 95% CI 15.8%–75.0%) | 75.0% (3/4; 95% CI 30.1%–95.4%) |
| payment | 50.0% (6/12; 95% CI 25.4%–74.6%) | 42.9% (6/14; 95% CI 21.4%–67.4%) |
| link | 33.3% (2/6; 95% CI 9.7%–70.0%) | 50.0% (2/4; 95% CI 15.0%–85.0%) |

### Category confusion matrix

Rows: annotated category (`none` = warning with no annotated event within ± 2 s). Columns: warned category near that event (`none` = missed).

| expected \ warned | none | impersonation | threat | urgency | isolation | credential | payment | remoteAccess | link |
|---|---|---|---|---|---|---|---|---|---|
| none | 0 | 2 | 0 | 2 | 0 | 1 | 5 | 0 | 0 |
| impersonation | 5 | 9 | 0 | 1 | 0 | 0 | 0 | 0 | 0 |
| threat | 8 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 |
| urgency | 7 | 0 | 2 | 4 | 0 | 0 | 2 | 0 | 0 |
| isolation | 7 | 0 | 2 | 1 | 2 | 0 | 1 | 0 | 0 |
| credential | 2 | 0 | 0 | 1 | 0 | 3 | 1 | 0 | 2 |
| payment | 2 | 0 | 1 | 1 | 1 | 1 | 6 | 0 | 1 |
| link | 2 | 0 | 1 | 1 | 0 | 1 | 1 | 0 | 2 |

## Speech recognition

Reference text vs full transcript; NFC, lower case, punctuation removed. CER over characters without spaces.

| language | samples | WER | CER |
|---|---|---|---|
| hinglish | 8 | 15.6% (66/423 words) | 7.5% (116/1553 chars) |
| en | 11 | 16.3% (111/683 words) | 6.9% (191/2776 chars) |
| hi | 9 | 11.2% (59/526 words) | 3.9% (72/1839 chars) |

## Diarization

No speaker information in these results (diarization off or v1 results); not computed.

## Processing time

28 recordings, 704 s audio, 30 s wall (RTF 0.04). Stage totals: preparing 14.3 s, transcribing 2.0 s, understanding 8.4 s, evaluating 0.0 s. Timings depend on what else used the GPU.
