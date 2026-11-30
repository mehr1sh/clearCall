"""ClearCall optional speaker diarization service (port 8002). See docs/CONTRACT.md.

Model: pyannote/speaker-diarization-community-1 (CC-BY-4.0). Audio and results are never logged.
Env: DIAR_DEVICE=cuda|cpu, DIAR_PRELOAD=1, DIAR_MODEL, HF_HOME / HF token from the HF cache.
"""
from __future__ import annotations

import io
import os
import threading
import time

import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

MODEL_ID = os.environ.get("DIAR_MODEL", "pyannote/speaker-diarization-community-1")
MAX_BYTES = int(os.environ.get("DIAR_MAX_BYTES", str(200 * 1024 * 1024)))
SAMPLE_RATE = 16000


def pick_device() -> str:
    want = os.environ.get("DIAR_DEVICE", "").strip().lower()
    if want == "cpu":
        return "cpu"
    if want == "cuda" and not torch.cuda.is_available():
        return "cpu"
    return "cuda" if torch.cuda.is_available() else "cpu"


DEVICE = pick_device()
_pipeline = None
_error: str | None = None
_lock = threading.Lock()
app = FastAPI(title="ClearCall diarization")


def load_pipeline():
    global _pipeline, _error
    with _lock:
        if _pipeline is not None:
            return _pipeline
        try:
            from pyannote.audio import Pipeline

            pipe = Pipeline.from_pretrained(MODEL_ID)  # token read from HF cache
            if pipe is None:
                raise RuntimeError("model not accessible (gated access or missing token)")
            pipe.to(torch.device(DEVICE))
            _pipeline, _error = pipe, None
        except Exception as exc:  # noqa: BLE001
            _error = f"{type(exc).__name__}: {exc}"[:300]
            raise
        return _pipeline


@app.on_event("startup")
def _preload() -> None:
    if os.environ.get("DIAR_PRELOAD", "0") == "1":
        try:
            load_pipeline()
        except Exception:  # noqa: BLE001
            pass


@app.get("/health")
def health():
    return {"model": MODEL_ID, "device": DEVICE, "loaded": _pipeline is not None, "error": _error}


def decode_wav(data: bytes) -> np.ndarray:
    try:
        audio, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"could not decode audio as WAV: {type(exc).__name__}") from exc
    if sr != SAMPLE_RATE:
        raise HTTPException(400, f"expected {SAMPLE_RATE} Hz audio, got {sr}")
    mono = audio.mean(axis=1)
    if mono.size < SAMPLE_RATE // 2:
        raise HTTPException(400, "audio shorter than 0.5 s")
    return mono


def parse_int(name: str, value: str | None) -> int | None:
    if value is None or value == "":
        return None
    try:
        v = int(value)
    except ValueError as exc:
        raise HTTPException(400, f"{name} must be an integer") from exc
    if not 1 <= v <= 10:
        raise HTTPException(400, f"{name} must be between 1 and 10")
    return v


def annotation_to_turns(ann) -> list[dict]:
    out = [
        {"speakerId": str(label), "start": round(float(seg.start), 3), "end": round(float(seg.end), 3)}
        for seg, _, label in ann.itertracks(yield_label=True)
    ]
    out.sort(key=lambda t: (t["start"], t["end"]))
    return out


def compute_overlaps(turns: list[dict]) -> list[dict]:
    """Intervals where two or more different speakers are active (sweep line)."""
    events = []
    for t in turns:
        events.append((t["start"], 1, t["speakerId"]))
        events.append((t["end"], -1, t["speakerId"]))
    events.sort(key=lambda e: (e[0], e[1]))
    active: dict[str, int] = {}
    out: list[dict] = []
    cur_start = None
    cur_ids: set[str] = set()
    for time_, kind, spk in events:
        ids_before = {k for k, v in active.items() if v > 0}
        active[spk] = active.get(spk, 0) + kind
        ids_after = {k for k, v in active.items() if v > 0}
        if len(ids_before) < 2 <= len(ids_after):
            cur_start, cur_ids = time_, set(ids_after)
        elif len(ids_before) >= 2:
            cur_ids |= ids_after if len(ids_after) >= 2 else set()
            if len(ids_after) < 2 and cur_start is not None:
                if time_ > cur_start:
                    out.append({"start": round(cur_start, 3), "end": round(time_, 3), "speakerIds": sorted(cur_ids | ids_before)})
                cur_start = None
    return out


@app.post("/diarize")
async def diarize(
    file: UploadFile = File(...),
    num_speakers: str | None = Form(None),
    min_speakers: str | None = Form(None),
    max_speakers: str | None = Form(None),
):
    data = await file.read()
    if not data:
        raise HTTPException(400, "empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file too large")
    audio = decode_wav(data)
    kwargs = {}
    for name, val in (("num_speakers", num_speakers), ("min_speakers", min_speakers), ("max_speakers", max_speakers)):
        v = parse_int(name, val)
        if v is not None:
            kwargs[name] = v
    try:
        pipe = load_pipeline()
    except Exception:  # noqa: BLE001
        raise HTTPException(503, f"diarization model unavailable: {_error}")
    if DEVICE == "cuda":
        torch.cuda.reset_peak_memory_stats()
    t0 = time.perf_counter()
    try:
        with _lock, torch.inference_mode():
            out = pipe({"waveform": torch.from_numpy(audio)[None, :], "sample_rate": SAMPLE_RATE}, **kwargs)
    except torch.cuda.OutOfMemoryError:
        torch.cuda.empty_cache()
        raise HTTPException(503, "CUDA out of memory")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(500, f"diarization failed: {type(exc).__name__}")
    elapsed = (time.perf_counter() - t0) * 1000
    ann = getattr(out, "speaker_diarization", out)
    excl = getattr(out, "exclusive_speaker_diarization", None)
    turns = annotation_to_turns(ann)
    exclusive = annotation_to_turns(excl) if excl is not None else []
    speakers = []
    for t in turns:
        if t["speakerId"] not in speakers:
            speakers.append(t["speakerId"])
    peak = round(torch.cuda.max_memory_allocated() / 2**20, 1) if DEVICE == "cuda" else None
    return {
        "turns": turns,
        "exclusiveTurns": exclusive,
        "overlaps": compute_overlaps(turns),
        "speakers": speakers,
        "device": DEVICE,
        "elapsedMs": round(elapsed, 1),
        "peakVramMB": peak,
    }
