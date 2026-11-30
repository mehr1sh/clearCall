"""Transcription with real word timestamps.

SraVaani's `transcribe(..., timestamps=True)` returns word start/end times derived from the TDT
decoder's emission frames (8x subsampling, 80 ms per frame). We add each chunk's start offset.
Text is returned exactly as decoded: original language and script, no translation.
"""
from __future__ import annotations

import time
import unicodedata

import numpy as np
import torch

from .audio_preprocessing import SAMPLE_RATE, find_pauses, split_on_silence
from .model_loader import AsrModel


def normalise_text(text: str) -> str:
    """Unicode NFC and whitespace cleanup only. Script and wording are preserved."""
    return " ".join(unicodedata.normalize("NFC", text).split())


def _run(model: AsrModel, chunks: list) -> list:
    return model.model.transcribe([c.audio for c in chunks], batch_size=1, return_hypotheses=True, timestamps=True)


def transcribe_array(model: AsrModel, audio: np.ndarray, max_chunk_s: float = 30.0) -> dict:
    """Transcribe mono float32 16 kHz audio. Recovers from CUDA OOM by shrinking chunks, then CPU."""
    model.load()
    t0 = time.time()
    chunk_s = max_chunk_s
    attempts = 0
    while True:
        chunks = split_on_silence(audio, SAMPLE_RATE, max_chunk_s=chunk_s, min_chunk_s=min(8.0, chunk_s / 2))
        try:
            hyps = _run(model, chunks)
            break
        except torch.cuda.OutOfMemoryError:
            attempts += 1
            torch.cuda.empty_cache()
            if attempts == 1 and chunk_s > 12:
                chunk_s = 12.0
                continue
            model.to_cpu()
            if attempts > 2:
                raise
    words, texts = [], []
    for c, h in zip(chunks, hyps):
        texts.append(normalise_text(h.text))
        for w in (h.timestamp or {}).get("word", []):
            t = normalise_text(w["word"])
            if not t:
                continue
            words.append({"word": t, "start": round(c.start + w["start"], 3), "end": round(min(c.start + w["end"], c.end), 3)})
    # Clip word ends at the start of a following pause, so utterances can split at silences.
    pauses = find_pauses(audio)
    for w in words:
        for ps, pe in pauses:
            if w["start"] < ps < w["end"]:
                w["end"] = ps
                break
    if model.device == "cuda":
        torch.cuda.synchronize()
    return {
        "text": normalise_text(" ".join(texts)),
        "words": words,
        "pauses": [{"start": a, "end": b} for a, b in pauses],
        "chunks": [{"start": round(c.start, 3), "end": round(c.end, 3)} for c in chunks],
        "device": model.device,
        "elapsedMs": int((time.time() - t0) * 1000),
        "timestampSource": "model-word-timestamps",
    }
