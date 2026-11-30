"""Benchmark pyannote community-1 on datasets/legit (DER, speaker-assignment accuracy) and a few
fraudalign-public hi/hinglish mp3s (speaker count only). Writes tmp/diarization-benchmark/<device>.json.
Usage (repo root): HF_HOME=~/.cache/huggingface .venv-diar/bin/python diarization/benchmark.py [cuda|cpu]
"""
import glob
import json
import os
import resource
import sys
import time

import numpy as np
import psutil
import soundfile as sf
import torch
import torchaudio
from pyannote.audio import Pipeline
from pyannote.core import Annotation, Segment
from pyannote.metrics.diarization import DiarizationErrorRate
from scipy.optimize import linear_sum_assignment

dev = sys.argv[1] if len(sys.argv) > 1 else "cuda"
out_dir = "tmp/diarization-benchmark"
os.makedirs(out_dir, exist_ok=True)
proc = psutil.Process()
t = time.perf_counter()
pipe = Pipeline.from_pretrained("pyannote/speaker-diarization-community-1").to(torch.device(dev))
load_s = time.perf_counter() - t


def load(path):
    a, sr = sf.read(path, dtype="float32", always_2d=True)
    w = torch.from_numpy(a.mean(1))[None]
    if sr != 16000:
        w = torchaudio.functional.resample(w, sr, 16000)
    return w


def run(w, **kw):
    if dev == "cuda":
        torch.cuda.synchronize()
        torch.cuda.reset_peak_memory_stats()
    t = time.perf_counter()
    o = pipe({"waveform": w, "sample_rate": 16000}, **kw)
    if dev == "cuda":
        torch.cuda.synchronize()
    vram = torch.cuda.max_memory_allocated() / 2**20 if dev == "cuda" else None
    return o, time.perf_counter() - t, vram


def turns(a):
    return [{"speakerId": l, "start": round(s.start, 3), "end": round(s.end, 3)} for s, _, l in a.itertracks(yield_label=True)]


def overlap_dur(a: Annotation, b: Annotation, la, lb):
    return sum((x & y).duration for x in a.label_timeline(la) for y in b.label_timeline(lb) if x.intersects(y))


wavs = sorted(glob.glob("datasets/legit/*.wav"))
run(load(wavs[0]))  # warm-up
rows = []
for wav in wavs:
    ref_j = json.load(open(wav[:-4] + ".json"))
    ref = Annotation()
    for tr in ref_j["turns"]:
        ref[Segment(tr["start"], tr["end"])] = tr["speaker"]
    w = load(wav)
    dur = w.shape[1] / 16000
    for mode, kw in (("auto", {}), ("num2", {"num_speakers": 2})):
        o, el, vram = run(w, **kw)
        ex = o.exclusive_speaker_diarization
        d = DiarizationErrorRate(collar=0.25)(ref, ex, detailed=True)
        rl, hl = sorted(ref.labels()), sorted(ex.labels())
        mapping = {}
        if hl:
            M = np.array([[overlap_dur(ref, ex, r, h) for h in hl] for r in rl])
            ri, hi = linear_sum_assignment(-M)
            mapping = {hl[j]: rl[i] for i, j in zip(ri, hi)}
        correct = 0
        for tr in ref_j["turns"]:
            seg = Segment(tr["start"], tr["end"])
            best, bo = None, 0.0
            for s, _, l in ex.crop(seg).itertracks(yield_label=True):
                if s.duration > bo:
                    best, bo = l, s.duration
            correct += mapping.get(best) == tr["speaker"]
        rows.append({
            "file": os.path.basename(wav), "mode": mode, "durationS": round(dur, 2), "elapsedS": round(el, 3),
            "rtf": round(el / dur, 4), "peakVramMB": vram and round(vram, 1), "speakersFound": len(hl),
            "der": round(d["diarization error rate"], 4), "missS": round(d["missed detection"], 2),
            "faS": round(d["false alarm"], 2), "confS": round(d["confusion"], 2), "totalS": round(d["total"], 2),
            "turnAccuracy": round(correct / len(ref_j["turns"]), 4), "turns": len(ref_j["turns"]),
            "hypExclusive": turns(ex),
        })
        r = rows[-1]
        print(r["file"], mode, r["speakersFound"], r["der"], r["turnAccuracy"], r["elapsedS"], flush=True)

fa = []
mp3s = [p for p in sorted(glob.glob("datasets/fraudalign-public/*.mp3"))
        if os.path.basename(p).startswith(("hi_", "hinglish_"))][:6]
for p in mp3s:
    w = load(p)
    dur = w.shape[1] / 16000
    o, el, vram = run(w)
    fa.append({
        "file": os.path.basename(p), "durationS": round(dur, 2), "elapsedS": round(el, 3), "rtf": round(el / dur, 4),
        "peakVramMB": vram and round(vram, 1), "speakersFound": len(o.speaker_diarization.labels()),
        "overlapS": round(o.speaker_diarization.get_overlap().duration(), 2),
        "hypExclusive": turns(o.exclusive_speaker_diarization),
    })
    print(fa[-1]["file"], fa[-1]["speakersFound"], fa[-1]["elapsedS"], flush=True)

res = {
    "device": dev, "gpu": torch.cuda.get_device_name(0) if dev == "cuda" else None, "loadS": round(load_s, 2),
    "rssMB": round(proc.memory_info().rss / 2**20),
    "maxRssMB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024),
    "torchThreads": torch.get_num_threads(), "legit": rows, "fraudalign": fa,
}
json.dump(res, open(f"{out_dir}/{dev}.json", "w"), indent=1)
