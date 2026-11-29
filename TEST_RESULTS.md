# Test results

Latest run: 2026-11-30, on Linux (Node 26, Docker 29). Every result below comes from a command that was actually run.

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass, 0 errors |
| Lint | `npm run lint` (oxlint) | Pass: 0 errors, 6 warnings. The warnings are React Fast Refresh style hints, plus one `set-state-in-effect` hint on an async speech callback |
| Unit and UI tests | `npm test` (vitest + Testing Library, jsdom) | **117 / 117 passed** in 3 files |
| Web production build | `npm run build` | Pass |
| Docker | `docker compose up --build` | Pass. `http://localhost:3000/` returns the ClearCall app (HTTP 200), and `/some/route` falls back to the app (HTTP 200) |
| Android sync | `npx cap sync android` | Pass |
| Android debug build | `./gradlew clean assembleDebug` (in the `scripts/android-builder.Dockerfile` container: JDK 21, SDK 36) | **BUILD SUCCESSFUL**, with no Kotlin warnings |
| APK manifest | `aapt2 dump badging` | Package `in.clearcall.app`, label "ClearCall". Permissions: only `RECORD_AUDIO` (plus AndroidX's internal `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`). **No INTERNET.** `allowBackup=false` |

APK: `android/app/build/outputs/apk/debug/app-debug.apk` (about 7.1 MB)

## What the automated tests cover

`src/engine/detect.test.ts`
- Scoring model: the 2/5-point weights, the High Risk rule (any critical category, or impersonation plus threat or urgency), Caution, categories counted once, and never "safe".
- Word-boundary matching (`pin` does not match `spinning`), and Hinglish code-switching detection.
- No warning on an ordinary conversation, and user lines are ignored.
- Evidence records the exact sentence, line index and matched phrase.
- **All 3 scenarios × 8 languages:** the risk level after every line matches the expected escalation, and the expected category is matched on each key line.

`src/engine/commands.test.ts`
- Natural phrasing, no guessing on no match, conflicting matches or low confidence, screen-specific allowed commands, fallback to later recogniser alternatives, and English commands working while another language is selected.
- **All 8 command dictionaries:** every phrase maps back to its own command only.

`src/test/app.test.tsx` (full app, speech plugin replaced with a controllable fake)
- Preferences: corrupted values are rejected. Only the 5 allowed fields are stored, and they are restored on the next launch.
- Journey: setup (with trusted contact) → Home → scenario → transcript progression → High Risk warning with category, evidence and spoken text → Call contact (dialler only) → Explain → Stop → Home.
- The police scenario plays in Hindi, with a Hindi warning.
- Voice: microphone explanation shown before the first recording, scenario selected by voice, unclear input (asks to repeat and offers Change language), low confidence treated as unclear, permission denied.
- Speech unavailable: the microphone is disabled without on-device recognition, while tap controls keep working. The warning is shown as text when no voice is installed.
- Settings: switching the interface language, Clear all personal data (returns to setup and wipes stored data), and cancelling the confirmation keeps data.

## Layout checks (headless Chromium against the Docker build)

| Viewport | Language and text size | Screens | Horizontal scroll | Status-row overlap | Clipped text |
|---|---|---|---|---|---|
| 360 × 760 | Tamil, Extra Large | Home, Scenarios, Session, Warning | none | none | none |
| 360 × 760 | Malayalam, Extra Large | same | none | none | none |
| 360 × 760 | English, Extra Large | same | none | none | none |
| 390 × 844 | Hindi, Large | same | none | none | none |
| 390 × 844 | Bengali, Normal | same | none | none | none |
| 390 × 844 | Marathi, Extra Large | same | none | none | none |
| 800 × 360 landscape | Telugu, Extra Large | same | none | none | none |
| 1280 × 860 | Kannada, Normal | same | none | none | none |
| 360 × 760 | Tamil setup, Extra Large | Setup steps 1–2 | none | none | none |

Problems found by these checks and fixed:
- The session status row was cramped at Extra Large. It now wraps onto two lines.
- The Stop button overflowed at 360px in Tamil. The playback row now wraps.
- The warning footer split Malayalam words letter by letter. It now uses an auto-fit grid, and on narrow screens at Extra Large it sits at the end of the page instead of covering the warning.
- The voice bars collided with the warning heading. The heading row now wraps.

## Not tested (environment limits)

- **Physical Android device / emulator:** no device or emulator was available. The APK builds and its manifest was inspected, but TextToSpeech, on-device SpeechRecognizer, the permission prompt, the back button, the splash screen and TalkBack have **not** been tried on a device.
- **Android system font scale:** not tested on a device. The in-app Extra Large setting (about 22px body text) was tested in the browser.
- **Real speech input:** headless browsers cannot produce speech. Recognition paths were tested with the fake plugin.
