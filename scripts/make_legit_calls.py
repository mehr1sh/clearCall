"""Synthesise the staged legitimate calls in datasets/legit-scripts.json with MMS-TTS.

Two speakers are made distinguishable with a pitch shift on speaker B. Turn boundaries are exact
(we place the audio), so each call gets a reference transcript with speaker turns and timestamps.
Output: datasets/legit/<id>.wav and datasets/legit/<id>.json. These are synthetic stand-ins for
consented human recordings; see DATASET_ATTRIBUTION.md.

Run: .venv/bin/python -m scripts.make_legit_calls
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile

import numpy as np
import soundfile as sf
import torch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "datasets", "legit")
VOICES = {"hi": "facebook/mms-tts-hin", "hinglish": "facebook/mms-tts-hin", "en": "facebook/mms-tts-eng"}
GAP = 0.6  # seconds of silence between turns


def load(repo: str):
    from transformers import AutoTokenizer, VitsModel

    return VitsModel.from_pretrained(repo).eval(), AutoTokenizer.from_pretrained(repo)


def synth(model, tok, text: str, seed: int) -> tuple[np.ndarray, int]:
    torch.manual_seed(seed)
    with torch.no_grad():
        wav = model(**tok(text, return_tensors="pt")).waveform[0].numpy()
    return wav.astype(np.float32), model.config.sampling_rate


def pitch_shift(wav: np.ndarray, sr: int, factor: float) -> np.ndarray:
    """Shift pitch with FFmpeg (asetrate + atempo keeps duration)."""
    with tempfile.TemporaryDirectory() as d:
        i, o = os.path.join(d, "i.wav"), os.path.join(d, "o.wav")
        sf.write(i, wav, sr)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", i, "-af", f"asetrate={int(sr * factor)},aresample={sr},atempo={1 / factor:.4f}", o], check=True)
        out, _ = sf.read(o, dtype="float32")
    return out


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    spec = json.load(open(os.path.join(ROOT, "datasets", "legit-scripts.json"), encoding="utf-8"))
    cache: dict = {}
    for call in spec["calls"]:
        repo = VOICES[call["language"]]
        if repo not in cache:
            cache[repo] = load(repo)
        model, tok = cache[repo]
        pieces, turns, t = [], [], 0.0
        sr = model.config.sampling_rate
        for n, (spk, text) in enumerate(call["turns"]):
            wav, sr = synth(model, tok, text, seed=n)
            if spk == "B":
                wav = pitch_shift(wav, sr, 0.84)
            turns.append({"speaker": spk, "text": text, "start": round(t, 3), "end": round(t + len(wav) / sr, 3)})
            pieces += [wav, np.zeros(int(GAP * sr), dtype=np.float32)]
            t += len(wav) / sr + GAP
        audio = np.concatenate(pieces)
        audio = 0.9 * audio / max(1e-6, float(np.abs(audio).max()))
        sf.write(os.path.join(OUT, f"{call['id']}.wav"), audio, sr, subtype="PCM_16")
        meta = {k: call[k] for k in ("id", "language", "title")} | {"turns": turns, "tts": repo, "sampleRate": sr}
        json.dump(meta, open(os.path.join(OUT, f"{call['id']}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"{call['id']}: {t:.1f}s, {len(turns)} turns")


if __name__ == "__main__":
    main()
