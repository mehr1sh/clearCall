# Test results

Latest run: 2026-11-30.
- **Hardware:** AMD Ryzen AI 9 HX 370, NVIDIA GeForce RTX 4060 Laptop GPU (8 GB), 30 GB RAM.
- **Software:** Linux, Python 3.12.13, PyTorch 2.15.0 (CUDA 13.2 wheel), Transformers 5.24.1, thx01 1.0.0, Node 26, FFmpeg.

Every number below comes from a command that was actually run. Sample sizes are tiny (32 recordings), so **none of these percentages is a production accuracy claim.**

## 1. Automated checks

| Check | Command | Result |
|---|---|---|
| TypeScript (app, server, Vite config) | `npx tsc -b` | Pass, 0 errors |
| Lint | `npm run lint` | 0 errors, 9 warnings (Fast Refresh and effect-style hints) |
| JS/TS unit, integration and UI tests | `npm test` | **149 / 149 passed** (5 files) |
| Python service tests (fake models) | `PRELOAD=0 .venv/bin/python -m pytest asr -q` | **12 / 12 passed** |
| Production web build | `npm run build` | Pass |
| Real-model smoke test | `.venv/bin/python -m scripts.verify_models datasets/fraudalign-public/hinglish_bank_00001.mp3` | SraVaani: cuda, 171 words in 3.2 s (first call). Yama: cuda, 10 decisions in 69 ms. Peak GPU memory 3,593 MB |

What the tests cover:
- `server/server.test.ts`:
  - **File validation by content:** WAV, MP3, FLAC, OGG, M4A and AAC are generated with FFmpeg. A text file renamed to .mp3 is rejected, and empty, oversized, truncated and too-short files are rejected.
  - **FFmpeg conversion:** output is 16 kHz mono PCM. Identical stereo channels are downmixed, and different channels are kept separate.
  - **Segmentation and windows:** checked for full coverage and overlap.
  - **Full API pipeline** against a fake model service: structured results, warning timestamp, session ownership, Range audio, and deletion of the session folder.
  - **Model service down:** an unreachable service and models not yet ready both return clear errors.
  - **Manifest:** path escapes are rejected.
- `src/engine/fusion.test.ts`:
  - **Negation** in English, Hinglish and Hindi.
  - **Caller request vs user refusal** in the same window.
  - **Keyword without model support** is not flagged.
  - **Model-only paraphrase** is detected.
  - **Window context** is used.
  - **Chronological accumulation, escalation and duplicate suppression**, with stable warning IDs.
  - **A lone institutional claim** is held back.
  - **Legitimate conversations** get no warning.
  - **Localised guidance** works in 4 languages, including the uncertainty wording.
  - **Playback-time synchronisation.**
- `asr/test_service.py`:
  - **Silence-only chunking:** no overlap or loss, and every cut falls inside a pause.
  - **Word timestamps** get each chunk's offset added.
  - **Original script** is preserved, with NFC normalisation only.
  - **Yama:** all 10 questions are batched and the scores parsed. Long texts are trimmed from the front.
  - **Endpoints:** wrong sample rate, silence, and a model that isn't ready (503).
- **Existing tests (Android prototype):** the detection, command and UI flow tests still pass.

## 2. Model setup actually verified

| Model | Downloaded | Loaded | Device | Load time |
|---|---|---|---|---|
| ARTPARK-IISc/SraVaani-1.0 (gated, access was already granted to the account) | Yes, 868 MB | Yes | CUDA, FP16 | 1.3–3.4 s |
| LatentAILabs/yama-indic | Yes, 1.2 GB | Yes | CUDA (AMP) | 4.2–4.6 s |

### Device allocation

Both models were benchmarked on the same 64.7 s Hinglish call (18 transcript segments).

| Allocation | ASR time | Yama time (18 texts × 10 questions) |
|---|---|---|
| SraVaani CUDA + Yama CUDA (**chosen**) | ~0.15 s per call (warm) | ~0.5 s per call (warm) |
| SraVaani CPU | 2.2 s | |
| Yama CPU | | 11.7 s |

Both models together peak at 3.6 GB of GPU memory, which fits comfortably in 8 GB. The 6 GB RTX 3050 in the brief should also fit, but this was not tested on that card. If CUDA runs out of memory, the code falls back as described in MODEL_SETUP.md.

## 3. End-to-end evaluation (real pipeline)

`npx tsx scripts/evaluate.ts run && npx tsx scripts/evaluate.ts report`

Each recording is uploaded through the API as a plain file named by its ID. The fraud label, fraud type and reference transcript are never sent. The full chain runs: FFmpeg, SraVaani, segmentation, Yama, the risk engine, then guidance.

