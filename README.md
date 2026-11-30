# ClearCall

**Hear the threat. Understand the risk. Stay in control.**

ClearCall is a privacy-first, voice-powered scam protection companion for elderly citizens, retirees and first-time digital banking users in India. It teaches people to recognise social-engineering phone scams, explains *why* a call is dangerous in plain spoken language, and gives one clear safe action.

> **Prototype for the India Runs on Voice hackathon.** ClearCall analyses **recorded** conversations (sample recordings or a file you import) with two locally running pretrained models, and also offers scripted practice calls. It does **not** capture SIM calls or intercept live cellular calls.

**Quick start (web demo with real models):** `./scripts/setup.sh`, then `./scripts/run_local.sh`, then open http://localhost:3000. Details are below and in [MODEL_SETUP.md](MODEL_SETUP.md), [DEMO_GUIDE.md](DEMO_GUIDE.md), [TEST_RESULTS.md](TEST_RESULTS.md) and [DATASET_ATTRIBUTION.md](DATASET_ATTRIBUTION.md).

---

## 1. Problem and product (Activity 1)

Financial fraud in India increasingly arrives as a conversation: a caller pretends to be the police, a bank or a buyer, creates fear or urgency, isolates the victim ("don't tell your family") and then asks for an OTP, a UPI PIN, a transfer, or the installation of a remote-access app.

**Who it is for:** elderly citizens, retirees and first-time digital banking users, who are often targeted and may be less familiar with how banking apps and UPI actually work.

**Why voice is essential:** the threat itself is spoken, and it happens under pressure. A person in the middle of a frightening call needs short, calm, spoken guidance in their own language, not a dense screen of text. ClearCall therefore:

- speaks every warning aloud in the user's language and shows the same words on screen;
- accepts short spoken commands ("Repeat", "Explain", "What should I do?", "Stop"), with a large button for every one;
- uses simple language, large text and one recommended action per warning.

Scam techniques covered: fake police / digital arrest, bank-official impersonation, fraudulent UPI collect requests and PIN collection, OTP and password requests, fake KYC / account-suspension threats, remote-access app installation, and pressure, urgency, isolation and secrecy.

## 2. The voice-first product (Activity 2)

| Screen | What it does |
|---|---|
| **Setup** (4 steps) | Language (8 Indian languages), text size and speech speed, optional trusted contact, microphone and privacy explanation |
| **Home** | Greeting, protection status, one large **Start Protection** button, Settings, privacy note, clear "Demo prototype" label. Voice: "Start protection" |
| **Scenarios** | Fake police / digital arrest, UPI payment or PIN, Bank KYC / remote access. Voice: "Fake police call", "UPI scam", "Bank KYC scam" |
| **Session** | Sample call plays line by line in the selected language, with live transcript, listening/analysis indicator, highlighted suspicious lines, current risk status, play/pause/restart/mute, and a large Stop button. Voice: "Stop" |
| **Warning** | High Risk or Caution, the exact suspicious sentence, why it is dangerous, one safe action, a "Why this was flagged" list (category and evidence), spoken warning, Repeat / Explain / Stop, and **Call trusted contact**, which opens the dialler and never calls automatically |
| **Settings** | Language, text size, speech speed, trusted contact, microphone information, privacy explanation, Clear temporary data, Clear all personal data (both ask for confirmation) |

### Voice behaviour and fallbacks

