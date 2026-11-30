# Asset credits: ClearCall demo video

Everything in `clearcall-demo.mp4` was made locally for this submission. No stock footage, no music, no third-party images, no paid generation services.

| Asset | Source | Licence / status |
|---|---|---|
| Opening and closing animation (woman, caller silhouette, room, phone, shield) | Original SVG/HTML made for ClearCall, rendered frame by frame (`video-source/animation/`) | Team Resonants, original work |
| App footage and screenshots | Real screen recording of the ClearCall prototype (branch `refine/finishing-touches`) running on a local backend with the real models (`video-source/app-capture/`) | Team Resonants |
| Explainer cards | Original HTML (`video-source/cards/`) | Team Resonants |
| Demo call audio (Hindi) | Two **staged, synthetic** calls written by Team Resonants (`scripts/make_demo_calls.py`): fictional "Sahyog Bank" and "Adarsh school", no real names, accounts or numbers. Voices synthesised with `facebook/mms-tts-hin` | Meta MMS-TTS, CC BY-NC 4.0 (non-commercial use) |
| Narration (English voice-over) | Synthesised locally with `facebook/mms-tts-eng`. A voice-over, not ClearCall's own warning voice | Meta MMS-TTS, CC BY-NC 4.0 (non-commercial use) |
| Speech recognition and analysis seen in the app | SraVaani 1.0 (ARTPARK-IISc, MIT), Yama Indic (LatentAILabs, Apache-2.0), pyannote speaker-diarization-community-1 (CC BY 4.0) | Used under their model licences; weights not redistributed |
| Fonts | Noto Sans, Noto Sans Devanagari | SIL Open Font License 1.1 |
| Icons inside the app | Lucide | ISC licence |

**Not used:**
- **FraudAlign-MCS:** none of its audio appears in the video (CC BY-NC, gated).
- **Real banks:** no real bank's name or branding appears.

Attribution line for the YouTube description: "Synthetic voices: Meta MMS-TTS (CC BY-NC 4.0)."
