"""Silence-aware chunking of 16 kHz mono PCM audio for SraVaani.

SraVaani transcribes a whole file in one pass, but very long inputs use a lot of GPU memory.
We split only at real pauses (lowest-energy frames), never inside speech, and use no overlap,
so no words are duplicated or cut. Chunk start offsets are added back to word timestamps.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import soundfile as sf

SAMPLE_RATE = 16000
FRAME = 0.02  # 20 ms analysis frames


@dataclass
class Chunk:
    start: float  # seconds
    end: float
    audio: np.ndarray  # float32 mono, 16 kHz


def read_wav(path: str) -> tuple[np.ndarray, int]:
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    return data, int(sr)


def frame_energy(audio: np.ndarray, sr: int = SAMPLE_RATE) -> np.ndarray:
    n = int(sr * FRAME)
    usable = len(audio) - len(audio) % n
    if usable <= 0:
        return np.zeros(0, dtype=np.float32)
    frames = audio[:usable].reshape(-1, n)
    return 10 * np.log10(np.mean(frames**2, axis=1) + 1e-10)


def split_on_silence(audio: np.ndarray, sr: int = SAMPLE_RATE, max_chunk_s: float = 30.0, min_chunk_s: float = 8.0) -> list[Chunk]:
    """Split into chunks of at most `max_chunk_s`, cutting at the quietest 20 ms frame in the
    allowed range. Audio shorter than `max_chunk_s` is returned as one chunk."""
    total = len(audio) / sr
    if total <= max_chunk_s:
        return [Chunk(0.0, total, audio)]
    energy = frame_energy(audio, sr)
    # Smooth over 200 ms so a cut lands in a real pause, not a stop consonant.
    k = 10
    smooth = np.convolve(energy, np.ones(k) / k, mode="same") if len(energy) >= k else energy
    chunks: list[Chunk] = []
    start_f = 0
    max_f = int(max_chunk_s / FRAME)
    min_f = int(min_chunk_s / FRAME)
    n_frames = len(smooth)
    while n_frames - start_f > max_f:
        lo, hi = start_f + min_f, start_f + max_f
        cut = lo + int(np.argmin(smooth[lo:hi]))
        chunks.append(_chunk(audio, sr, start_f, cut))
        start_f = cut
    chunks.append(_chunk(audio, sr, start_f, None))
    return chunks


def _chunk(audio: np.ndarray, sr: int, f0: int, f1: int | None) -> Chunk:
    s0 = int(f0 * FRAME * sr)
    s1 = len(audio) if f1 is None else int(f1 * FRAME * sr)
    return Chunk(s0 / sr, s1 / sr, audio[s0:s1])


def speech_ratio(audio: np.ndarray, sr: int = SAMPLE_RATE, floor_db: float = -45.0) -> float:
    """Fraction of frames above an energy floor; used to reject silent uploads."""
    e = frame_energy(audio, sr)
    return float(np.mean(e > floor_db)) if len(e) else 0.0


def find_pauses(audio: np.ndarray, sr: int = SAMPLE_RATE, min_pause_s: float = 0.3, margin_db: float = 25.0) -> list[tuple[float, float]]:
    """Silent stretches (relative to the recording's loudness) of at least `min_pause_s`.

    SraVaani word end times equal the next word's start, so pauses are not visible in its
    timestamps; these intervals let utterances be split at real silences."""
    e = frame_energy(audio, sr)
    if len(e) == 0:
        return []
    floor = max(float(np.percentile(e, 95)) - margin_db, -60.0)
    quiet = e < floor
    out, start = [], None
    for i, q in enumerate(np.append(quiet, False)):
        if q and start is None:
            start = i
        elif not q and start is not None:
            if (i - start) * FRAME >= min_pause_s:
                out.append((round(start * FRAME, 3), round(i * FRAME, 3)))
            start = None
    return out
