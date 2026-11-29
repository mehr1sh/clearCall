# ClearCall

**Hear the threat. Understand the risk. Stay in control.**

ClearCall is a privacy-first, voice-powered scam protection companion for elderly citizens, retirees and first-time digital banking users in India. It teaches people to recognise social-engineering phone scams, explains *why* a call is dangerous in plain spoken language, and gives one clear safe action.

> **Prototype for the India Runs on Voice hackathon.** ClearCall plays *sample* conversations. It does not and cannot listen to, record or intercept real phone calls.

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
- No backend, accounts, analytics, tracking SDKs or API keys.
- Conversations, transcripts, audio and detection results live only in memory for the current session and are dropped when it ends.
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
docker compose up --build
# open http://localhost:3000
```
No `.env` file or keys are needed. `.env.example` lists the only optional variable.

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

- **Demo only:** sample conversations, not real calls. Real-time call analysis is outside this prototype and would raise legal, platform and privacy questions.
- **Voice availability depends on the device.** Many phones lack offline TTS voices or on-device recognition models for some Indian languages. In that case ClearCall shows text and tap controls instead.
- On-device command recognition requires Android 12+. Per-language model checks need Android 13+.
- The rule engine is keyword-based: it is transparent and deterministic, but can miss novel phrasing and may flag some legitimate calls. The proposed pilot measures exactly this.
- Translations and romanised phrase lists need native-speaker review before production.
- The debug APK is unsigned for release. Publishing requires a release keystore, which is not included and must never be committed.
- The APK has been built, but it has not been tested on a physical Android device, and TalkBack has not been tested on a device.

## Project layout

```
src/engine/            detection + command parsing (pure, tested)
src/i18n/locales/      en, hi, ta, te, bn, mr, kn, ml
src/lib/speech/        plugin interface, web implementation, safe wrappers
src/screens/           the six screens
src/test/              UI flow tests
android/app/src/main/java/in/clearcall/app/ClearCallSpeechPlugin.kt
scripts/               Docker-based APK build
docker/, Dockerfile, docker-compose.yml
```
