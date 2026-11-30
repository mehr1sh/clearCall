"""SraVaani ASR benchmark: WER/CER per language, preprocessing variants, time and memory.

Runs SraVaani in-process (asr.model_loader + asr.transcription.transcribe_array) over every
recording that has a real reference transcript. Today that is datasets/legit/*.wav (8 synthetic
MMS-TTS calls: hi, hinglish, en). The FraudAlign mp3s have no reference and are not scored.
No language is reported without references; no score is invented.

Two input sets are scored:
  single  - each reference recording on its own (all are < 35 s, so chunking rarely engages)
  concat  - per language, all recordings concatenated with 0.5 s of silence (60-80 s each), so
            chunk boundaries, overlap and reconciliation are actually exercised.

Every variant starts from the same fixed audio and goes through the same FFmpeg step the server
uses (server/audio/normalization.ts: loudnorm I=-20, 16 kHz mono) unless the variant says otherwise.

Scoring normalisation (documented, applied to reference and hypothesis alike):
  Unicode NFC -> drop every Unicode punctuation/symbol char (category P*/S*, incl. the danda) ->
  lowercase (affects Latin only) -> collapse whitespace.
  A secondary "lenientWer" also folds chandrabindu->anusvara and drops nukta (spelling variants).
  WER = word edit distance / reference words. CER = character edit distance (spaces excluded)
  / reference characters. Totals are summed over recordings (micro average), never across languages.

Run:  .venv/bin/python -m scripts.asr_benchmark [--variants baseline,chunk15] [--sets single,concat]
Output: tmp/asr-benchmark/<timestamp>.json (gitignored) and a table on stdout.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import resource
import subprocess
import sys
import time
import unicodedata

import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ.setdefault("SRAVAANI_DIR", os.path.join(ROOT, "models", "sravaani"))

from asr.audio_preprocessing import SAMPLE_RATE, frame_energy  # noqa: E402

SR = SAMPLE_RATE
LOUDNORM = "loudnorm=I=-20:TP=-2:LRA=11"  # identical to server/audio/normalization.ts


# ---------------- text normalisation and metrics ----------------

def norm_text(s: str) -> str:
    s = unicodedata.normalize("NFC", s)
    s = "".join(" " if unicodedata.category(ch)[0] in "PS" else ch for ch in s)
    return " ".join(s.lower().split())


def lenient(s: str) -> str:
    """Orthographic-variant folding for a SECONDARY score only: chandrabindu -> anusvara and
    nukta removed (हूँ=हूं, ज़रूर=जरूर, फ़ीस=फीस). Applied after norm_text."""
    return s.replace("\u0901", "\u0902").replace("\u093c", "")


def edit_ops(ref: list, hyp: list) -> dict:
    """Levenshtein alignment with substitution/deletion/insertion counts."""
    n, m = len(ref), len(hyp)
    d = np.zeros((n + 1, m + 1), dtype=np.int32)
    d[:, 0] = np.arange(n + 1)
    d[0, :] = np.arange(m + 1)
    for i in range(1, n + 1):
        ri = ref[i - 1]
        for j in range(1, m + 1):
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + (ri != hyp[j - 1]))
    i, j, S, D, I = n, m, 0, 0, 0
    while i > 0 or j > 0:
        if i > 0 and j > 0 and d[i, j] == d[i - 1, j - 1] + (ref[i - 1] != hyp[j - 1]):
            S += ref[i - 1] != hyp[j - 1]
            i, j = i - 1, j - 1
        elif i > 0 and d[i, j] == d[i - 1, j] + 1:
            D += 1
            i -= 1
        else:
            I += 1
            j -= 1
    return {"errors": int(d[n, m]), "sub": S, "del": D, "ins": I, "n": n}


def score(ref: str, hyp: str) -> dict:
    r, h = norm_text(ref), norm_text(hyp)
    w = edit_ops(r.split(), h.split())
    c = edit_ops(list(r.replace(" ", "")), list(h.replace(" ", "")))
    lw = edit_ops(lenient(r).split(), lenient(h).split())
    return {"lenientWordErrors": lw["errors"], "words": w["n"], "wordErrors": w["errors"], "sub": w["sub"], "del": w["del"], "ins": w["ins"],
            "chars": c["n"], "charErrors": c["errors"]}


# ---------------- audio ----------------

def ffmpeg_pcm(audio: np.ndarray, af: str | None, sr_in: int = SR) -> np.ndarray:
    args = ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(sr_in), "-ac", "1", "-i", "-"]
    if af:
        args += ["-af", af]
    args += ["-ar", str(SR), "-ac", "1", "-f", "f32le", "-"]
    r = subprocess.run(args, input=audio.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def speech_power(a: np.ndarray) -> float:
    e = frame_energy(a)
    p = 10 ** (e / 10)
    act = p[e > np.percentile(e, 95) - 30]
    return float(act.mean()) if len(act) else float(np.mean(a**2) + 1e-10)


def add_noise(a: np.ndarray, snr_db: float, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = rng.standard_normal(len(a)).astype(np.float32)
    n *= np.sqrt(speech_power(a) / 10 ** (snr_db / 10))
    return a + n


def quiet_speaker(a: np.ndarray, turns: list, speaker: str = "B", gain_db: float = -20.0) -> np.ndarray:
    out = a.copy()
    g = 10 ** (gain_db / 20)
    for t in turns:
        if t["speaker"] == speaker:
            out[int(t["start"] * SR): int(t["end"] * SR)] *= g
    return out


def vad_trim(a: np.ndarray, pad_s: float = 0.2) -> tuple[np.ndarray, float]:
    """Trim leading/trailing non-speech (energy below p95 - 35 dB). Returns (audio, offset_s)."""
    e = frame_energy(a)
    if not len(e):
        return a, 0.0
    on = np.where(e > np.percentile(e, 95) - 35)[0]
    if not len(on):
        return a, 0.0
    s = max(0, int((on[0] * 0.02 - pad_s) * SR))
    t = min(len(a), int(((on[-1] + 1) * 0.02 + pad_s) * SR))
    return a[s:t], s / SR


def rms_gain(a: np.ndarray, target_db: float = -23.0) -> np.ndarray:
    """Gentle gain-only normalisation: scale active-speech power to target, cap peak at -1 dBFS."""
    g = np.sqrt(10 ** (target_db / 10) / speech_power(a))
    peak = float(np.max(np.abs(a))) or 1.0
    g = min(g, 0.89 / peak)
    return a * g


# Each variant: (pre: raw16k,turns -> audio fed to the server-style FFmpeg step, af, chunk, overlap, kind)
VARIANTS = {
    "baseline":        dict(desc="current server path: loudnorm, 16 kHz mono, chunk<=30 s, no overlap"),
    "no_loudnorm":     dict(desc="raw 16 kHz input, no loudnorm", af=None),
    "rms_gain":        dict(desc="gentle gain-only RMS normalisation to -23 dBFS instead of loudnorm", af=None, pre="rms"),
    "chunk15":         dict(desc="max chunk 15 s", chunk=15.0),
    "chunk20":         dict(desc="max chunk 20 s", chunk=20.0),
    "chunk45":         dict(desc="max chunk 45 s", chunk=45.0),
    "overlap1":        dict(desc="max chunk 30 s + 1 s overlap with midpoint reconciliation", overlap=1.0),
    "chunk15_overlap1": dict(desc="max chunk 15 s + 1 s overlap with midpoint reconciliation", chunk=15.0, overlap=1.0),
    "vad_trim":        dict(desc="energy VAD: trim leading/trailing non-speech before ASR", pre="vad"),
    "tel_band":        dict(desc="ROBUSTNESS: 300-3400 Hz band, 8 kHz resample, back to 16 kHz", pre="tel", kind="robustness"),
    "noise20":         dict(desc="ROBUSTNESS: white noise at 20 dB SNR", pre="noise20", kind="robustness"),
    "noise10":         dict(desc="ROBUSTNESS: white noise at 10 dB SNR", pre="noise10", kind="robustness"),
    "quiet_b":         dict(desc="ROBUSTNESS: speaker B attenuated by 20 dB", pre="quiet", kind="robustness"),
}


def prepare(v: dict, raw: np.ndarray, turns: list) -> np.ndarray:
    pre = v.get("pre")
    a = raw
    if pre == "rms":
        a = rms_gain(a)
    elif pre == "vad":
        a, _ = vad_trim(a)
    elif pre == "tel":
        a = ffmpeg_pcm(a, "highpass=f=300,lowpass=f=3400,aresample=8000,aresample=16000")
    elif pre == "noise20":
        a = add_noise(a, 20)
    elif pre == "noise10":
        a = add_noise(a, 10)
    elif pre == "quiet":
        a = quiet_speaker(a, turns)
    af = v.get("af", LOUDNORM)
    return ffmpeg_pcm(a, af) if af else a.astype(np.float32)


# ---------------- data ----------------

def load_refs() -> list[dict]:
    recs = []
    for j in sorted(glob.glob(os.path.join(ROOT, "datasets", "legit", "*.json"))):
        meta = json.load(open(j, encoding="utf-8"))
        wav = j[:-5] + ".wav"
        if not os.path.isfile(wav):
            continue
        a, sr = sf.read(wav, dtype="float32", always_2d=True)
        a = a.mean(axis=1)
        if sr != SR:
            a = ffmpeg_pcm(a, None, sr_in=sr)
        recs.append({"id": meta["id"], "language": meta["language"], "audio": a, "turns": meta["turns"],
                     "ref": " ".join(t["text"] for t in meta["turns"]), "synthetic": True})
    return recs


def concat_sets(recs: list[dict], gap_s: float = 0.5) -> list[dict]:
    out = []
    for lang in sorted({r["language"] for r in recs}):
        group = [r for r in recs if r["language"] == lang]
        parts, turns, t = [], [], 0.0
        for r in group:
            parts += [r["audio"], np.zeros(int(gap_s * SR), np.float32)]
            turns += [{**x, "start": x["start"] + t, "end": x["end"] + t} for x in r["turns"]]
            t += len(r["audio"]) / SR + gap_s
        out.append({"id": f"concat_{lang}", "language": lang, "audio": np.concatenate(parts), "turns": turns,
                    "ref": " ".join(r["ref"] for r in group), "synthetic": True, "parts": [r["id"] for r in group]})
    return out


# ---------------- run ----------------

def check_words(r: dict, dur: float) -> list[str]:
    """Timestamp sanity: monotonic, inside [0, duration], inside some chunk."""
    issues = []
    ws = r["words"]
    for a, b in zip(ws, ws[1:]):
        if b["start"] < a["start"]:
            issues.append(f"non-monotonic at {b['start']}")
            break
    for w in ws:
        if not (0 <= w["start"] <= w["end"] <= dur + 1e-3):
            issues.append(f"out of bounds {w}")
            break
    return issues


# ---------------- domain vocabulary (synthetic) ----------------

VOCAB_DIR = os.path.join(ROOT, "datasets", "asr-vocab")
# MMS-TTS-eng reads upper-case acronyms as words; spell them so the audio says the letters.
SPELL = {"OTP": "o t p", "UPI": "u p i", "KYC": "k y c", "CVV": "c v v", "SBI": "s b i", "HDFC": "h d f c", "ICICI": "i c i c i"}


def vocab_audio(vocab: dict) -> list[dict]:
    """Synthesise (once) the vocabulary sentences with MMS-TTS into datasets/asr-vocab/ (gitignored)."""
    import re

    import torch
    from transformers import AutoTokenizer, VitsModel

    os.makedirs(VOCAB_DIR, exist_ok=True)
    items, cache = [], {}
    for lang, repo in (("hi", "facebook/mms-tts-hin"), ("en", "facebook/mms-tts-eng")):
        for i, s in enumerate(vocab["evaluationSentences"][lang]):
            path = os.path.join(VOCAB_DIR, f"{lang}_{i:02d}.wav")
            if not os.path.isfile(path):
                if repo not in cache:
                    cache[repo] = (VitsModel.from_pretrained(repo).eval(), AutoTokenizer.from_pretrained(repo))
                m, tok = cache[repo]
                text = re.sub(r"\b(" + "|".join(SPELL) + r")\b", lambda x: SPELL[x.group(1)], s["text"]) if lang == "en" else s["text"]
                torch.manual_seed(i)
                with torch.no_grad():
                    w = m(**tok(text, return_tensors="pt")).waveform[0].numpy()
                sr = m.config.sampling_rate
                w = np.concatenate([np.zeros(sr // 4, np.float32), w.astype(np.float32), np.zeros(sr // 4, np.float32)])
                sf.write(path, w if sr == SR else ffmpeg_pcm(w, None, sr_in=sr), SR)
            a, _ = sf.read(path, dtype="float32")
            items.append({"lang": lang, "path": path, "audio": a, **s})
    return items


def term_hit(term: dict, hyp: str) -> str | None:
    h = norm_text(hyp)
    hs = h.replace(" ", "")
    for form in term["latin"] + term["devanagari"]:
        f = norm_text(form)
        if f in h or f.replace(" ", "") in hs:
            return form
    return None


def run_vocab(model, transcribe_array, report: dict) -> None:
    vocab = json.load(open(os.path.join(ROOT, "scripts", "asr_vocab.json"), encoding="utf-8"))
    terms = {t["id"]: t for t in vocab["terms"]}
    rows, per = [], {}
    for it in vocab_audio(vocab):
        a = ffmpeg_pcm(it["audio"], LOUDNORM)
        hyp = transcribe_array(model, a)["text"]
        for tid in it["terms"]:
            hit = term_hit(terms[tid], hyp)
            rows.append({"lang": it["lang"], "term": tid, "recognised": hit is not None, "matchedForm": hit, "hyp": hyp, "ref": it["text"]})
            k = per.setdefault(it["lang"], {"terms": 0, "recognised": 0})
            k["terms"] += 1
            k["recognised"] += hit is not None
    for k in per.values():
        k["rate"] = round(k["recognised"] / k["terms"], 3)
    report["vocab"] = {"synthetic": True, "vocabVersion": vocab["version"], "byLanguage": per, "rows": rows}
    for lang, k in per.items():
        print(f"vocab {lang}: {k['recognised']}/{k['terms']} terms recognised (SYNTHETIC TTS)")
    for r in rows:
        if not r["recognised"]:
            print(f"  missed {r['lang']} {r['term']}: {r['hyp']}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vocab", action="store_true", help="also run the synthetic domain-vocabulary term test")
    ap.add_argument("--variants", default=",".join(VARIANTS))
    ap.add_argument("--sets", default="single,concat")
    ap.add_argument("--out", default=os.path.join(ROOT, "tmp", "asr-benchmark"))
    args = ap.parse_args()

    import torch

    from asr.model_loader import AsrModel
    from asr.transcription import transcribe_array

    recs = load_refs()
    if not recs:
        sys.exit("no reference recordings found in datasets/legit")
    sets = {"single": recs, "concat": concat_sets(recs)}
    model = AsrModel()
    t0 = time.time()
    model.load()
    load_s = time.time() - t0
    # Warm-up so the first variant's timing does not include CUDA/TorchScript initialisation.
    transcribe_array(model, recs[0]["audio"][: SR * 3])
    if model.device == "cuda":
        torch.cuda.reset_peak_memory_stats()

    report = {"model": model.info(), "loadSeconds": round(load_s, 2), "device": model.device,
              "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
              "normalisation": "NFC; drop Unicode P*/S* chars; lowercase; collapse whitespace. CER excludes spaces.",
              "note": "References are synthetic MMS-TTS calls (datasets/legit). Timings are wall-clock on a GPU shared with other jobs and may be noisy.",
              "variants": {}}
    for name in [x for x in args.variants.split(",") if x]:
        v = VARIANTS[name]
        vres = {"desc": v["desc"], "kind": v.get("kind", "candidate"), "sets": {}}
        for set_name in args.sets.split(","):
            rows, audio_s, proc_s, issues = [], 0.0, 0.0, []
            for r in sets[set_name]:
                a = prepare(v, r["audio"], r["turns"])
                ts = time.time()
                out = transcribe_array(model, a, max_chunk_s=v.get("chunk", 30.0), overlap_s=v.get("overlap", 0.0))
                proc_s += time.time() - ts
                audio_s += len(a) / SR
                issues += [f"{r['id']}: {x}" for x in check_words(out, len(a) / SR)]
                s = score(r["ref"], out["text"])
                rows.append({"id": r["id"], "language": r["language"], "chunks": len(out["chunks"]), **s,
                             "hyp": out["text"]})
            by_lang = {}
            for lang in sorted({x["language"] for x in rows}):
                g = [x for x in rows if x["language"] == lang]
                W, WE = sum(x["words"] for x in g), sum(x["wordErrors"] for x in g)
                C, CE = sum(x["chars"] for x in g), sum(x["charErrors"] for x in g)
                by_lang[lang] = {"recordings": len(g), "words": W, "wordErrors": WE, "wer": round(WE / W, 4),
                                 "sub": sum(x["sub"] for x in g), "del": sum(x["del"] for x in g), "ins": sum(x["ins"] for x in g),
                                 "chars": C, "charErrors": CE, "cer": round(CE / C, 4),
                                 "lenientWer": round(sum(x["lenientWordErrors"] for x in g) / W, 4)}
            vres["sets"][set_name] = {"byLanguage": by_lang, "audioSeconds": round(audio_s, 1),
                                      "processSeconds": round(proc_s, 2), "rtf": round(proc_s / audio_s, 4),
                                      "timestampIssues": issues, "recordings": rows}
            line = "  ".join(f"{k}:WER {x['wer']*100:5.1f}% (len {x['lenientWer']*100:4.1f}) CER {x['cer']*100:5.1f}%" for k, x in by_lang.items())
            print(f"{name:17s} {set_name:6s} {line}  rtf {proc_s / audio_s:.3f}", flush=True)
        report["variants"][name] = vres
    if args.vocab:
        run_vocab(model, transcribe_array, report)
    report["peakVramMB"] = round(torch.cuda.max_memory_allocated() / 2**20, 1) if model.device == "cuda" else None
    report["peakRssMB"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)
    report["deviceAfterRun"] = model.device
    os.makedirs(args.out, exist_ok=True)
    path = os.path.join(args.out, time.strftime("%Y%m%d-%H%M%S") + ".json")
    json.dump(report, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"peak VRAM {report['peakVramMB']} MB, peak RSS {report['peakRssMB']} MB, load {load_s:.1f}s -> {path}")


if __name__ == "__main__":
    main()
