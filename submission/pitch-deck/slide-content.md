# ClearCall pitch deck: slide content and speaker notes

Source of truth for layout: `source/build.mjs`. Deck: `clearcall-pitch-deck.pptx` / `.pdf` (8 slides, 16:9).

## 1. Cover

- Build for Bharat · Round 2
- **ClearCall**
- Hear the threat. Understand the risk. Stay in control.
- Voice-first protection against social-engineering and financial scams.
- Team Resonants
- Theme: Everyday access for all
- Visual: real app home screen (app-home.png) in a phone frame.

**Speaker notes:** ClearCall is a voice-first assistant that helps people recognise social-engineering and financial scams in a phone conversation. We are Team Resonants, building for the theme Everyday access for all. Our promise is simple: hear the threat, understand the risk, and stay in control.

## 2. The problem and users

Title: Scams hide inside a normal-sounding call

Social-engineering scams exploit trusted identities, urgency, fear and confusion during phone conversations. The user may not recognise that a normal-looking bank or government conversation is becoming a request for confidential information or an unsafe financial action.

Primary users:
- Older adults
- Retirees
- First-time digital banking users
- Less digitally confident users

Callout: Voice is essential because the manipulation happens inside the spoken conversation.

Visual: illustration of an older woman receiving a scam call (still-woman-call.png), with chips: Impersonation · Urgency · OTP request.

**Speaker notes:** Scam callers borrow the voice of a bank or a government office and then add urgency and fear. For an older adult or a first-time digital banking user, the moment the call turns into a request for an OTP or a payment is easy to miss. That moment happens in speech, which is why ClearCall works on the voice of the call itself.

## 3. The solution

Title: From call audio to a clear, safe next step

Flow: Recorded call audio › Transcription › Contextual understanding › Suspicious-activity detection › Clear warning › Safe next action

Key point: ClearCall explains the caller's behaviour, not just a suspicious number.
- The warning names what was asked and how pressure was applied.
- Playback pauses at the moment the evidence is heard.
- Guidance ends with a safe action the user can take.

Visual: real app screens, warning card (app-warning.png) and session view (app-session.png).

**Speaker notes:** ClearCall takes recorded call audio, transcribes it, understands what is being asked, detects suspicious activity and turns it into a clear warning with a safe next action. The key difference is that we explain the caller's behaviour, not just flag a suspicious number. These are real screens from the prototype: the warning card and the session view with the transcript.

## 4. How ClearCall works

1. Audio ingestion and validation
2. FFmpeg normalisation
3. SraVaani 1.0 transcription: original language and script (SPEECH)
4. Optional pyannote speaker diarization: anonymous speakers; never identifies the caller by itself
5. Yama Indic contextual classification: what is asked, pressure, claimed identity (MEANING)
6. TypeScript risk engine: rules; every warning cites its evidence (DECISION)
7. Evidence-based guidance: fixed, translated sentences in 8 languages
8. Synchronised warning in ClearCall: pauses playback at the moment the evidence is heard

Speech: SraVaani 1.0 · Meaning: Yama Indic · Decision: rule-based risk engine (not a model)

**Speaker notes:** Audio is validated and normalised with FFmpeg, then SraVaani 1.0 transcribes it in the original language and script. Optional pyannote diarization separates anonymous speakers, and Yama Indic classifies what is being asked, the pressure applied and the identity claimed. The final decision is made by a TypeScript rule engine, so every warning cites its evidence, and the app pauses playback at the moment that evidence is heard.

## 5. Prototype and actual evidence

Title: Working prototype and actual evidence

Visuals: app-session.png ("Scam call: warning") and app-ordinary.png ("Ordinary call: no warning").

Results card: Independent synthetic holdout (clean calls: 12 scam, 12 legitimate), policy v2.1
- 11/12 scam calls received a warning
- 10/12 scam calls rated High Risk
- 2/12 legitimate calls received Caution
- 0/12 legitimate calls rated High Risk

Small synthetic evaluation set; preliminary results, not real-world accuracy.

