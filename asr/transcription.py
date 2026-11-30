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

from .audio_preprocessing import SAMPLE_RATE, Chunk, find_pauses, split_on_silence
from .model_loader import AsrModel


def normalise_text(text: str) -> str:
    """Unicode NFC and whitespace cleanup only. Script and wording are preserved."""
    return " ".join(unicodedata.normalize("NFC", text).split())


def _run(model: AsrModel, views: list) -> list:
    return model.model.transcribe([v.audio for v in views], batch_size=1, return_hypotheses=True, timestamps=True)


def _views(audio: np.ndarray, chunks: list, overlap_s: float) -> list:
    """Audio actually decoded per chunk. With overlap, each chunk also sees `overlap_s` of context
    on both sides; its words are later kept only if their midpoint falls inside the chunk's own
    [start, end) span, so every word is owned by exactly one chunk."""
    if overlap_s <= 0:
        return chunks
    total = len(audio) / SAMPLE_RATE
    out = []
    for c in chunks:
        s = max(0.0, c.start - overlap_s)
        e = min(total, c.end + overlap_s)
        out.append(Chunk(s, e, audio[int(s * SAMPLE_RATE): int(e * SAMPLE_RATE)]))
    return out


def words_from_hypotheses(chunks: list, views: list, hyps: list) -> list:
    """Absolute-time words from per-chunk hypotheses (word times are relative to the view start).
    A word is kept only by the chunk that owns its midpoint, and clipped to that chunk."""
    words = []
    last = len(chunks) - 1
    for i, (c, v, h) in enumerate(zip(chunks, views, hyps)):
        for w in (getattr(h, "timestamp", None) or {}).get("word", []):
            t = normalise_text(w["word"])
            if not t:
                continue
            s = v.start + float(w["start"])
            e = v.start + float(w["end"])
            mid = (s + e) / 2
            if v is not c and ((i > 0 and mid < c.start) or (i < last and mid >= c.end)):
                continue
            s = min(max(s, c.start), c.end)
            e = min(max(e, s), c.end)
            words.append({"word": t, "start": round(s, 3), "end": round(e, 3)})
    # Guard monotonic order (decoder frames are ordered within a chunk; chunks are ordered).
    for a, b in zip(words, words[1:]):
        if b["start"] < a["start"]:
            b["start"] = a["start"]
        if b["end"] < b["start"]:
            b["end"] = b["start"]
    return words


def transcribe_array(model: AsrModel, audio: np.ndarray, max_chunk_s: float = 30.0, overlap_s: float = 0.0) -> dict:
    """Transcribe mono float32 16 kHz audio. Recovers from CUDA OOM by shrinking chunks, then CPU.

    `overlap_s` (default 0, the measured-best setting; see evaluation/ASR_REPORT.md) decodes each
    chunk with extra context and reconciles boundary words by midpoint ownership."""
    model.load()
    t0 = time.time()
    chunk_s = max_chunk_s
    attempts = 0
    while True:
        chunks = split_on_silence(audio, SAMPLE_RATE, max_chunk_s=chunk_s, min_chunk_s=min(8.0, chunk_s / 2))
        try:
            views = _views(audio, chunks, overlap_s)
            hyps = _run(model, views)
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
    words = words_from_hypotheses(chunks, views, hyps)
    if overlap_s > 0:
        text = " ".join(w["word"] for w in words)
    else:
        text = " ".join(normalise_text(h.text) for h in hyps)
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
        "text": normalise_text(text),
        "words": words,
        "pauses": [{"start": a, "end": b} for a, b in pauses],
        "chunks": [{"start": round(c.start, 3), "end": round(c.end, 3)} for c in chunks],
        "device": model.device,
        "elapsedMs": int((time.time() - t0) * 1000),
        "timestampSource": "model-word-timestamps",
    }