**Data: 32 recordings, about 30 minutes of audio** (see DATASET_ATTRIBUTION.md):
- 24 synthetic fraud calls from the public FraudAlign-MCS gallery: 10 English, 7 Hindi, 7 Hinglish, across 7 fraud types.
- 8 staged legitimate calls synthesised with MMS-TTS: 4 Hindi, 2 Hinglish, 2 English.
- **All audio is TTS.** Real phone audio will be harder.

The data is split by dialogue: **7 recordings for validation** (used to choose thresholds and question wording) and **25 for test**.

### Detection

A "positive" is a call the pipeline warned about.

| Split | Definition | TP | FP | TN | FN | Precision | Recall | F1 | False-positive rate |
|---|---|---|---|---|---|---|---|---|---|
| Validation (5 fraud / 2 legit) | any warning | 4 | 0 | 2 | 1 | 100% | 80% | 89% | 0% (0/2) |
| Validation | High Risk only | 2 | 0 | 2 | 3 | 100% | 40% | 57% | 0% |
| **Test (19 fraud / 6 legit)** | **any warning** | 17 | 3 | 3 | 2 | **85%** | **89%** | 87% | **50% (3/6)** |
| Test | High Risk only | 15 | 3 | 3 | 4 | 83% | 79% | 81% | 50% |

Confusion matrix, test split, any warning:

| | Predicted warning | Predicted no warning |
|---|---|---|
| Fraud (19) | 17 | 2 |
| Legitimate (6) | 3 | 3 |

**Per language (test):**

| Language | Fraud: high / caution / none | Legitimate: high / none |
|---|---|---|
| English | 5 / 1 / 1 of 7 | 0 / 2 of 2 |
| Hindi | 4 / 1 / 1 of 6 | 1 / 1 of 2 |
| Hinglish | 6 / 0 / 0 of 6 | 2 / 0 of 2 |

**Per fraud type (final level, all 24 fraud calls):**
- bank: high, caution, high, high
- customer service: high, caution, caution, high
- identity theft: none, high, high
- investment: high, none, high, high
- kidnapping: high, none, high
- lottery: caution, high, high
- phishing: high, high, high

**Categories detected across the 24 fraud calls** (number of calls): urgency 12, link 10, impersonation 8, payment 8, credential 8, threat 7, isolation 2, remote access 2. Per-category precision and recall cannot be computed because the per-call tactic labels are in the gated dataset.

**Missed fraud (test):**
- **en_identity_theft_00001:** no category passed the thresholds.
- **hi_kidnapping_00001:** a Hindi kidnapping threat. Yama's threat and urgency scores stayed below the model-only threshold, and no keyword matched.

**False warnings (test):** all three are legitimate Hindi or Hinglish calls that mention paying:
- legit_hinglish_upi_help: "UPI पे कैसे लूँगा"
- legit_hi_family_fees: "स्कूल फीस जमा करनी है"
- legit_hinglish_delivery: "गेट पे दे देना"

Yama's payment question scored 0.87–0.93 on these sentences, so the payment category fired on the model alone. This is the main weakness found. It was seen on the test split and deliberately **not** tuned away afterwards.

### Threshold and rule selection (validation split only)

1. **First run** (original question wording, `strong=0.85`): on validation, both legitimate calls were flagged.
   - "I will pay it at the counter" scored payment 0.87.
   - "See it on the bank website" scored link 0.96.
   - The branch caller's "I'm calling from your bank branch" scored impersonation 0.91.
2. **Payment and link questions narrowed** to "…to the speaker or to an account the speaker gives" and "…a link that the speaker has sent them" (`scripts/evaluate.ts`, `intelligence/classifications.py`).
3. **Impersonation combination rule:** an institutional claim on its own is held back and counted only once another suspicious tactic appears. It keeps its original evidence and timestamp.
4. **Sweep:** `scripts/evaluate.ts sweep` over strong 0.75–0.9, support 0.3–0.6 and refusal 0.5–0.7. On validation, 0.75 produced a false warning, while 0.8–0.9 gave identical results. We kept **strong=0.85, support=0.5, refusal=0.6, verification=0.7**.

Caveat: an earlier run had also been looked at on all 32 recordings (to debug segmentation) before these choices were made. The test numbers are therefore somewhat optimistic.

### Speech recognition (SraVaani)

Reference transcripts exist only for the 8 staged calls (FraudAlign references are gated). WER is word-level, after lowercasing and removing punctuation.

| Recording | Language | WER |
|---|---|---|
| legit_hi_bank_debit | Hindi | 9% (7/75) |
| legit_hi_branch_update | Hindi | 22% (11/50) |
| legit_hi_family_fees | Hindi | 12% (5/41) |
| legit_hinglish_upi_help | Hinglish (Devanagari) | 12% (7/59) |
| legit_hinglish_delivery | Hinglish (Devanagari) | 20% (8/41) |
| legit_en_appointment | English | 10% (5/51) |
| legit_en_family_bill | English | 14% (7/49) |
| legit_en_bank_callback | English | 17% (10/60) |
| **Overall** | | **14% (60/426 words)** |

