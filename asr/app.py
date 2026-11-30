"""ClearCall local model service (FastAPI).

Hosts both pretrained models in one process so memory use is planned together:
  - SraVaani 1.0 (speech recognition)   POST /transcribe
  - Yama Indic (contextual questions)   POST /classify
  - readiness                           GET  /health

Models load once, at startup (or on first use if PRELOAD=0). Requests are processed one at a
time per model (a lock), which keeps GPU memory predictable on a 6-8 GB laptop GPU.
No transcript or audio content is logged.

Run:  .venv/bin/uvicorn asr.app:app --host 127.0.0.1 --port 8001
"""
from __future__ import annotations

import io
import logging
import os
import threading
from contextlib import asynccontextmanager

import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from intelligence.classifications import DEFAULT_AXES, SCHEMA_VERSION
from intelligence.model_loader import YamaModel
from intelligence.yama_service import classify as yama_classify

from .audio_preprocessing import SAMPLE_RATE, speech_ratio
from .model_loader import AsrModel
from .transcription import transcribe_array

log = logging.getLogger("clearcall.ml")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

asr = AsrModel()
yama = YamaModel()
_asr_lock = threading.Lock()
_yama_lock = threading.Lock()
MAX_WAV_BYTES = int(os.environ.get("ML_MAX_WAV_MB", "64")) * 1024 * 1024
MAX_CHUNK_S = float(os.environ.get("ASR_MAX_CHUNK_SECONDS", "30"))


def _try_load(m, name: str) -> None:
    try:
        m.load()
        log.info("%s loaded on %s in %ss", name, m.device, m.load_seconds)
    except Exception as e:  # access pending, files missing, CUDA problem: report, do not crash
        m.error = m.error or f"{type(e).__name__}: {e}"
        log.warning("%s not loaded: %s", name, m.error)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.environ.get("PRELOAD", "1") == "1":
        await run_in_threadpool(_try_load, asr, "SraVaani")
        await run_in_threadpool(_try_load, yama, "Yama")
    yield


app = FastAPI(title="ClearCall model service", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    cuda = {"available": torch.cuda.is_available()}
    if cuda["available"]:
        cuda["name"] = torch.cuda.get_device_name(0)
        cuda["memoryAllocatedMB"] = round(torch.cuda.memory_allocated() / 1048576)
        cuda["maxMemoryAllocatedMB"] = round(torch.cuda.max_memory_allocated() / 1048576)
    return {"asr": asr.info(), "classifier": {**yama.info(), "schemaVersion": SCHEMA_VERSION}, "cuda": cuda}


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)) -> dict:
    data = await file.read(MAX_WAV_BYTES + 1)
    if len(data) > MAX_WAV_BYTES:
        raise HTTPException(413, "Audio too large")
    try:
        audio, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception:
        raise HTTPException(400, "Expected 16 kHz mono PCM WAV") from None
    if sr != SAMPLE_RATE:
        raise HTTPException(400, f"Expected {SAMPLE_RATE} Hz audio, got {sr}")
    mono = audio.mean(axis=1).astype(np.float32)
    if speech_ratio(mono) < 0.01:
        return {"text": "", "words": [], "chunks": [], "device": asr.device, "elapsedMs": 0, "timestampSource": "model-word-timestamps"}
    if not asr.loaded:
        _try_load(asr, "SraVaani")
        if not asr.loaded:
            raise HTTPException(503, asr.error or "SraVaani is not loaded")

    def work():
        with _asr_lock:
            return transcribe_array(asr, mono, MAX_CHUNK_S)

    try:
        return await run_in_threadpool(work)
    except torch.cuda.OutOfMemoryError:
        raise HTTPException(507, "Out of GPU memory") from None


class Item(BaseModel):
    id: str = Field(max_length=64)
    text: str = Field(max_length=8000)
    # Per-item choice axes (e.g. recipient_response only for recipient text); overrides the request's.
    axes: list[str] | None = Field(default=None, max_length=8)


class ClassifyRequest(BaseModel):
    items: list[Item] = Field(max_length=2000)
    signals: list[str] | None = None
    # Choice axes (schema 2.0). None: the default axes. []: yes/no signals only.
    axes: list[str] | None = Field(default=None, max_length=8)


@app.post("/classify")
async def classify(req: ClassifyRequest) -> dict:
    if not yama.loaded:
        _try_load(yama, "Yama")
        if not yama.loaded:
            raise HTTPException(503, yama.error or "Yama is not loaded")
    if not req.items:
        return {"results": [], "device": yama.device, "elapsedMs": 0, "decisions": 0, "truncated": 0, "schemaVersion": SCHEMA_VERSION}

    def work():
        with _yama_lock:
            axes = req.axes if req.axes is not None else DEFAULT_AXES
            return yama_classify(yama, [i.model_dump(exclude_none=True) for i in req.items], req.signals, axes)

    return await run_in_threadpool(work)
