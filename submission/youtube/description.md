# YouTube title

ClearCall | Voice-first Scam Protection for India | Build for Bharat Round 2

# Description (paste as is)

ClearCall is a voice-first social-engineering protection prototype built by Team Resonants for Build for Bharat Round 2 (theme: Everyday access for all).

ClearCall analyses recorded conversations, transcribes Indian-language speech, identifies suspicious requests and pressure tactics, and explains the next safe action.

The prototype uses locally run pretrained speech and classification models (SraVaani 1.0, Yama Indic, optional pyannote Community-1) with an evidence-based risk engine. No paid inference APIs and no model training.

Current prototype limitation: it analyses recorded call audio and does not yet intercept ordinary cellular/SIM calls.

What you see in the video:
0:00 Illustrative scam scenario (original animation, fictional bank)
0:30 The real ClearCall app analysing a staged recorded call on a local backend
0:45 Warnings at the moment the evidence is heard: impersonation, threat, OTP request
1:39 An ordinary payment conversation: no strong suspicious evidence
2:03 How it works, privacy and limits
2:31 Early results on a small synthetic test set (preliminary, not real-world accuracy)

The demo calls are staged and synthetic (fictional names, no real numbers). The English narration is a synthetic voice-over, not ClearCall's own spoken warning; the recording computer had no speech voice installed, and the app says so on screen.

Repository:
https://github.com/mehr1sh/clearCall/tree/refine/finishing-touches

Synthetic voices: Meta MMS-TTS (CC BY-NC 4.0). Animation, app footage and graphics: Team Resonants.

Hear the threat. Understand the risk. Stay in control.