Observations:
- **Original script is kept.** Transcripts stay in Devanagari for Hindi and Hinglish; English loanwords come out in Devanagari too (e.g. "सस्पेस एक्टिविटी", "वेरीफ़ाई"). The English transcripts are lowercase without punctuation.
- **Typical errors:** near-homophones such as "बैग" for "बैंक" and "खोदेगी" for "खुलेगी", and a dropped first word in some turns.
- **Missing or repeated speech:** no duplicated words were seen at chunk boundaries, because all test calls are under 30 s or are split only at silences. One repeated name ("सरिता सरिता") appears to come from the model itself.
- **Language coverage tested:** only Hindi, Hinglish and English. Tamil, Telugu, Bengali, Marathi, Kannada and Malayalam audio was **not tested**. The model card reports higher WER for those languages (about 20–28%).

### Speaker attribution

**Not reliable, so not claimed.** All evaluation audio is mono, and the public clips have no speaker annotations. Segments are therefore labelled with no speaker. Speaker labels are produced only for genuinely separate stereo channels: this path is unit-tested, but no real two-channel call was available.

As a result, one Hinglish fraud call attributes "payment" evidence to the victim's own question ("मेरे खाते से कोई रकम ट्रांसफ़र…"). Refusals are handled by negation rules and Yama's refusal question, not by knowing who spoke. The staged calls' segments matched their reference turns (4–5 segments for 4–5 turns), which confirms the pause-based segmentation works on clean audio.

### Processing time

| | |
|---|---|
| Audio processed | 32 recordings, 1,783 s (about 30 min) |
| Wall time, upload to results, sequential | 54 s, about 33× faster than real time |
| Stage totals | FFmpeg preparation 24.3 s · SraVaani 4.9 s · Yama 18.2 s · risk engine 0.06 s |
| Typical 1-minute call | about 1.5–2 s end to end (warm models) |

## 4. Browser tests (Chromium via Playwright, against the running stack)

| Check | Result |
|---|---|
| Demo flow at 390 × 844: sample → Analyse → real stages → session → play | Stages observed live from SSE: Preparing → Writing down → Understanding. Analysis took about 1.5 s |
| Warning timing | High Risk warning appeared at audio time **18.80 s** (evidence ends at 18.84 s), and the recording paused |
| Spoken warning | **Real audio output not verified:** this machine has no speech-synthesis voices installed, so the app correctly showed the "voice not installed" notice. With a stubbed `speechSynthesis` exposing one en-IN voice, the app called `speak()` once with the localised warning text (`lang=en-IN`) while the recording was paused, and resumed playback after the utterance ended |
| Legitimate call (`legit_en_bank_callback`) | Played to the end with no warning. Showed "No strong suspicious evidence detected". **Clear session** deleted the backend files and showed a toast |
| No horizontal scroll and no clipped text: home, picker, select, processing, session, warning | 360 × 800 (English, Normal) · 375 × 812 (Hindi, XL) · 390 × 844 (English, Large) · 430 × 932 (Tamil, XL) · 360 × 800 (Malayalam, XL): all pass after fixes |
| Desktop 1280 × 800 | Phone frame (390 × 844, scaled to fit) with demo panel. No page overflow |

Problems these checks found and fixed:
- The warning card scrolled out of view behind auto-scrolling transcript.
- The safe action sat below the fold at 844 px.
- At Extra Large text on 360 px, the fixed panes left no room; the session now scrolls as one page with pinned controls.
- The phone frame overflowed at 800 px desktop height.

## 5. Not tested / limitations of this run

- **No consented human recordings.** The legitimate set is synthetic TTS (see DATASET_ATTRIBUTION.md).
- **No FraudAlign-MCS reference data:** access is pending, so there is no fraud-side WER or per-category scoring.
- **No real phone-line audio:** no 8 kHz narrowband, noise or overlapping speech.
- **No ASR or classification on Tamil, Telugu, Bengali, Marathi, Kannada or Malayalam audio.**
- **No Android device testing** (as before).

## 6. Docker

| Check | Result |
|---|---|
| `docker compose build` (web, api, ml with CPU PyTorch) | All 3 images built |
| `docker compose up -d` | `/api/health`: backend ok, FFmpeg ok, SraVaani **loaded on cpu** (1.4 s), Yama **loaded on cpu** (4.0 s) |
| SPA fallback | `GET /some/route` → 200 |
| Real analysis through nginx → api → ml (`hinglish_bank_00001`) | Same 3 High Risk warnings at 18.84 s, 22.66 s and 64.3 s as the native GPU run. Stage times: preparing 0.7 s, transcribing 2.2 s, understanding 19.4 s (Yama on CPU). 22 s wall time. DELETE → 204 |
| GPU compose override (`docker-compose.gpu.yml`) | **Not run:** the NVIDIA Container Toolkit is not installed on this machine. The native GPU path above was tested instead |
