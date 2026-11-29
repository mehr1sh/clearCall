# Dataset attribution

ClearCall's evaluation and demo recordings come from two sources. **No audio is committed to this repository.** Recordings live under `datasets/` (gitignored), except `datasets/manifest.json` and `datasets/legit-scripts.json`.

## 1. FraudAlign-MCS (scam calls)

| | |
|---|---|
| Name | FraudAlign-MCS (`ggirishg/MultiFraudAlign`) |
| Hugging Face | https://huggingface.co/datasets/ggirishg/MultiFraudAlign |
| Project | https://github.com/Helixometry/FraudSpeechAlignment · gallery: https://helixometry.github.io/FraudSpeechAlignment/ |
| Licence | CC BY-NC 4.0 (non-commercial) |
| Access | Gated, with manual approval on Hugging Face. Terms: research or educational use only, no redistribution, no use to facilitate fraud, cite the dataset |
| Content | 28,708 synthetic two-speaker scam dialogues (English, Hindi, Hinglish, Korean). Generated with Qwen2.5-72B-Instruct-AWQ; audio from XTTS-v2 and Indic-Parler-TTS. All names and numbers are fabricated |

**Access status for this project (checked 2026-11-30):** the dataset access request has **not been approved** yet. The text metadata and audio files return HTTP 403 for our account, so the full dataset and its annotations (speaker turns, fraud categories, manipulation tactics) are not available to us.

**What we use instead:** the 24 English, Hindi and Hinglish clips that the authors publish in their public gallery repository (`audio/NEG-gen-en|hi|hinglish/`, one or two per fraud type). We skipped the Korean clips because ClearCall does not target Korean.
- That repository has no licence file, and the clips come from a CC BY-NC dataset. We therefore download them locally only, use them non-commercially for evaluation and the demo, and **do not redistribute them**.
- They are mono mixes of two TTS voices. Without the gated annotations, there are no reference transcripts or speaker labels for them, so we cannot measure WER on them, and speaker attribution is reported as unknown.
- Download: `scripts/fetch_public_samples.sh`.

We have not used, and will not use, any of this data commercially. Once access is approved, a representative subset of 12–20 dialogues with reference transcripts can be added to `datasets/manifest.json`. The `reference` field is used only for scoring and is never sent to the pipeline.

Please cite FraudAlign-MCS as the authors request in their dataset card.

## 2. Staged legitimate calls (false-positive testing)

FraudAlign-MCS contains only fraud calls, so it cannot measure false warnings. We wrote eight short legitimate conversations (`datasets/legit-scripts.json`) in Hindi, Hinglish and English:
- a bank debit question
- a branch timing update
- UPI receiving help
- school fees
- a clinic appointment
- an electricity bill
- a genuine bank callback notice
- a courier address check

All identities are invented, and there are no real account or phone numbers.

**Important:** the brief asked for consented recordings of real people. We could not record people in this environment. As a stand-in, the scripts are **synthesised** with Meta's MMS-TTS (`facebook/mms-tts-hin`, `facebook/mms-tts-eng`, CC BY-NC 4.0). Speaker B gets a pitch shift so the two voices differ, and turn timestamps come from generation (`datasets/legit/<id>.json`). The fraud clips are also TTS, so both sides of the comparison are synthetic speech.

Synthetic speech is easier to recognise than real phone audio. Results on these clips **will overstate real-world performance**. Replacing them with 5–10 consented human recordings (quiet room, two speakers, invented details) is a remaining manual step. Put the new files in `datasets/legit/` with the same JSON reference format.

Generate: `.venv/bin/python -m scripts.make_legit_calls`

## Splits

Splits are made per dialogue (`split` in `datasets/manifest.json`), so a dialogue never appears in both.
- **Validation (7 recordings):** 5 fraud and 2 legitimate. Used only to choose decision thresholds.
- **Test (25 recordings):** reported in TEST_RESULTS.md.
