"""Synthesise the v2.1 holdout collections with MMS-TTS, plus a synthetic telephone-channel variant.

Scripts:  datasets/holdout-2.1/scripts.json, datasets/holdout-next/scripts.json   (committed)
Audio:    datasets/holdout-2.1-audio/<id>.wav, datasets/holdout-next-audio/<id>.wav (gitignored)
Refs:     datasets/<audio dir>/<id>.json (exact turn timestamps, expectedCategories per caller turn)

Generation settings differ from every earlier split (regression, validation, dev-test):

  holdout-2.1  : seed = 3000 + 43*call + turn, caller pitch 0.92,    gap 0.55 s
  holdout-next : seed = 4000 + 47*call + turn, recipient pitch 1.08, gap 0.65 s

Telephone variant (every even-indexed call, id suffix `_tel`, same group as its clean version so a split
never separates them): FFmpeg 300-3400 Hz band-pass, resample to 8 kHz, G.711 mu-law encode/decode round
trip, resample back to 16 kHz. This is a SYNTHETIC TELEPHONE SIMULATION of TTS speech, not a real call.

Speaker labels: A = caller, B = recipient (callerLabel 'A'). Manifest entries for these sets are (re)written.
Holdout-next audio is generated so it exists for the next release; it must not be evaluated in v2.1.

Run: .venv/bin/python -m scripts.make_holdout_calls [--only holdout-2.1|holdout-next] [--no-audio]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import tempfile

import numpy as np
import soundfile as sf

from scripts.make_legit_calls import load, pitch_shift, synth

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {"hi": "facebook/mms-tts-hin", "hinglish": "facebook/mms-tts-hin", "en": "facebook/mms-tts-eng"}
SPLITS = {
    "holdout-2.1": {"scripts": "holdout-2.1", "audio": "holdout-2.1-audio", "seed": (3000, 43), "shift": "caller", "pitch": 0.92, "gap": 0.55},
    "holdout-next": {"scripts": "holdout-next", "audio": "holdout-next-audio", "seed": (4000, 47), "shift": "recipient", "pitch": 1.08, "gap": 0.65},
}
LICENCE = "Synthetic (written for ClearCall, no real persons). Audio generated with facebook/mms-tts (CC BY-NC 4.0): non-commercial use only."
TEL_FILTER = "highpass=f=300:poles=2,lowpass=f=3400:poles=2"
TEL_NOTE = "SYNTHETIC telephone simulation (FFmpeg 300-3400 Hz band-pass, 8 kHz, G.711 mu-law round trip, back to 16 kHz); not a real phone call"


def telephone(src: str, dst: str) -> None:
    """Band-limit, downsample to 8 kHz, mu-law encode and decode, upsample to 16 kHz."""
    with tempfile.TemporaryDirectory() as d:
        mu = os.path.join(d, "mu.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", TEL_FILTER, "-ar", "8000", "-ac", "1", "-c:a", "pcm_mulaw", mu], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mu, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", dst], check=True)


def entry(split: str, cfg: dict, call: dict, cid: str, tel: bool, repo: str) -> dict:
    base, step = cfg["seed"]
    wav = os.path.join(ROOT, "datasets", cfg["audio"], f"{cid}.wav")
    lang = {"hi": "Hindi", "hinglish": "Hinglish", "en": "English"}[call["language"]]
    return {
        "id": cid,
        "file": f"{cfg['audio']}/{cid}.wav",
        "set": split,
        "split": split,
        "group": call["group"],
        "language": call["language"],
        "label": call["label"],
        "fraudType": call["fraudType"],
        "topic": call["topic"],
        "source": f"ClearCall v2.1 synthetic holdout scripts (datasets/{cfg['scripts']}/scripts.json)",
        "licence": LICENCE,
        "generation": f"{repo}; seeds {base}+{step}*i+turn; {cfg['shift']} pitch x{cfg['pitch']} (FFmpeg asetrate/atempo); gap {cfg['gap']} s; mono 16 kHz PCM" + (f"; {TEL_NOTE}" if tel else ""),
        "reference": f"{cfg['audio']}/{cid}.json",
        "speakerTurns": True,
        "callerSpeaker": "A",
        "speakers": "A: MMS-TTS voice (caller), B: MMS-TTS voice (recipient); anonymous synthetic voices",
        "recordingConditions": TEL_NOTE if tel else "clean synthetic speech, no channel noise, no overlap, fixed gaps between turns",
        "channel": "telephone-sim" if tel else "clean",
        "sha256": hashlib.sha256(open(wav, "rb").read()).hexdigest(),
        "demo": False,
        "title": f"{lang} · {call['topic'].replace('_', ' ')} ({'scam' if call['label'] == 'fraud' else 'legitimate'}, synthetic{', telephone sim' if tel else ''})",
    }


def generate(split: str, cfg: dict, cache: dict, audio: bool) -> list[dict]:
    spec = json.load(open(os.path.join(ROOT, "datasets", cfg["scripts"], "scripts.json"), encoding="utf-8"))
    out_dir = os.path.join(ROOT, "datasets", cfg["audio"])
    os.makedirs(out_dir, exist_ok=True)
    entries = []
    base, step = cfg["seed"]
    for ci, call in enumerate(spec["calls"]):
        repo = VOICES[call["language"]]
        cid = call["id"]
        wav_path, ref_path = os.path.join(out_dir, f"{cid}.wav"), os.path.join(out_dir, f"{cid}.json")
        tel = ci % 2 == 0
        tel_id = f"{cid}_tel"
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
                "id": cid, "group": call["group"], "language": call["language"], "label": call["label"],
                "set": split, "synthetic": True, "channel": "clean", "callerLabel": "A", "turns": turns, "tts": repo, "sampleRate": sr,
                "seeds": seeds, "pitchShift": {"speaker": "A" if cfg["shift"] == "caller" else "B", "factor": cfg["pitch"]}, "gapSeconds": cfg["gap"],
            }
            json.dump(meta, open(ref_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            if tel:
                telephone(wav_path, os.path.join(out_dir, f"{tel_id}.wav"))
                json.dump({**meta, "id": tel_id, "channel": "telephone-sim", "channelNote": TEL_NOTE, "sampleRate": 16000},
                          open(os.path.join(out_dir, f"{tel_id}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            print(f"{split:12s} {cid:40s} {t:5.1f}s {len(turns)} turns{' +tel' if tel else ''}", flush=True)
        if os.path.exists(wav_path):
            entries.append(entry(split, cfg, call, cid, False, repo))
        if tel and os.path.exists(os.path.join(out_dir, f"{tel_id}.wav")):
            entries.append(entry(split, cfg, call, tel_id, True, repo))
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
