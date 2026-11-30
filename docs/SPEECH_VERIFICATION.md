# Spoken-warning verification

Automated tests (`src/lib/speech/web.test.ts`, `src/lib/warningPlayback.test.ts`,
`src/components/SpeechPreview.test.tsx`) use a **mocked** speech engine and media player.
They check the logic (voice choice, outcomes, pause/resume rules). They do **not** show that a
warning can be heard. Use the manual checks below for that.

## What was checked on the development machine (Linux, 2026-11-30)

- No `espeak-ng`, `espeak`, `spd-say` or speech-dispatcher modules are installed. No system packages were installed.
- Playwright Chromium (chromium-1248, headless, `--enable-speech-dispatcher`): `speechSynthesis` exists,
  `getVoices()` returns 0 voices both at first and after waiting 3 s for `voiceschanged`, and
  `speak()` fails with `synthesis-failed` and no `onstart`.
- Result: **no audible speech test was possible here.** On such a browser ClearCall reports
  "Voice not installed" (status `unavailable`), `speak()` resolves `outcome: 'no-voice'`, and warnings
  are shown as text only. Audible output has not been verified by this work.

## Desktop Chrome (Windows / macOS / Linux)

1. Check voices: open DevTools on any page and run
   `speechSynthesis.getVoices().map(v => v.lang + ' ' + v.name)` (run it twice; the first call may be empty).
   - Windows: Settings > Time & language > Speech > Add voices (e.g. Hindi, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam where offered).
   - macOS: System Settings > Accessibility > Spoken Content > System voice > Manage Voices.
   - Linux: install `speech-dispatcher` + `espeak-ng` and start Chrome with `--enable-speech-dispatcher`.
   - Chrome also offers "Google ..." network voices for some languages (these are not local).
2. Start ClearCall (`npm run dev`), open Settings, select a language.
3. Expected status: "Voice available" (exact locale e.g. `hi-IN`), "Using fallback voice (hi-XX)" for a
   same-language voice from another region, or "Voice not installed" when no voice of that language exists.
4. Press **Test voice**. Expected: you hear the sentence in that language and see "Test finished. Did you hear it?".
   If the status said "Voice not installed", the button is disabled and nothing in another language is spoken.
5. Recorded session: analyse a recording with a warning. When the warning time is reached:
   recording pauses, warning text is shown, warning is spoken, recording resumes after speech.
6. Repeat step 5 and press **Pause** while the warning is being spoken: speech stops, recording stays paused.
7. Repeat and press **End**: speech stops, nothing resumes.
8. Repeat and switch to another tab during speech: speech stops; on return the recording stays paused until you press play.
9. Seek back before a warning and play: the warning is spoken again once; without seeking back it is not repeated.

## Android Chrome (web build) and the Android app

1. Settings > System > Languages & input > Text-to-speech output: choose "Speech Services by Google",
   tap the gear > Install voice data, install the Indian languages needed. Press "Play" there to confirm audio.
2. Make sure media volume is up and the phone is not in silent mode for media.
3. Open ClearCall in Chrome (or the app). Note: Chrome may refuse to speak until the user has tapped the page;
   ClearCall reports this as "Speech did not start" (`outcome: 'timeout'`, onstart never fired).
4. Perform steps 2-9 of the desktop procedure. Expected results are the same.
5. Native app: voice status comes from the plugin's capability report (available / not installed / unsupported);
   voice names and the regional fallback label are only shown in the browser build.

Record for each run: device, OS, browser version, language, voice name shown, and whether speech was audible.
