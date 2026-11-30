# Narration script: ClearCall demo video

Final video: `clearcall-demo.mp4`, 2:52.00 long. Times below are positions in the final video, taken from the render timeline (`video-source/timeline.json`).

**About the voice:** the narration is synthetic speech generated locally with Meta's MMS-TTS English model (`facebook/mms-tts-eng`, CC BY-NC 4.0). It is a voice-over for the video, **not** ClearCall's own spoken warning. ClearCall's warnings use the device's speech voice; the recording machine had none, and the video shows the app's honest 'voice not installed' message. If a team member records a human voice-over later, keep these timings.

The Hindi call audio in the product section is the real audio of two staged, synthetic demo calls (fictional names, fictional bank, no real numbers), played exactly where the app played it. English translations of those lines are shown on screen.

## Sections

| From | To | What is on screen |
|---|---|---|
| 0:00.00 | 0:30.00 | Animated opening (original SVG): Meera receives a call from a fictional 'Sahyog Bank'; chips Impersonation, Urgency, OTP request; she pauses to verify; transition to the ClearCall brand card. Label on screen: 'Illustrative scam scenario · fictional bank'. |
| 0:30.00 | 0:44.80 | Real screen recording: Home → Import a recording → staged demo call 1 (file name, duration, preview, consent) → real processing stages. |
| 0:44.80 | 1:39.20 | Real screen recording: protection session. The call audio (Hindi) plays; English translations appear beside the phone. Real warnings: High at 0:11.6 of the call (impersonation + urgency) and at 0:28.3 (OTP request); playback pauses at each, the card shows what was said, why and what to do, and notes that no speech voice is installed. Then the warning card and analysis details. |
| 1:39.20 | 2:02.70 | Real screen recording: staged demo call 2 (school fee, paid on the school's own portal) → processing → playback → 'No strong suspicious evidence detected'. |
| 2:02.70 | 2:19.20 | Card: How it works (FFmpeg → SraVaani → optional pyannote → Yama Indic → risk engine). |
| 2:19.20 | 2:31.00 | Card: Privacy and honest limits. |
| 2:31.00 | 2:44.00 | Card: Early evaluation (independent synthetic holdout, clean calls: 11/12 scams warned, 10/12 High; 0/12 ordinary calls High; 2/12 Caution) with the caveat. |
| 2:44.00 | 2:52.00 | Closing animation: ClearCall, tagline, Team Resonants, repository. |

## Narration lines

| Start | End | Line |
|---|---|---|
| 0:01.00 | 0:03.94 | Meera is at home when her phone rings. |
| 0:07.50 | 0:13.53 | The caller says he is from her bank, warns that her account will be blocked today, and asks for the OTP. |
| 0:17.00 | 0:25.26 | A convincing phone call can use authority, urgency and fear to pressure someone into sharing confidential information. |
| 0:25.60 | 0:32.61 | ClearCall analyses recorded conversations, spots these tactics, and gives one clear next step. |
| 0:32.90 | 0:40.84 | This is the real ClearCall app, on a local backend with real models. We import a staged call made for this demo. |
| 0:41.00 | 0:46.14 | The analysis runs locally, stage by stage, on the actual recording. |
| 1:28.72 | 1:35.28 | At each warning, ClearCall pauses the call, shows the exact sentence, explains the risk, and gives one safe action. |
| 1:35.48 | 1:42.07 | This computer has no speech voice installed, so the app shows the warning as text, and says so. |
| 1:42.27 | 1:47.61 | Now an ordinary call, about paying school fees on the school's own portal. |
| 1:55.60 | 2:01.79 | No strong suspicious evidence. ClearCall does not flag every call that mentions money. |
| 2:03.20 | 2:18.67 | Under the hood: FFmpeg prepares the audio, SraVaani transcribes Indian languages, optional pyannote separates speakers, Yama Indic reads the intent, and a rule-based risk engine decides, with traceable evidence. |
| 2:19.60 | 2:30.21 | It runs on a local backend with no paid APIs. Audio and transcripts are temporary. Today, ClearCall analyses recorded calls; it does not intercept phone calls. |
| 2:31.40 | 2:43.22 | On a small synthetic test set, 11 of 12 scam calls got a warning, and no ordinary call was rated High Risk. Next: real, consented recordings and a pilot with older adults. |
| 2:45.20 | 2:50.03 | ClearCall. Hear the threat. Understand the risk. Stay in control. |
