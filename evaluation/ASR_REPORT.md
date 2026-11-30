# SraVaani ASR report (Agent 1)

Model: ARTPARK-IISc/SraVaani-1.0, unchanged (fp16, CUDA, RTX 4060 Laptop 8 GB shared with other jobs).
Benchmark: `.venv/bin/python -m scripts.asr_benchmark [--vocab]` → `tmp/asr-benchmark/<time>.json`.
Numbers below are from run `20261130-151137` (variants) and `20261130-151340` (vocabulary).

## Method

- **References:** only recordings with real reference transcripts are scored: the 8 staged calls in
  `datasets/legit/` (3 hi, 2 hinglish, 3 en). **They are synthetic MMS-TTS speech**, not human calls.
  FraudAlign mp3s have no references and are not scored. No other language has references, so
  Tamil, Telugu, Bengali, Marathi, Kannada and Malayalam are **not tested** (no score reported).
- **Sets:** `single` = each call alone (18-33 s, so chunking rarely engages); `concat` = per language,
  the calls joined with 0.5 s silence (61-80 s), so chunk boundaries are exercised.
- **Input path:** same as the server: FFmpeg `loudnorm=I=-20:TP=-2:LRA=11`, 16 kHz mono, then
  `transcribe_array` (silence-split chunks ≤ 30 s).
- **Scoring normalisation:** Unicode NFC, drop every punctuation/symbol char (incl. danda), lowercase
  Latin, collapse spaces. WER = word edit distance / reference words; CER = char edit distance with
  spaces removed / reference chars. Own Levenshtein implementation (jiwer is not installed).
  Totals are summed within a language only. A secondary "lenient" WER also folds chandrabindu→anusvara
  and drops nukta (हूँ=हूं, ज़रूर=जरूर).

## Baseline (current pipeline)

| Language | Set | Recordings | Ref words | Word errors (S/D/I) | WER | Lenient WER | Ref chars | Char errors | CER |
|---|---|---|---|---|---|---|---|---|---|
| hi | single | 3 | 166 | 23 (19/2/2) | 13.9% | 10.8% | 566 | 40 | 7.1% |
| hinglish | single | 2 | 100 | 16 (12/3/1) | 16.0% | 13.0% | 328 | 35 | 10.7% |
| en | single | 3 | 160 | 22 (16/5/1) | 13.8% | 13.8% | 650 | 43 | 6.6% |
| hi | concat | 1 (3 joined) | 166 | 20 (18/1/1) | 12.0% | 8.4% | 566 | 30 | 5.3% |
| hinglish | concat | 1 (2 joined) | 100 | 16 (16/0/0) | 16.0% | 11.0% | 328 | 24 | 7.3% |
| en | concat | 1 (3 joined) | 160 | 20 (13/6/1) | 12.5% | 12.5% | 650 | 40 | 6.2% |

Where the ~14% comes from: mostly substitutions, not boundary losses. About a quarter of Hindi
errors are spelling variants (chandrabindu/anusvara, nukta), see the lenient column. The rest are
near-homophones (बैंक→बैग, शाखा→शौका, खुलेगी→खोदेगी; "card transaction at"→"cut", "groceries"→"presseries"),
partly due to the synthetic TTS voices (speaker B is pitch-shifted).

## Variants (WER, single / concat)

