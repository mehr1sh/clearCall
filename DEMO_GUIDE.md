# Demo guide (screen recording)

ClearCall analyses **recorded** calls. It does not intercept live phone calls; say so at the start. Everything shown is produced live by the real models (SraVaani, Yama, optional pyannote) and the risk engine. Nothing in the demo is pre-rendered or hard-coded.

## Before recording

1. Start the stack and wait about 30 s for the models to load:
   - `./scripts/run_local.sh` (GPU), or
   - `DIARIZE=1 ./scripts/run_local.sh` to also show anonymous speaker labels.
2. Open http://localhost:3000 in a desktop browser. ClearCall appears in a 390 × 844 phone frame.
3. Open **Settings → About ClearCall → System status** and check:
   - the service is connected, SraVaani and Yama are loaded and the device is cuda;
   - speaker separation shows "available" if you started with `DIARIZE=1`;
   - the voice row shows whether this browser can speak warnings.
4. Spoken warnings need a speech voice on the presenting computer:
   - Chrome on Windows and macOS has en-IN and hi-IN voices; Linux usually has none.
   - In **Settings**, use **Test voice** for the chosen language.
   - If it says "Voice not installed", warnings appear as text only, and the card says so. Do not claim the warning was heard.
   - [docs/SPEECH_VERIFICATION.md](docs/SPEECH_VERIFICATION.md) has the checklist.
5. Make sure the sample recordings are present locally (`./scripts/fetch_public_samples.sh` and `.venv/bin/python -m scripts.make_legit_calls`). Use only these local, licence-permitted samples. FraudAlign clips are CC BY-NC: local, non-commercial demos only, never redistributed.

The sample list is deliberately neutral ("Sample call N · language"), so the audience cannot see the answer before analysis. With the standard five samples, the list reads:

| On screen | Recording (for the presenter only) |
|---|---|
| Sample call 1 · Hinglish, 0:24 | `legit_hinglish_upi_help`: friends talking about a UPI refund and PIN safety |
| Sample call 2 · Hinglish, 1:04 | `hinglish_bank_00001`: fake "SBI security team", card details and OTP |
| Sample call 3 · हिन्दी, 0:48 | `hi_bank_00001` |
| Sample call 4 · English, 0:22 | `legit_en_bank_callback` |
| Sample call 5 · English, 1:41 | `en_bank_00001` |

If your local set differs, open a sample: the preview player's address (`/api/samples/<id>/audio`) shows which one it is.

## 1. Suspicious call: Sample call 2 · Hinglish

1. Home → **Start Protection** → **Sample call 2 · Hinglish**.
2. Show the selection screen:
   - the neutral file name, the duration (1:04) and the preview player;
   - the language selector ("Detect automatically");
   - the consent note: the recording goes to the local ClearCall service and is deleted when the session ends.
3. Tap **Analyse this recording**. The compact progress list moves through the real stages: checking, preparing (FFmpeg), writing down the conversation (SraVaani), understanding (Yama), looking for scam tactics and preparing guidance. It takes about 4 s on the RTX 4060.
4. The session opens. Tap **Play**. The current transcript line follows the audio in the original Devanagari script. With diarization, lines say "Speaker 1 / Speaker 2", never "caller", unless you choose a caller under Analysis details.
5. At about **0:18** the recording **pauses** and one warning appears, with a High risk label. The card shows, in order:
   - **What was said**, the exact quote (the SBI security-team introduction);
   - **Why this was flagged**;
   - **What you should do**: hang up and call the official number yourself.
6. **Speech:** with a voice installed, the warning is spoken and playback then resumes by itself. Without a voice, the card says the voice is not installed and playback resumes. Never claim it was heard.
7. Only the words used as evidence are highlighted in the transcript. Later warnings follow at about 0:22 (payment) and at the end (the OTP request). Previous warnings, the full transcript and **Analysis details** (evidence sources, policy version, speaker choice) are in collapsed sections.
8. Try **Repeat**. Scroll away during playback: auto-follow stops and **Jump to current** appears.
9. Tap **Stop**, then end the session. The toast confirms that the recording and transcript were deleted.

## 2. Ordinary call: Sample call 1 · Hinglish

1. Home → **Start Protection** → **Sample call 1 · Hinglish** → **Analyse this recording**.
2. Play it. It is a conversation about money coming back through UPI, and it mentions a PIN ("if anyone asks for a PIN…").
3. No warning appears. At the end: "**No strong suspicious evidence detected**", with the note that this does not guarantee the call is safe.
4. Point out that ClearCall does not flag every conversation that mentions money, UPI or a PIN. It looks for who is asking for what.
5. Clear the session.

## Honest talking points

- **Synthetic evaluation:** on a new synthetic holdout no legitimate call was rated High (0/18), but 3/18 got a Caution, and 1/18 scams was missed. See [TEST_RESULTS.md](TEST_RESULTS.md).
- **Not verified:** audible speech on the development machine, and real phone audio.

## Other options

- **Import an audio file:** WAV, MP3, M4A, AAC, FLAC or OGG, up to 25 MB and 5 minutes. Invalid or unsupported files are rejected with a clear message, both before and after upload.
- **Language:** change the interface language in Settings for localised warnings in 8 languages. Transcripts stay in the recording's original language and script.
- **Phone width:** add `?frame=0` for the bare app, or open it on a phone on the same network.