- **Spoken output** uses Android `TextToSpeech` (or the browser's speech synthesis on the web) with an installed voice that matches the selected language exactly. If no voice for that language is installed, ClearCall shows the text and says so. It never reads Tamil text with a Hindi voice, for example.
- **Voice commands** use Android's **on-device** `SpeechRecognizer` (Android 12+). ClearCall checks that on-device recognition, and on Android 13+ the language model, is available before opening the microphone. **It never falls back to network recognition.** If on-device recognition is unavailable, the microphone button is disabled with an explanation, and every action stays available as a large button.
- In the **web/Docker build**, voice commands are enabled only where the browser can guarantee on-device processing (Chrome's `processLocally` Web Speech option). Elsewhere they are disabled for the same privacy reason.
- The microphone permission is requested **only when the user presses the microphone button**, after a short explanation. Each press listens for one short command (max 10 seconds), then the recogniser is destroyed. Nothing is stored.
- **Unclear input is never guessed.** No match, several possible commands, or low recogniser confidence all lead to "Sorry, I did not catch that", with a tap alternative and a **Change language** shortcut. Unclear input is never treated as evidence that a call is safe.
- Speech stops when the user presses Stop, leaves the session, or the app goes to the background.

### Scam detection engine

A deterministic, transparent rule engine in `src/engine/detect.ts`, independent of the UI and fully unit-tested.

| Category | Points |
|---|---|
| Authority impersonation | 2 |
| Threats / intimidation | 2 |
| Urgency | 2 |
| Isolation / secrecy | 2 |
| OTP / PIN / password request | 5 |
| Payment demand | 5 |
| Remote-access app installation | 5 |

- **High Risk:** any 5-point category, *or* impersonation together with threats or urgency.
- **Caution:** any other suspicious indicator.
- Otherwise: **"No clear warning detected"**. ClearCall never says a caller is "safe".

Each category counts once per conversation. Every warning lists the matched categories, the exact transcript sentence as evidence, and the recommended action. Each language has its own phrase dictionary (native script plus common romanised forms). English phrases are always checked too, so code-switching such as Hinglish ("aapka OTP batao, account blocked ho jayega") is detected.

### Languages

English, Hindi, Tamil, Telugu, Bengali, Marathi, Kannada and Malayalam. The interface, scenario descriptions, sample conversations, risk labels, warnings, actions, settings, privacy text and voice-command phrases are all translated (`src/i18n/locales/*.ts`). Noto Sans fonts for every script are bundled locally, with no remote font service.

> Translations have **not** yet been validated by native speakers. See [TRANSLATIONS_REVIEW.md](TRANSLATIONS_REVIEW.md).

### Accessibility

- Body text 18px (Normal), 20px (Large) and about 22px (Extra Large), with layouts that reflow at every size. The Android WebView also follows the system font scale.
- Primary buttons at least 56px tall (72px for Start Protection), and every touch target at least 48 × 48px.
- Colour is never the only signal: every risk state pairs colour with an icon and a text label.
- Semantic HTML, `role="alert"` warnings, live status regions, labelled controls and visible focus rings for keyboard and switch access.
- Every sample call has a readable transcript. Warnings are shown, spoken and (on supported devices) vibrated, and never dismiss themselves.
- Respects `prefers-reduced-motion`.

## 3. Impact (Activity 3)

**Intended beneficiaries:** elderly citizens and retirees, first-time digital banking and UPI users, and their families and caregivers (through the trusted-contact feature).

**Behaviour change we aim for:**
1. Recognising pressure tactics (impersonation, threats, urgency, secrecy) as warning signs.
2. Never sharing an OTP, UPI PIN or password, and knowing that receiving money never needs a PIN.
3. Hanging up and verifying through an official number or a trusted person before acting.

### Proposed pilot measurements

> **These are proposed evaluation targets for a future pilot. They are not verified results.** No pilot has been run yet.

| Measure | Target |
|---|---|
| Detection of predefined high-risk scenarios in controlled tests | ≥ 85% |
| Participants correctly identifying the suspicious behaviour after a warning | ≥ 80% |
| Reduction in compliance with simulated OTP, PIN or suspicious-transfer requests vs. a control group | ≥ 30% fewer |
| Completion of the main workflow without assistance | ≥ 90% |
| False warnings on a separate set of legitimate conversations | < 10% |

Planned method: a small supervised study with older adults (with consent), randomised to ClearCall practice vs. no practice, followed by a scripted simulated scam call. We would also build a held-out set of legitimate conversations (bank reminders, family calls, delivery calls) to measure false warnings.

## Recorded-call analysis (audio intelligence pipeline)

```
 React app (phone UI)                Node.js API (server/)                       Python model service (asr/, intelligence/)
 ───────────────────                 ─────────────────────                       ──────────────────────────────────────────
 pick sample / import file
 consent ─── upload (multipart) ──▶ 1 session + temp dir (token-owned)
                                    2 validate: magic bytes, ffprobe, size, duration
                                    3 FFmpeg → 16 kHz mono PCM WAV
                                      (stereo inspected: different speakers → per channel)
                                    4 ──────────── WAV ────────────────────────▶ SraVaani 1.0 (CUDA/CPU)
                                                                                  silence-only chunking, word timestamps,
                                      ◀──── words + times (original script) ───── original script, no translation
                                      (optional, in parallel) ── WAV ──────────▶ pyannote Community-1 (diarization
                                      ◀──── anonymous speaker turns ──────────── service :8002, separate venv)
                                    5 segments at real pauses → speakers aligned
                                      to words → rolling windows (3–6 utterances)
                                    6 ─── windows + segments (one batch) ──────▶ Yama Indic schema 2.0: 10 yes/no signals
                                      ◀──── P(yes) + intent choices ──────────── + 4 choice axes (requested action,
                                                                                  pressure, claimed identity, verification)
                                    7 risk policy 2.0.0 (src/engine): keywords +
                                      Yama + intents, negation/quotation layer,
                                      speaker roles, chronological dedup
                                    8 guidance keys → 8 locale files
 ◀──── SSE: real stage events ──────
 ◀──── results JSON ───────────────
 play original audio (Range) ◀─────  /audio
 transcript + warnings on the
 audio clock; pause → speak warning
 (SpeechSynthesis) → resume
 End/Clear ───── DELETE ──────────▶ temp dir + results removed
```

**Responsibilities stay separate:**
- **SraVaani** transcribes.
- **Yama** classifies what the transcript means.
- **The existing TypeScript risk engine** combines Yama's classifications with explicit phrases. Scoring is unchanged from the practice mode: 2 points each for impersonation, threat, urgency, isolation and link; 5 points each for credential, payment and remote access. High Risk means any 5-point category, or impersonation together with threat or urgency.
- **The guidance generator** selects fixed, translated sentences. No advice is generated.

How evidence is decided (risk policy 2.1.0, root causes in [evaluation/diagnostics/ROOT_CAUSES.md](evaluation/diagnostics/ROOT_CAUSES.md): `src/engine/policy.ts`, `fusion.ts`, `polarity.ts`; contract in [docs/CONTRACT.md](docs/CONTRACT.md)):
- **Accepting evidence:** a category counts for an utterance if a keyword matches **and** Yama supports it (P ≥ 0.5), or if Yama is strongly confident (P ≥ 0.85, also when its choice answer for that utterance names the same category). Keywords alone never count, so mentioning a bank or an OTP is not enough.
- **Intent gate:** money evidence needs Yama's `requested_action` to be an unverified transfer or a payment approval. School fees, bills, refunds, payment status and payments to a known person contribute nothing. An unverified payment on its own is capped at Caution.
- **Negation and quotation:** a deterministic layer marks each utterance positive, negated ("never tell anyone your PIN"), quoted ("the caller asked me for my OTP") or refused ("मैं OTP नहीं बताऊँगी"). Only positive evidence counts; the rest is kept in the result for traceability.
- **Who acts on what (2.1):** a speaker describing their own payment ("I'll transfer it to your usual account") is not a request. Paying through the payee's own website or app is not a suspicious link, but a link the caller sends or a UPI ID the caller gives stays suspicious. "Hang up and call the official number" is never treated as pressure. A message saying an OTP arrived is not a request to share it.
- **Speakers:** with optional diarization, utterances get anonymous speakers ("Speaker 1 / 2"). Nobody is called the caller unless the user marks them, or a dataset annotation does. Words from a speaker marked as recipient never count as a caller's request.
- **Institutional claims:** "this is your bank" on its own is held back. It counts, with its original timestamp, only once another suspicious tactic appears.
- **When to warn:** a warning is raised only when the risk level rises or a new unsafe request appears. Warning IDs are stable, and repeated evidence never re-announces.
- **Uncertainty:** when evidence rests on the model alone with moderate confidence, the warning uses uncertain wording.
- **Timing:** each warning is timed at the end of the sentence that caused it, so it plays at that point in the recording, not at the start.

**API** (`server/api/routes.ts`): every session call needs the token returned on creation.

| | |
|---|---|
| `POST /api/sessions` | multipart `file` (+ `language`), or JSON `{sampleId}` → `202 {sessionId, token}` |
| `GET /api/sessions/:id/status` · `/events` (SSE) | the real current stage |
| `GET /api/sessions/:id/results` | contract v2 `AnalysisResult`, validated with zod before sending: segments (word times, speaker), windows with scores and intents, speakers, diarization status, every evidence item with its id and polarity, warnings referencing evidence ids, policy version and thresholds, models, timings |
| `GET /api/sessions/:id/audio` | the original upload for playback (Range support) |
| `POST /api/sessions/:id/speakers` | `{speakerId, role}`: the user marks who the caller is; the result is re-evaluated (deterministic, no model call) |
| `DELETE /api/sessions/:id` | deletes audio, transcript and results immediately, and stops any analysis still running |
| `GET /api/health` | readiness: model, diarization and device status and active analyses (no paths or tokens), shown in Settings → About → System status |
| `GET /api/samples` · `GET /api/samples/:id/audio` | local demo recordings with neutral names (no labels) · preview audio |

**Models** (details in [MODEL_SETUP.md](MODEL_SETUP.md)):
- [SraVaani 1.0](https://huggingface.co/ARTPARK-IISc/SraVaani-1.0): MIT, gated. Accept its conditions on Hugging Face first.
- [Yama Indic](https://huggingface.co/LatentAILabs/yama-indic): Apache-2.0.
- Optional: [pyannote speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) (CC-BY-4.0, gated) for speaker turns; see [diarization/README.md](diarization/README.md).
- All run locally. There is no training, no fine-tuning, no paid API, no Whisper fallback and no generative LLM.

**Dataset:**
- FraudAlign-MCS (CC BY-NC 4.0, gated): access is pending, so we use its 24 public gallery clips locally.
- 8 staged legitimate calls, synthesised with MMS-TTS (with the 24 clips: the regression set).
- 60 new synthetic calls (30 scam, 30 legitimate hard negatives) split by script group into validation and a held-out test set. See [evaluation/README.md](evaluation/README.md) and [TEST_RESULTS.md](TEST_RESULTS.md).
- See [DATASET_ATTRIBUTION.md](DATASET_ATTRIBUTION.md).

**Hardware:**
- **GPU:** any NVIDIA card with at least 6 GB, used automatically. SraVaani and Yama peak at 3.6 GB; with diarization the whole device peaked at 6.3 GB on an RTX 4060 8 GB. A one-minute call takes about 4 s (about 5.5 s with diarization).
- **CPU:** works, but slower: about 38–78 s per one-minute call, mostly Yama.
- **Disk:** about 2.1 GB for the models.

### Running the audio demo

**Native (recommended, uses the GPU):**
```bash
./scripts/setup.sh        # venv + deps, npm install, model download, real smoke tests
./scripts/run_local.sh    # model service :8001, API :8787, web :3000
DIARIZE=1 ./scripts/run_local.sh   # also the optional diarization service :8002 (needs .venv-diar)
```
Then open http://localhost:3000. On desktop the app appears in a 390 × 844 phone frame, with a panel showing backend and model status. Add `?frame=0` for the bare app.

**Docker Compose** (web on :3000 → api → ml; download the models into `./models` first):
```bash
docker compose up --build                                                   # CPU
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build   # NVIDIA GPU (Container Toolkit)
```
- The API is reached at the same origin, `/api`, proxied by nginx. Override it with `VITE_API_BASE` at build time.
- Model readiness is reported in the app. The containers stay healthy even if a model is not yet available.

**Importing a recording:**
1. Start Protection → **Import an audio file**.
2. Choose a WAV, MP3, M4A, AAC, FLAC or OGG file (up to 25 MB and 5 minutes; set `MAX_UPLOAD_MB` and `MAX_DURATION_SECONDS` to change this). You can preview it before uploading.
3. Pick a language or leave it on Auto, read the consent notice, then **Analyse this recording**.

**Evaluating:**
- `npx tsx scripts/evaluate.ts run --set regression|validation|test` sends that set through the running API.
- Then `report --set <set>` (metrics with raw counts and 95 % intervals) or `sweep` (validation only; it refuses the test set).

### Privacy of the audio pipeline

- **Upload:** the recording **leaves the browser** and is uploaded to the ClearCall backend, which runs locally. The consent screen says so and shows the backend address.
- **Third parties:** nothing is sent to any third-party service. There is no external speech API, no inference API, no analytics and no accounts.
- **Storage:** audio, the converted WAV, the transcript and results live only in a per-session temporary folder with mode 700, and in memory. They are deleted when the session ends or is cleared, when the page closes, after 30 minutes of inactivity, and on server start-up.
- **Logs:** request logging is off. Neither the API nor the model service logs transcripts or audio, and nginx does not log `/api` requests, whose URLs carry tokens.
- **Demo cache:** the optional cache (`DEMO_CACHE=1`) stores results only for bundled sample files, keyed by SHA-256, and is labelled in the UI. It is never used for uploads.

### Known limitations of the audio pipeline

- **Recorded calls only.** There is no live call capture. Real-time VoIP analysis is future work: stream audio frames, use a streaming ASR variant, and use the same risk engine on rolling windows.
- **Speaker attribution:** optional and imperfect (73–79 % of words assigned correctly on synthetic calls). Without a role chosen by the user, evidence can still come from the recipient's own words.
- **False warnings:** on the new synthetic holdout no legitimate call was rated High (0/18), but 3/18 got a Caution, and 1 of 18 scams was missed. See TEST_RESULTS.md.
- **Spoken warnings:** they need a speech voice for the chosen language on the device. Without one, ClearCall shows the warning as text and says so. Audible output has not been verified on the development machine.
- **Small, synthetic evaluation:** all recordings are TTS. Telephone audio is only simulated, with no real phone-line recordings. Results overstate real-world accuracy.
- **Language coverage:** ASR was tested only on Hindi, Hinglish and English. The model card reports weaker accuracy for some languages.
- **Detection language:** detection keywords exist for the 8 interface languages, while Yama's English questions work across Indian languages.


---

## Architecture

```
┌─────────────────────────── React + TypeScript (src/) ───────────────────────────┐
│ screens/      Setup · Home · Scenarios · Session · Warning · Settings            │
│ components/   design-system UI · VoiceCommand (push-to-talk) · preference pickers│
│ engine/       detect.ts (scoring) · commands.ts (voice-command parser)  ← pure   │
│ i18n/         8 locale modules: UI, categories, commands, keywords, scripts      │
│ lib/speech/   typed plugin interface + safe wrappers (never throw)               │
│ state/        preferences context → @capacitor/preferences                       │
└──────────────┬─────────────────────────────────────────────┬────────────────────┘
               │ Capacitor bridge                            │ browser
┌──────────────▼──────────────────────────────┐  ┌───────────▼────────────────────┐
│ Android (android/)                          │  │ Web / Docker                   │
│ ClearCallSpeechPlugin.kt                    │  │ lib/speech/web.ts              │
│  · TextToSpeech (offline voice, exact lang) │  │  · speechSynthesis             │
│  · SpeechRecognizer (on-device only)        │  │  · SpeechRecognition only with │
│  · RECORD_AUDIO runtime permission          │  │    processLocally (on-device)  │
│  · ACTION_DIAL for trusted contact          │  │ nginx on :3000                 │
│  · stops on pause, releases on destroy      │  │                                │
│ SharedPreferences (prefs only, no backup)   │  │ localStorage (prefs only)      │
└─────────────────────────────────────────────┘  └────────────────────────────────┘
```

The plugin exposes `speak`, `stopSpeaking`, `startCommandRecognition`, `stopCommandRecognition`, `getSpeechCapabilities`, `getAvailableLanguages` and `dial`. Every JS call is wrapped so that a native failure resolves to an "unavailable" result instead of crashing the UI.

Android specifics: app ID `in.clearcall.app`, minSdk 24, target/compile SDK 36 (Capacitor 8), Kotlin, light system bars on the `#F7F8F6` canvas, Android 12+ splash screen, adaptive launcher icon, hardware back button (steps back through setup and screens, ends a session from the session or warning screen, and exits from Home), and speech or listening stops when the app is paused.

## Privacy

- No call recording, call interception, call-log, contacts, phone-state or telephony permissions.
- **The Android app has no INTERNET permission** (explicitly removed in the manifest), so it cannot upload anything.
- No accounts, analytics, tracking SDKs or API keys. The Android app's practice mode has no backend. Recorded-call analysis uses the local ClearCall backend described above.
- Conversations, transcripts, audio and detection results are kept only for the current session and are deleted when it ends.
- Only these are persisted, on the device: language, text size, speech speed, optional trusted contact, and whether setup is complete. Android backup and device transfer are disabled for this data.
- **Clear all personal data** removes all of it and returns to setup.

## Running it

### Web development
```bash
npm install
npm run dev            # http://localhost:5173
```

### Docker (for judges)
```bash
./scripts/download_models.sh && ./scripts/fetch_public_samples.sh
docker compose up --build
# open http://localhost:3000
```
No paid API keys are needed. `.env.example` lists the optional settings.

### Android
Requirements: Node 22+, JDK 21, Android SDK 36 (or Android Studio).
```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
**APK output:** `android/app/build/outputs/apk/debug/app-debug.apk`

No local Android toolchain? Build it in Docker instead:
```bash
./scripts/build-apk-docker.sh
```

Install on a device: `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`

### Checks
```bash
npm run typecheck      # TypeScript
npm run lint           # oxlint
npm test               # vitest: engine, commands, UI flows
npm run build          # production web build
```
See [TEST_RESULTS.md](TEST_RESULTS.md) for the latest run.

## Known limitations

- **Recorded calls only:** ClearCall analyses sample or imported recordings and scripted practice calls. Live call interception is outside this prototype and would raise legal, platform and privacy questions.
- **Voice availability depends on the device.** Many phones lack offline TTS voices or on-device recognition models for some Indian languages. In that case ClearCall shows text and tap controls instead.
- On-device command recognition requires Android 12+. Per-language model checks need Android 13+.
- The rule engine is keyword-based: it is transparent and deterministic, but can miss novel phrasing and may flag some legitimate calls. The proposed pilot measures exactly this.
- Translations and romanised phrase lists need native-speaker review before production.
- The debug APK is unsigned for release. Publishing requires a release keystore, which is not included and must never be committed.
- The APK has been built, but it has not been tested on a physical Android device, and TalkBack has not been tested on a device.

## Project layout

```
src/engine/            detection, recorded-call fusion, guidance, command parsing (pure, tested)
src/analysis/          API contract shared by server and app
server/                Node API: validation, FFmpeg, sessions, pipeline, SSE
asr/, intelligence/    Python model service: SraVaani + Yama
datasets/              manifest + staged legit scripts (audio gitignored)
src/i18n/locales/      en, hi, ta, te, bn, mr, kn, ml
src/lib/speech/        plugin interface, web implementation, safe wrappers
src/screens/           the six screens
src/test/              UI flow tests
android/app/src/main/java/in/clearcall/app/ClearCallSpeechPlugin.kt
scripts/               Docker-based APK build
docker/, Dockerfile, docker-compose.yml
```