| Variant | hi | hinglish | en | Note |
|---|---|---|---|---|
| baseline (loudnorm, 30 s, no overlap) | 13.9 / 12.0 | 16.0 / 16.0 | 13.8 / 12.5 | |
| no loudnorm (raw 16 kHz) | 14.5 / 12.0 | 15.0 / 16.0 | 15.0 / 12.5 | |
| gentle RMS gain (-23 dBFS) | 13.9 / 10.8 | 16.0 / 13.0 | 13.8 / 12.5 | never worse, +5 words total, within noise |
| chunk ≤ 15 s | 10.8 / 11.5 | 19.0 / 17.0 | 13.1 / 12.5 | hi better, hinglish worse |
| chunk ≤ 20 s | 10.2 / 12.7 | 21.0 / 18.0 | 13.1 / 13.8 | mixed |
| chunk ≤ 45 s | 14.5 / 12.7 | 16.0 / 18.0 | 13.8 / 11.9 | mixed |
| 1 s overlap + midpoint reconciliation | 14.5 / 17.5 | 16.0 / 17.0 | 13.8 / 15.6 | worse |
| chunk 15 s + 1 s overlap | 15.1 / 17.5 | 22.0 / 19.0 | 14.4 / 16.9 | worse |
| energy VAD trim (lead/tail) | 27.7 / 13.9 | 20.0 / 31.0 | 12.5 / 12.5 | worse: model dropped whole turns |
| *robustness:* telephone band 300-3400 Hz, 8 kHz | 20.5 / 14.5 | 20.0 / 13.0 | 15.6 / 15.6 | |
| *robustness:* white noise 20 dB SNR | 15.7 / 18.7 | 14.0 / 17.0 | 15.0 / 15.6 | |
| *robustness:* white noise 10 dB SNR | 18.7 / 22.3 | 19.0 / 18.0 | 18.8 / 23.8 | |
| *robustness:* speaker B -20 dB | 12.0 / 10.8 | 16.0 / 16.0 | 14.4 / 11.2 | loudnorm compensates |

CER for every cell is in the JSON. Robustness: 20 dB noise costs ~2-7 WER points, 10 dB ~5-11,
telephone band ~2-7; a 20 dB quieter speaker costs nothing measurable.

**Sensitivity finding:** SraVaani is deterministic for identical input, but small input changes
(trimming 0.1 s of leading silence, adding 1 s of context) change words throughout a chunk and can
drop an entire sentence (vad_trim, `legit_hi_bank_debit`: 21 extra deletions). With 100-166 words
per language, differences of 2-3 words (~2 points) are noise.

## Decision

**Baseline kept.** No variant reduced WER consistently across languages and both sets. Overlap and
VAD trimming made it worse; chunk length trades Hindi against Hinglish; gentle RMS gain was never
worse but its gain (hi concat 20→18, hinglish concat 16→13 errors) is inside the measured noise.
Worth retesting on real recordings before adopting. Overlap support remains in `transcribe_array`
(`overlap_s`, default 0) with tested midpoint reconciliation, but is off.

Chunk boundaries: on a 187 s concat of all 8 calls (7 chunks), the real-model test finds monotonic
word times, every word inside its chunk, no word repeated across a cut, and insertions/deletions
within 5%/8% of reference words (`asr/test_transcription.py`).

## Domain vocabulary (SYNTHETIC)

`scripts/asr_vocab.json` v1.0.0: 14 terms with Latin and Devanagari surface forms. Used for matching
and search only; it never rewrites the transcript. Test sentences synthesised with MMS-TTS
(`datasets/asr-vocab/`, gitignored), English acronyms spelled letter by letter for the TTS.

| Language | Term occurrences | Recognised | Rate |
|---|---|---|---|
| hi (Devanagari TTS) | 14 | 9 | 64% |
| en (English TTS) | 14 | 4 | 29% |

Misses: AnyDesk→एनीगेस्क, HDFC→एकिएसी, collect request→कले त्रिकुइस्त; English OTP→"europe", UPI→"a pie",
KYC→"keep his". MMS-TTS-eng speaks spelled acronyms poorly, so the English rate mostly measures the
TTS. Treat as a smoke test, not an accuracy estimate; real recordings are needed.

## Time and memory

- Model load 1.5-2.2 s (weights cached). Peak torch VRAM 961 MB allocated (fp16); peak process RSS 2.35 GB.
- Steady state: 183 s of audio in 0.5-1.1 s (RTF ≈ 0.003-0.006). The first variant measured
  4.1 s (RTF 0.02) because of warm-up. The GPU was shared with other agents, so timings are noisy.
- Not measured here: 30-minute recordings and CPU fallback timing.
