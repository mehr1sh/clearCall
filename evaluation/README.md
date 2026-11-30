# ClearCall evaluation

All numbers come from **synthetic speech** (TTS) and small samples. They show whether a change helps or hurts. They are **not** production evidence of how ClearCall performs on real phone calls.

## Sets

`set` in `datasets/manifest.json`:

| set | n | contents | use |
|---|---|---|---|
| `regression` | 32 | 24 FraudAlign public-gallery scam clips and 8 v1 MMS-TTS legitimate calls (`originalSplit` keeps the v1 split) | Regression checks only. All 32 were inspected during development, so they are not a holdout. See `DATASET_AUDIT.md`. |
| `validation` | 32 | 16 legitimate and 16 scam calls from `datasets/eval-scripts/scripts.json`, audio in `datasets/eval-audio/` | Tuning: thresholds, prompts, sweep. |
| `dev-test` (exposed) | 28 | 14 legitimate and 14 scam calls from `datasets/heldout/scripts.json`, audio in `datasets/heldout-audio/`. Was `test` in v2 (`previousSet: "test"`, ids unchanged; `--set test` is still accepted as an alias). | **Exposed diagnostic data.** Its v2 results were read and the v2.1 false-positive work was diagnosed on it, so it is no longer an untouched test set. Never call it a holdout. |
| `holdout-2.1` (final) | 36 | 24 scripts (12 scam, 12 legitimate: 8 Hindi, 8 Hinglish, 8 English) from `datasets/holdout-2.1/scripts.json`, plus a synthetic telephone-channel variant (`_tel`, `channel: "telephone-sim"`) of every second script (12). Audio in `datasets/holdout-2.1-audio/`. | Final v2.1 holdout. Run **once** with frozen code: `run --set holdout-2.1 --final`. A second run is refused while the first result exists. Never tune on it, and no sweep. |
| `holdout-next` (untouched) | 36 | 24 different scripts (same mix) from `datasets/holdout-next/scripts.json`, plus 12 telephone-sim variants. Audio in `datasets/holdout-next-audio/`. | Reserved for the **next** release. Not run, scored or read in v2.1. Every command refuses it unless `--i-understand-this-consumes-the-holdout` is given. |

### v2.1 holdouts

- **Authored fresh for v2.1.** The holdout scripts were written without reading the text of the v2 validation or dev-test scripts. The author saw only the v2 topic list. Each script is its own group (`H21-xx` and `HN-xx`), and a telephone variant shares its clean version's group.
- **Coverage.** Scam topics: OTP and PIN theft, bank and card impersonation, fake KYC (bank, wallet, SIM, tax refund), digital arrest (CBI, customs, police, NCB), remote access (AnyDesk-style apps, screen share, APK install), and payment to an unknown UPI ID, QR code or "safe account". Legitimate topics: rent and maintenance, school, college and coaching fees paid on the official website or app, electricity and water bills, refunds (shop, train, order), an EMI or FD reminder that says the bank never asks for an OTP, OTPs received and not shared (or typed in by the owner), and money between family and friends.
- **Telephone simulation.** The `_tel` variants are produced by `scripts/make_holdout_calls.py`. The steps are FFmpeg 300–3400 Hz band-pass, resample to 8 kHz, G.711 μ-law encode/decode, then resample to 16 kHz. This is a **synthetic channel simulation of TTS speech**. It is not a real phone call and must never be described as one.
- **Not real speech.** No consenting human speakers were recorded for v2.1. Collecting such recordings, with consent and documentation, remains the recommended next step (spec section 5).

The validation and dev-test calls are synthetic scripts written for ClearCall v2. Each script belongs to a **group**: one scenario, written once per language (usually two languages per group).

- Legitimate groups `L01`–`L15` cover these hard negatives: school fees, rent, electricity bill, insurance premium, bank transaction, UPI failure, refund, official-channel verification, OTP received but not shared, a reported OTP refusal, family money, EMI reminder, gas booking, reimbursement, and police or passport verification.
- Scam groups `S01`–`S15` cover: bank impersonation, digital arrest, OTP theft, UPI collect, remote access, fake KYC, safe-account transfer, isolation/secrecy, threat plus urgent compliance, courier digital arrest, refund plus remote access, relative emergency, CVV, phishing link, and government threat.
- Languages: English, Hindi, and Hinglish written in Devanagari (as SraVaani writes it).

Caller turns in scams carry `expectedCategories`, using the engine's category names: impersonation, threat, urgency, isolation, credential, payment, remoteAccess, link. Legitimate calls have no expected categories, so any warning on them is a false event.

## Leakage rules

- **The split is by group.** Odd groups go to validation and even groups to test, so no scenario or script appears in both splits. Translations of a scenario stay in one split.
- **Generation settings differ per split** (`scripts/make_eval_calls.py`):

  | set | seeds | pitch shift | gap between turns |
  |---|---|---|---|
  | regression legit | turn index | speaker B ×0.84 | 0.6 s |
  | validation | 1000 + 37·call + turn | recipient ×0.80 | 0.5 s |
  | dev-test | 2000 + 41·call + turn | caller ×1.12 | 0.7 s |
  | holdout-2.1 | 3000 + 43·call + turn | caller ×0.92 | 0.55 s |
  | holdout-next | 4000 + 47·call + turn | recipient ×1.08 | 0.65 s |

