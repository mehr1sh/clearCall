# ClearCall: Build for Bharat Round 2 submission checklist

Team Resonants · Theme: Everyday access for all · Deadline: 30 November 2026, 11:59 PM IST

## Links for the form

| Field | Value |
|---|---|
| Code | https://github.com/mehr1sh/clearCall/tree/refine/finishing-touches |
| YouTube | ________________________________ *(paste after uploading; see `youtube/upload-instructions.md`)* |
| Pitch deck | `submission/pitch-deck/clearcall-pitch-deck.pdf` (editable: `clearcall-pitch-deck.pptx`) |
| Live link | Not submitted. The application is not hosted. |

**About the code link:** the latest work is on the branch `refine/finishing-touches`. `main` is still at `4ff5c23`, the earlier v1. If the form accepts only a repository-root URL, `main` first needs a normal, reviewed release merge of `refine/finishing-touches`. I have not merged it.

## Files

| File | Status |
|---|---|
| `video/clearcall-demo.mp4` | Done. 2:52 (172.0 s), 1920×1080, 30 fps, H.264 High + AAC 48 kHz stereo, MP4 (faststart), about 10 MB. Not committed to Git (upload it to YouTube). |
| `video/narration-script.md` | Done, with timestamps from the render timeline |
| `video/asset-credits.md` | Done |
| `video/video-source/` | Animation, app-capture, card and composition sources, so the video can be rebuilt |
| `pitch-deck/clearcall-pitch-deck.pptx` | Done. 8 slides, 16:9, editable |
| `pitch-deck/clearcall-pitch-deck.pdf` | Done. 8 pages exported from the PPTX; every page rendered and inspected; only Noto Sans, embedded |
| `pitch-deck/slide-content.md` | Done: slide text and speaker notes |
| `youtube/description.md` | Done: title and description |
| `youtube/upload-instructions.md` | Done. **Unlisted** recommended |

## What the video shows, and how it was made

- **Real application recording: yes.** The actual ClearCall app (branch `refine/finishing-touches`) at 390×844 was recorded with Playwright while connected to the real local backend and models. Nothing in the app part is mocked: the upload, the processing stages, the transcript, the timestamps and the warnings all came from the running backend.
- **Real model inference: yes.** SraVaani 1.0 and Yama Indic ran on the GPU, with pyannote diarization on.
  - **Scam call:** two High warnings at their real times (11.6 s: bank impersonation and an account-block threat; 28.3 s: the OTP request).
  - **Ordinary school-fee call:** "No strong suspicious evidence detected".
- **Same result in Docker:** the scam call also gets 2 warnings through the Docker CPU stack.
- **Demo audio:** two **staged, synthetic** calls written for the demo (`scripts/make_demo_calls.py`), with a fictional bank, no real names and no real numbers, voiced with MMS-TTS. No FraudAlign audio is used.
- **Spoken warning audio: not verified.** The recording machine has no speech voice. The video shows the app pausing at each warning and saying on screen that no voice is installed. The English narration is a separate synthetic voice-over (MMS-TTS) and is labelled as such. It is not presented as ClearCall's voice.
- **Video checks:**
  - It was reviewed at low resolution before the final render, and frames across the final render were inspected.
  - No black frames were detected.
  - Audio peaks at −1.5 dB and is loudness-normalised.
  - Captions are burned in.

## Repository readiness (checked 30 Nov 2026)

| Check | Result |
|---|---|
| Branch and commit | `refine/finishing-touches`, latest commit shown by `git log -1` (on top of `7dba6b2`) |
| Remote | `git@github.com:mehr1sh/clearCall.git` |
| Docker CPU path (`docker compose up --build`) | Started; web on **http://localhost:3000** (HTTP 200); API and model service healthy on CPU; a real analysis took 25 s for a 36 s call; no API keys needed |
| `.env.example` | Local defaults and placeholders only; no secrets; `.env` is not committed |
| Not committed | model weights, dataset audio, uploaded recordings, MP4/WebM files, tokens, `.env`, virtual environments (all checked with `git ls-files`) |
| `docker-compose.yml` | Present |
| Setup docs | README (run commands), MODEL_SETUP.md, DATASET_ATTRIBUTION.md, TEST_RESULTS.md, DEMO_GUIDE.md |

**Note for judges and fresh users:** inference cannot run until the models are downloaded. SraVaani 1.0 (and optionally pyannote) are gated on Hugging Face: accept their conditions, then run `scripts/download_models.sh` (see MODEL_SETUP.md). Without the models, the app starts and reports them as unavailable.

## Outstanding

- [ ] Upload `video/clearcall-demo.mp4` to YouTube (Unlisted) and paste the URL above and in the form.
- [ ] Decide whether the form needs a root URL. If it does, do a reviewed merge of `refine/finishing-touches` into `main` first.
- [ ] Optional: have a team member record a human voice-over using `narration-script.md`.
- [ ] Optional: verify audible spoken warnings on a phone or laptop with a voice installed (`docs/SPEECH_VERIFICATION.md`).
