# Dataset audit: the 32 v1 recordings (regression set)

Audited 2026-11-30 (agent 4). Inputs: `datasets/manifest.json`, the audio files, and the v1 pipeline transcripts in `datasets/eval/results.json`.

## Status

The 32 recordings were all listened to, transcribed and debugged against during v1 development, and the v1 thresholds were chosen on 7 of them. They therefore **cannot** serve as a fresh validation or test set. In the manifest they are now `"set": "regression"`, and their v1 split is kept in `originalSplit` (7 validation, 25 test). They are used only to catch regressions.

| Group | n | Source | Speakers | References |
|---|---|---|---|---|
| FraudAlign public gallery (`fraudalign-public/`) | 24 scam (en 10, hi 7, hinglish 7) | FraudAlign-MCS gallery, LLM-written dialogues, XTTS-v2 / Indic-Parler-TTS | 2 TTS voices per clip, mono mix, no annotations | none (no WER, no events, no diarization scoring) |
| Staged legitimate (`legit/`) | 8 legitimate (en 3, hi 3, hinglish 2) | `datasets/legit-scripts.json`, MMS-TTS | the same two MMS voices in all 8 (seed = turn index, speaker B pitch ×0.84) | turn text and exact times |

## Exact duplicates

I computed the SHA-256 of all 32 audio files and found **no exact duplicates**. Each file's hash is stored in `sha256` in the manifest.

## Near-duplicates (transcript similarity)

I computed pairwise similarity on the v1 transcripts (496 pairs): word-set Jaccard and character-trigram Jaccard, after NFC, lower-casing and punctuation removal.

- The highest pair is `hi_customer_service_00001` / `hi_phishing_00001` at word Jaccard 0.495 (trigram 0.358). The median pair is 0.089.
- 51 pairs score above 0.4. All of them are Hindi/Hinglish pairs, and the similarity comes from shared function words (है, आप, के, …) and the shared Devanagari scam vocabulary, not from a shared script.
  - Same fraud type across hi/hinglish (for example `hi_lottery_00001` / `hinglish_lottery_00001`, 0.45) scores no higher than pairs with different fraud types (0.47–0.495). The hi and hinglish clips are therefore not translations of each other. This cannot be fully excluded without the gated text.
- English vs Devanagari pairs score 0 by construction, so cross-script translation cannot be detected this way.
- The two English bank clips (`en_bank_00001` / `00002`) and the two English customer-service clips are distinct dialogues (word Jaccard below 0.4).

**Conclusion:** no near-duplicate dialogues were found. The threshold is roughly 0.6 word Jaccard, and nothing came close.

## Shared sources, scripts and speakers (leakage risks)

1. **Shared generator (FraudAlign).** All 24 scam clips come from one LLM generation pipeline and the same few TTS voices. Any split within these 24 shares speakers and style. This is a main reason they cannot be a holdout.
2. **Shared voices (legit).** All 8 legitimate clips use the same two MMS voices, with the same seed scheme (seed = turn index) and pitch factor. The v1 validation and test splits therefore shared speakers and generation seeds.
3. **Label leaks through source.** Every scam clip is an mp3 from FraudAlign (XTTS/Parler voices), and every legitimate clip is an MMS wav. A system could separate them by voice or codec alone. ClearCall detection works on the transcript, so this mainly inflates confidence. It is still a confound.
4. **Topic overlap with the new collection.** The new scripts were written fresh, without paraphrasing `legit-scripts.json`. Some topics recur, though (school fees, electricity bill, bank callback, courier), because the spec lists them as required hard negatives. The new collection uses different seeds, pitch factors and gaps (see `evaluation/README.md`). Its voices are the same two MMS voice models, so the **speaker identity** is shared between the regression legit set and both new splits. This cannot be avoided with the current, CC BY-NC MMS voices.
5. **Demo flag.** Five regression clips are `demo: true` (`en_bank_00001`, `hi_bank_00001`, `hinglish_bank_00001`, `legit_hinglish_upi_help`, `legit_en_bank_callback`). They are heavily inspected and should never be reported as evidence.

## v1 numbers on this set (stored results, default thresholds)

See `evaluation/reports/regression.md`, generated with `npx tsx scripts/evaluate.ts report --set regression`:

- Any warning: TP 21, FP 3, TN 5, FN 3.
- False warnings on 3 of 8 legitimate calls: `legit_hinglish_upi_help`, `legit_hi_family_fees`, `legit_hinglish_delivery`.
