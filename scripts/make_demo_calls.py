"""Two staged demonstration calls for the ClearCall demo video (synthetic, fictional).

Written by Team Resonants for the demo. Every name is fictional: "Sahyog Bank" is not a real bank,
and no real account, card or phone number appears. Voices are synthesised locally with
facebook/mms-tts-hin (CC BY-NC 4.0); speaker B is a pitch-shifted copy of the same voice. The
recordings are labelled as staged synthetic demonstrations and are NOT used for evaluation.

Output (gitignored): datasets/demo/<id>.wav and datasets/demo/<id>.json (reference turns).

Run: .venv/bin/python -m scripts.make_demo_calls
"""
from __future__ import annotations

import json
import os

import numpy as np
import soundfile as sf

from scripts.make_legit_calls import load, pitch_shift, synth

CALLS = [
    {
        "id": "staged-demo-call-1",
        "label": "fraud",
        "note": "Staged scam: fictional bank impersonation, account-block threat, OTP request.",
        "turns": [
            ("A", "नमस्ते, मैं सहयोग बैंक के सुरक्षा विभाग से अधिकारी बोल रहा हूँ।"),
            ("B", "जी, बताइए। क्या हुआ?"),
            ("A", "आपके खाते में संदिग्ध लेनदेन दिखा है। अगर अभी वेरिफिकेशन नहीं हुआ, तो आपका खाता आज ही बंद हो जाएगा।"),
            ("B", "अरे, ऐसा क्यों? मैंने तो कुछ नहीं किया।"),
            ("A", "घबराइए मत। अभी आपके फ़ोन पर एक ओटीपी आया है। वो ओटीपी मुझे जल्दी बता दीजिए, तभी खाता बचेगा।"),
            ("B", "रुकिए, मैं पहले बैंक के नंबर पर खुद फ़ोन करके पूछती हूँ।"),
        ],
    },
    {
        "id": "staged-demo-call-2",
        "label": "legitimate",
        "note": "Staged ordinary call: school fee reminder, paid through the school's own portal.",
        "turns": [
            ("A", "नमस्ते, मैं आदर्श विद्यालय के कार्यालय से बोल रही हूँ। इस महीने की फीस अभी जमा नहीं हुई है।"),
            ("B", "जी, याद है। मैं स्कूल के पोर्टल से भर दूँ?"),
            ("A", "हाँ, पोर्टल पर या स्कूल के काउंटर पर भर दीजिए। आखिरी तारीख पंद्रह है।"),
            ("B", "ठीक है, मैं इस हफ़्ते भर दूँगा। धन्यवाद।"),
        ],
    },
]

SEED, GAP, PITCH = 7000, 0.6, 0.85


def main() -> None:
    out = os.path.join("datasets", "demo")
    os.makedirs(out, exist_ok=True)
    model, tok = load("facebook/mms-tts-hin")
    for ci, call in enumerate(CALLS):
        pieces, turns, t, sr = [], [], 0.0, model.config.sampling_rate
        for n, (spk, text) in enumerate(call["turns"]):
            wav, sr = synth(model, tok, text, seed=SEED + 31 * ci + n)
            if spk == "B":
                wav = pitch_shift(wav, sr, PITCH)
            turns.append({"speaker": spk, "role": "caller" if spk == "A" else "recipient", "text": text, "start": round(t, 3), "end": round(t + len(wav) / sr, 3)})
            pieces += [wav, np.zeros(int(GAP * sr), dtype=np.float32)]
            t += len(wav) / sr + GAP
        mix = np.concatenate(pieces)
        mix = 0.9 * mix / max(1e-6, float(np.abs(mix).max()))
        sf.write(os.path.join(out, f"{call['id']}.wav"), mix, sr, subtype="PCM_16")
        meta = {"id": call["id"], "label": call["label"], "note": call["note"], "synthetic": True, "staged": True, "tts": "facebook/mms-tts-hin", "callerLabel": "A", "turns": turns}
        with open(os.path.join(out, f"{call['id']}.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(call["id"], f"{t:.1f}s")


if __name__ == "__main__":
    main()
