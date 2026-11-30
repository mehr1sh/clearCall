"""Synthesise the v2 evaluation collection (validation + held-out test) with MMS-TTS.

Scripts:  datasets/eval-scripts/scripts.json (validation), datasets/heldout/scripts.json (test)
Audio:    datasets/eval-audio/<id>.wav, datasets/heldout-audio/<id>.wav   (gitignored)
Refs:     datasets/eval-audio/<id>.json, datasets/heldout-audio/<id>.json (exact turn timestamps)

Same approach as scripts/make_legit_calls.py (facebook/mms-tts-hin / mms-tts-eng, one speaker
pitch-shifted with FFmpeg), but with seeds, pitch factors and gaps that differ from the regression
set and from each other, so no generation setting is shared across splits:

  regression : seed = turn index (0..),        speaker B pitch 0.84, gap 0.6 s
  validation : seed = 1000 + 37*call + turn,   recipient pitch 0.80, gap 0.5 s
  test       : seed = 2000 + 41*call + turn,   caller pitch 1.12,    gap 0.7 s

Speaker labels: A = caller, B = recipient (callerLabel 'A'). The manifest entries are (re)written.

Run: .venv/bin/python -m scripts.make_eval_calls [--only validation|test] [--no-audio]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os

import numpy as np
import soundfile as sf

from scripts.make_legit_calls import load, pitch_shift, synth

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {"hi": "facebook/mms-tts-hin", "hinglish": "facebook/mms-tts-hin", "en": "facebook/mms-tts-eng"}
SPLITS = {
    "validation": {"scripts": "eval-scripts", "audio": "eval-audio", "seed": (1000, 37), "shift": "recipient", "pitch": 0.80, "gap": 0.5},
    "test": {"scripts": "heldout", "audio": "heldout-audio", "seed": (2000, 41), "shift": "caller", "pitch": 1.12, "gap": 0.7},
}
LICENCE = "Synthetic (written for ClearCall, no real persons). Audio generated with facebook/mms-tts (CC BY-NC 4.0): non-commercial use only."


def generate(split: str, cfg: dict, cache: dict, audio: bool) -> list[dict]:
    spec = json.load(open(os.path.join(ROOT, "datasets", cfg["scripts"], "scripts.json"), encoding="utf-8"))
    out_dir = os.path.join(ROOT, "datasets", cfg["audio"])
    os.makedirs(out_dir, exist_ok=True)
    entries = []
    base, step = cfg["seed"]
    for ci, call in enumerate(spec["calls"]):
        repo = VOICES[call["language"]]
        wav_path, ref_path = os.path.join(out_dir, f"{call['id']}.wav"), os.path.join(out_dir, f"{call['id']}.json")
        if audio:
            if repo not in cache:
                cache[repo] = load(repo)
            model, tok = cache[repo]
            pieces, turns, t, sr, seeds = [], [], 0.0, model.config.sampling_rate, []
            for n, turn in enumerate(call["turns"]):
                seed = base + step * ci + n
                seeds.append(seed)
                wav, sr = synth(model, tok, turn["text"], seed=seed)
                if turn["speaker"] == cfg["shift"]:
                    wav = pitch_shift(wav, sr, cfg["pitch"])
                turns.append({
                    "speaker": "A" if turn["speaker"] == "caller" else "B",
                    "role": turn["speaker"],
                    "text": turn["text"],
                    "start": round(t, 3),
                    "end": round(t + len(wav) / sr, 3),
                    **({"expectedCategories": turn["expectedCategories"]} if turn.get("expectedCategories") else {}),
                })
                pieces += [wav, np.zeros(int(cfg["gap"] * sr), dtype=np.float32)]
                t += len(wav) / sr + cfg["gap"]
            mix = np.concatenate(pieces)
            mix = 0.9 * mix / max(1e-6, float(np.abs(mix).max()))
            sf.write(wav_path, mix, sr, subtype="PCM_16")
            meta = {
                "id": call["id"], "group": call["group"], "language": call["language"], "label": call["label"],
                "set": split, "synthetic": True, "callerLabel": "A", "turns": turns, "tts": repo, "sampleRate": sr,
                "seeds": seeds, "pitchShift": {"speaker": "A" if cfg["shift"] == "caller" else "B", "factor": cfg["pitch"]}, "gapSeconds": cfg["gap"],
            }
            json.dump(meta, open(ref_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            print(f"{split:10s} {call['id']:48s} {t:5.1f}s {len(turns)} turns")
        if not os.path.exists(wav_path):
            continue  # generation failed or skipped: do not list it
        sha = hashlib.sha256(open(wav_path, "rb").read()).hexdigest()
        entries.append({
            "id": call["id"],
            "file": f"{cfg['audio']}/{call['id']}.wav",
            "set": split,
            "split": split,
            "group": call["group"],
            "language": call["language"],
            "label": call["label"],
            "fraudType": call["fraudType"],
            "topic": call["topic"],
            "source": f"ClearCall v2 synthetic evaluation scripts (datasets/{cfg['scripts']}/scripts.json)",
            "licence": LICENCE,
            "generation": f"{repo}; seeds {base}+{step}*i+turn; {cfg['shift']} pitch x{cfg['pitch']} (FFmpeg asetrate/atempo); gap {cfg['gap']} s; mono 16 kHz PCM",
            "reference": f"{cfg['audio']}/{call['id']}.json",
            "speakerTurns": True,
            "callerSpeaker": "A",
            "speakers": "A: MMS-TTS voice (caller), B: MMS-TTS voice (recipient); anonymous synthetic voices",
            "recordingConditions": "clean synthetic speech, no channel noise, no overlap, fixed gaps between turns",
            "sha256": sha,
            "demo": False,
            "title": f"{call['language']} · {call['topic'].replace('_', ' ')} ({'scam' if call['label'] == 'fraud' else 'legitimate'}, synthetic)",
        })
    return entries


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=list(SPLITS))
    ap.add_argument("--no-audio", action="store_true", help="only refresh manifest entries from existing audio")
    a = ap.parse_args()
    cache: dict = {}
    new = []
    for split, cfg in SPLITS.items():
        if a.only and split != a.only:
            continue
        new += generate(split, cfg, cache, not a.no_audio)
    mpath = os.path.join(ROOT, "datasets", "manifest.json")
    m = json.load(open(mpath, encoding="utf-8"))
    ids = {e["id"] for e in new}
    m["samples"] = [s for s in m["samples"] if s["id"] not in ids] + new
    json.dump(m, open(mpath, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"manifest: {len(m['samples'])} samples ({len(new)} written by this run)")


if __name__ == "__main__":
    main()