- **The underlying voices are shared.** All sets use the same two MMS-TTS voice models (`mms-tts-hin`, `mms-tts-eng`), so speaker identity is not independent across splits. Only seeds and pitch differ. This is a known limitation.
- **Labels never reach the pipeline.** `scripts/evaluate.ts run` uploads each file named only by its id. Labels, references and groups are read only when scoring.
- **`sweep` runs only on `validation`.** It refuses dev-test and both holdouts. `run --set holdout-2.1` requires `--final`, and a second run is refused while `datasets/eval/holdout-2.1/results.json` exists. `holdout-next` is refused by `run`, `report` and `sweep` without `--i-understand-this-consumes-the-holdout`. A plain `run` or `report` with no `--set` never touches holdout-next and never runs holdout-2.1.

## Commands

```bash
.venv/bin/python -m scripts.make_eval_calls          # (re)generate validation + dev-test audio and manifest entries (CPU is fine)
CUDA_VISIBLE_DEVICES= .venv/bin/python -m scripts.make_holdout_calls   # (re)generate holdout-2.1 + holdout-next audio (+ telephone-sim variants)
npx tsx scripts/evaluate.ts run --set holdout-2.1 --final   # ONCE, by the lead, with frozen code
npx tsx scripts/evaluate.ts run --set validation     # needs the API running (EVAL_API, default http://127.0.0.1:8787/api)
npx tsx scripts/evaluate.ts report --set validation  # writes evaluation/reports/validation.md and .json
npx tsx scripts/evaluate.ts sweep --set validation --grid strong=0.8,0.85,0.9 --grid credential.strong=0.7,0.8
npx vitest run evaluation/metrics.test.ts            # metric unit tests
```

Results are stored in `datasets/eval/<set>/results.json` (gitignored). The legacy `datasets/eval/results.json` is read as the regression set, and `datasets/eval/test/results.json` is read as dev-test.

**Reproducible run records.** Every `run` also writes `datasets/eval/runs/<set>-<timestamp>.json` (gitignored, never committed). It contains:

- per recording: the audio sha256, transcript, windows, segment scores and intents, evidence, decision (`final`), warnings, wall time and stage timings, and the `models` and `policy` blocks of the result;
- the model identity: the `/api/health` response (model ids, devices, classifier schema version) and the sha256 of the local model config, meta and README files (`models/sravaani`, `models/yama-indic`, `models/cards`), plus any Hugging Face `refs/main` revision found locally;
- a **config hash**: the sha256 of {policy version, sorted thresholds, contract version, classifier schema version}. More than one hash in a run means the config changed mid-run.

## Metrics

- **Call level.** "Flagged" means any warning (final level caution or high). High-only is also reported, and the **High-risk false-positive rate** (legitimate calls rated High / legitimate calls) and **High-risk scam recall** are stated at the top of every report. Reports give precision, recall, F1, the false-positive call rate FP/(FP+TN) and the false-negative call rate FN/(FN+TP), each with raw counts and a **Wilson 95 % interval**.
- **Event level.** An annotated event is one (caller turn, expected category) pair. It is matched when a warning that introduces that category (`newCategories`, falling back to `categories`; the time comes from the warning's evidence for that category, else the warning timestamp) falls within the turn's [start − 2 s, end + 2 s].
  - Event precision is the share of warning events that land near an annotated turn expecting that category.
  - The confusion matrix has rows for the expected category and columns for the warned category. The `none` column means missed. The `none` row means a warning with no annotated event nearby.
- **ASR.** WER and CER per language, comparing the reference turn text with `transcript.text`. Text is NFC-normalised, lower-cased, with Unicode punctuation and symbols removed (including । and ॥). CER counts code points with spaces removed. Synthetic TTS is much easier than real calls.
- **Diarization** is computed only when results carry speakers:
  - word-level speaker assignment accuracy, where anonymous ids are mapped to reference A/B by maximum overlap and unknown words count as wrong;
  - the unknown attribution rate;
  - a 10 ms frame DER from `speakers[].intervals`, with no collar (the synthetic references have no overlap);
  - caller/recipient role accuracy for segments that carry a role.
- **Processing time.** Wall time, real-time factor and stage totals. These are noisy when other processes share the GPU.

## Small-sample caveats

- With 14–16 calls per class, one call moves a rate by about 6–7 points. A 0/14 false-positive count still has a Wilson upper bound near 22 %. Read the intervals: two systems whose intervals overlap heavily are not shown to differ.
- Per-language cells contain about 4–6 calls each. Treat them as anecdotes. A report marks any language with fewer than 5 recordings as **insufficient examples**.
- All speech is clean synthetic TTS with no noise, codec, overlap or interruptions. Real calls will have higher WER and worse diarization.
- The scripts were written by the same team that builds the detector. They reflect our idea of scams and hard negatives, so recall on them is optimistic.
- The test set is small enough that repeated looking will overfit it, which is what happened to the v2 `test` set: it is now `dev-test (exposed)`. Keep a log of every time a holdout report is read.
- The telephone-sim variants share script text and seeds with their clean versions. They measure channel robustness and are not independent samples. Report them alongside the clean calls, not instead of them.
