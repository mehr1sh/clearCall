# Demo guide (screen recording)

This demo analyses **recorded** calls. It does not intercept live cellular calls; say so in the voice-over.

## Before recording

1. Start the stack: `./scripts/run_local.sh` (GPU) and wait about 30 s for the models to load.
2. Open http://localhost:3000 in a desktop browser. ClearCall appears in a 390 × 844 phone frame. Check the panel on the right: all four rows should be green (local backend, FFmpeg, SraVaani on cuda, Yama on cuda).
3. Sample recordings must be present locally:
   - `./scripts/fetch_public_samples.sh`
   - `.venv/bin/python -m scripts.make_legit_calls`
4. For spoken warnings, the computer needs a speech-synthesis voice for the chosen language. Chrome on Windows and macOS has en-IN and hi-IN voices; on Linux, install speech-dispatcher with espeak-ng or similar. Without a voice, ClearCall shows the warning text and a "voice not installed" note. The machine used for testing had no voices; see TEST_RESULTS.md.
5. Optional: start with `DIARIZE=1 ./scripts/run_local.sh` to show anonymous speakers ("Speaker 1 / 2") and the "Which speaker is the caller?" choice under **Analysis details**. Without it, ClearCall analyses the same way and says speakers could not be separated.
6. Optional, for instant repeat demos: set `DEMO_CACHE=1`. Cached results appear only for bundled samples whose file hash matches, and the session screen says "Showing a saved analysis". Leave it off for the first, real run.

## Scam call: `hinglish_bank_00001` ("Hinglish · bank scam", 1:04)

No UPI-specific scam is in the public sample set. This Hinglish call (a fake "SBI security team" asking for card details and a one-time PIN) is the closest real sample available. Once FraudAlign-MCS access is approved, a UPI dialogue can replace it.

1. Home → **Start Protection** → "Check a recorded call".
2. Tap **Hinglish · bank scam**. Show the filename, size (506 KB), duration (1:04), the language selector ("Detect automatically") and the consent notice (uploaded to the local ClearCall processing service, deleted when the session ends).
3. Tap **Analyse this recording**. The stage list moves through the real stages: uploading, checking, preparing (FFmpeg), writing down the conversation (SraVaani), understanding (Yama), looking for scam tactics (risk engine), preparing guidance. It takes about 2 s on the RTX 4060.
4. The session screen opens. Tap **Play**. Devanagari transcript segments appear as the audio reaches them.
5. Observed warnings, at their audio timestamps:

| Time | Level | Categories (new in **bold**) | Shown evidence |
|---|---|---|---|
| **0:18** | High risk | **impersonation + urgency** | "हलो यह एस बी आई बैंक की सुरक्षा टीम से अधिकारी…" |
| **0:22** | High risk | **payment** (new unsafe action) | "मेरे खाते से कोई रकम ट्रांसफ़र…" (this is actually the victim's question; speaker attribution is not available for mono audio) |
| **1:04** | High risk | **threat, credential** | the one-time PIN request near the end |

6. At 0:18 the recording **pauses**, and one warning card appears in this order: the risk level, what was said (with "Speaker N" only, never "the caller" unless a caller was marked), why it was flagged, and one action. The warning is spoken, and playback then resumes by itself unless you paused. Warnings never disappear on their own.
7. Tap **Repeat** to hear it again. Earlier warnings, the full transcript (tap a line to jump) and **Analysis details** (scores, evidence polarity, policy version, speaker choice) are in collapsible sections. Red and amber markers on the progress bar show where warnings occur.
8. Scroll away during playback: auto-follow stops and **Jump to current** appears in the bottom bar.
9. At the end, show the warnings, then **Clear session**. The toast confirms the recording and transcript were deleted.

## Legitimate call: `legit_en_bank_callback` ("Genuine bank asks customer to call back on the card number", 0:22)

1. Back to Home → Start Protection → choose this sample → Analyse.
2. Play. The transcript appears; **no warning is raised**. Mentions of the bank, OTP and PIN in this call ("We will never ask for your OTP or PIN") do not trigger a warning.
3. At the end: "**No strong suspicious evidence detected**", with the note that this does not guarantee the call is safe.

The Hindi school-fees, Hinglish delivery and Hinglish UPI-help calls, which got false payment warnings in v1, now get none. If asked, say honestly that some Hindi calls about paying through official websites or agents still get false warnings on the held-out test set (see TEST_RESULTS.md).

## Other options

- **Import an audio file:** WAV, MP3, M4A, AAC, FLAC or OGG, up to 25 MB and 5 minutes. The file is checked by its content: a renamed text file is rejected with a clear message.
- **Language:** change the interface language in Settings to show localised warnings (8 languages). Transcripts always stay in the recording's original language and script.
- **Phone width:** add `?frame=0` to use the app full-window, or open it on a phone on the same network.