**Speaker notes:** This is the working prototype: on the left, a scam call with the transcript and a warning; next to it, an ordinary call where ClearCall reports no strong suspicious evidence. On an independent synthetic holdout of 12 scam and 12 legitimate clean calls with policy v2.1, 11 of 12 scam calls received a warning and none of the legitimate calls was rated High Risk. This is a small synthetic set, so these are preliminary results, not real-world accuracy.

## 6. Technology and dependencies

App and services:
- React + TypeScript (mobile-first, Capacitor-compatible)
- Node.js backend
- Python + PyTorch
- FFmpeg
- Docker Compose

Open models:
- SraVaani 1.0 (ARTPARK-IISc, MIT, gated: accept access conditions)
- Yama Indic (LatentAILabs, Apache-2.0)
- pyannote Community-1 (optional, CC-BY-4.0, gated)

Points:
- No paid inference API
- No model training
- Local model inference on a backend (models do not run inside the APK)
- GPU recommended for speed: about 4 s per one-minute call on an RTX 4060 laptop GPU
- CPU Docker mode supported but slower: about 38 s per one-minute call
- Model downloads require accepting the relevant model access conditions

**Speaker notes:** The app is React and TypeScript, mobile-first and Capacitor-compatible, backed by Node.js and a Python and PyTorch model service, packaged with Docker Compose. We use open models only: SraVaani 1.0 for speech, Yama Indic for meaning, and optional pyannote for diarization, with no paid inference API and no model training. Inference runs locally on a backend: about 4 seconds per one-minute call on a laptop GPU, or about 38 seconds in CPU Docker mode.

## 7. Privacy, limitations and safeguards

Privacy model:
- Processing on a locally run backend for the prototype
- Audio and transcript stored temporarily
- Session cleanup: end, cancel, expiry, restart
- No permanent call-history archive
- No paid external transcription APIs
- No ordinary SIM-call interception

Current limits:
- Recorded-call analysis, not live SIM interception
- Primarily evaluated on synthetic audio
- Speaker-role attribution remains experimental
- Indian-language performance needs broader validation
- Spoken output depends on installed voices

**Speaker notes:** For the prototype, processing happens on a locally run backend, audio and transcripts are kept only temporarily and are cleaned up when a session ends, is cancelled, expires or the server restarts. We do not keep a call-history archive, use paid transcription APIs or intercept ordinary SIM calls. We are also clear about limits: this is recorded-call analysis, evaluated mainly on synthetic audio, and speaker roles and Indian-language performance still need broader validation.

## 8. Launch plan and impact

Stage 1, Strengthen:
- Improve Hindi/Hinglish accuracy
- Reduce legitimate-call false warnings
- Test with real consented call recordings
- Review translations with native speakers
- Validate the accessible user experience

Stage 2, Controlled pilot:
- Pilot with older adults and first-time digital banking users
- Measure warning comprehension, safe-action recognition, false alerts and task completion

Stage 3, Broaden carefully:
- Evaluate in-app VoIP calling and appropriate telephony partnerships
- Complete privacy, security and operational reviews before broader rollout

Proposed targets (not achieved), from README "Proposed pilot measurements":
- At least 85%: detection of predefined high-risk scenarios (controlled tests)
- At least 80%: identify the suspicious behaviour after a warning
- At least 30% fewer: comply with simulated OTP, PIN or transfer requests vs. control
- At least 90%: complete the main workflow unassisted
- Under 10%: false warnings on legitimate conversations

Tagline: Hear the threat. Understand the risk. Stay in control.

**Speaker notes:** Stage 1 strengthens the prototype: better Hindi and Hinglish accuracy, fewer false warnings on legitimate calls, real consented recordings and native-speaker review of translations. Stage 2 is a controlled pilot with older adults and first-time digital banking users, and Stage 3 evaluates in-app VoIP calling and telephony partnerships only after privacy, security and operational reviews. The targets on the right are proposed pilot targets; none has been achieved yet.
