"""Timestamp and chunk-boundary tests for asr.transcription.

Fake-model tests always run. The real-model test runs SraVaani on a synthetic long input made by
concatenating datasets/legit/*.wav and is skipped when the model or the recordings are absent.

Run: PRELOAD=0 .venv/bin/python -m pytest asr/test_transcription.py -q
"""
from __future__ import annotations

import glob
import json
import os
from dataclasses import dataclass

import numpy as np
import pytest
import soundfile as sf

os.environ["PRELOAD"] = "0"

from asr.audio_preprocessing import SAMPLE_RATE, Chunk  # noqa: E402
from asr.transcription import transcribe_array, words_from_hypotheses  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@dataclass
class Hyp:
    text: str
    timestamp: dict


def tone(seconds: float, freq: float = 220.0) -> np.ndarray:
    t = np.arange(int(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    return (0.3 * np.sin(2 * np.pi * freq * t) * (1 + 0.5 * np.sin(2 * np.pi * 3 * t))).astype(np.float32)


class GridAsr:
    """Fake model whose 'speech' is one word every 0.5 s of absolute time. It emits exactly the
    grid words that fall wholly inside the audio it is given, named by absolute time, so missing
    or duplicated words at chunk boundaries are detectable."""

    def __init__(self, full: np.ndarray):
        self.full = full
        self.device = "cpu"
        self.model = self

    def load(self):
        pass

    def _offset(self, a: np.ndarray) -> float:
        n = len(a)
        for s in range(0, len(self.full) - n + 1, int(0.02 * SAMPLE_RATE)):
            if np.array_equal(self.full[s:s + n], a):
                return s / SAMPLE_RATE
        raise AssertionError("audio is not a slice of the input")

    def transcribe(self, audio, batch_size=1, return_hypotheses=True, timestamps=True):
        out = []
        for a in audio:
            off = self._offset(a)
            dur = len(a) / SAMPLE_RATE
            ws = []
            k = int(np.ceil(off / 0.5 - 1e-9))
            while k * 0.5 + 0.4 <= off + dur + 1e-9:
                ws.append({"word": f"w{k}", "start": k * 0.5 - off, "end": k * 0.5 + 0.4 - off})
                k += 1
            out.append(Hyp(" ".join(w["word"] for w in ws), {"word": ws}))
        return out


def _gappy(seconds: float) -> np.ndarray:
    # Speech with a short pause every 7.1 s so chunk cuts land at varied places.
    a = tone(seconds)
    for p in np.arange(7.1, seconds, 7.1):
        a[int(p * SAMPLE_RATE): int((p + 0.3) * SAMPLE_RATE)] = 0
    return a


@pytest.mark.parametrize("overlap", [0.0, 1.0])
def test_words_monotonic_inside_chunks_and_never_duplicated(overlap):
    a = _gappy(70)
    r = transcribe_array(GridAsr(a), a, max_chunk_s=15, overlap_s=overlap)
    ws = r["words"]
    assert len(r["chunks"]) >= 5
    starts = [w["start"] for w in ws]
    assert starts == sorted(starts)
    for w in ws:
        assert w["start"] <= w["end"]
        assert any(c["start"] - 1e-6 <= w["start"] and w["end"] <= c["end"] + 1e-6 for c in r["chunks"])
    names = [w["word"] for w in ws]
    assert len(names) == len(set(names)), "a word was duplicated at a chunk boundary"
    assert r["text"].split() == names or overlap == 0


def test_overlap_recovers_words_straddling_a_cut():
    a = _gappy(70)
    plain = {w["word"] for w in transcribe_array(GridAsr(a), a, max_chunk_s=15)["words"]}
    over = {w["word"] for w in transcribe_array(GridAsr(a), a, max_chunk_s=15, overlap_s=1.0)["words"]}
    assert plain <= over
    # Every grid word wholly inside the recording is present exactly once with overlap.
    expected = {f"w{k}" for k in range(int((70 - 0.4) / 0.5) + 1)}
    assert over == expected


def test_words_from_hypotheses_offsets_and_ownership():
    full = np.zeros(SAMPLE_RATE * 20, np.float32)
    c0, c1 = Chunk(0.0, 10.0, full[:160000]), Chunk(10.0, 20.0, full[160000:])
    v0, v1 = Chunk(0.0, 11.0, full[:176000]), Chunk(9.0, 20.0, full[144000:])
    h0 = Hyp("a b", {"word": [{"word": "a", "start": 1.0, "end": 1.5}, {"word": "b", "start": 9.8, "end": 10.4}]})
    # b seen again by chunk 1 at absolute 9.8-10.4 (midpoint 10.1 -> owned by chunk 1).
    h1 = Hyp("b c", {"word": [{"word": "b", "start": 0.8, "end": 1.4}, {"word": "c", "start": 3.0, "end": 3.5}]})
    ws = words_from_hypotheses([c0, c1], [v0, v1], [h0, h1])
    assert [w["word"] for w in ws] == ["a", "b", "c"]
    assert ws[1] == {"word": "b", "start": 10.0, "end": 10.4}
    assert ws[2]["start"] == 12.0


def test_no_overlap_keeps_legacy_offsets():
    full = np.zeros(SAMPLE_RATE * 20, np.float32)
    c0, c1 = Chunk(0.0, 10.0, full[:160000]), Chunk(10.0, 20.0, full[160000:])
    h0 = Hyp("x", {"word": [{"word": "x", "start": 9.5, "end": 10.3}]})
    h1 = Hyp("y", {"word": [{"word": "y", "start": 0.2, "end": 0.6}]})
    ws = words_from_hypotheses([c0, c1], [c0, c1], [h0, h1])
    assert ws == [{"word": "x", "start": 9.5, "end": 10.0}, {"word": "y", "start": 10.2, "end": 10.6}]


# ---------- real SraVaani on a synthetic long input ----------

MODEL_DIR = os.environ.get("SRAVAANI_DIR", os.path.join(ROOT, "models", "sravaani"))
WAVS = sorted(glob.glob(os.path.join(ROOT, "datasets", "legit", "*.wav")))


@pytest.mark.skipif(not (os.path.isfile(os.path.join(MODEL_DIR, "model-asr.fp16.ts")) and len(WAVS) >= 4),
                    reason="SraVaani weights or datasets/legit recordings not present")
def test_real_model_long_concat_boundaries():
    from asr.model_loader import AsrModel
    from scripts.asr_benchmark import norm_text, score

    os.environ["SRAVAANI_DIR"] = MODEL_DIR
    parts, refs = [], []
    for w in WAVS:
        a, sr = sf.read(w, dtype="float32")
        assert sr == SAMPLE_RATE
        parts += [a if a.ndim == 1 else a.mean(axis=1), np.zeros(SAMPLE_RATE // 2, np.float32)]
        refs.append(" ".join(t["text"] for t in json.load(open(w[:-4] + ".json", encoding="utf-8"))["turns"]))
    audio = np.concatenate(parts)
    dur = len(audio) / SAMPLE_RATE
    m = AsrModel()
    r = transcribe_array(m, audio, max_chunk_s=30)
    ws = r["words"]
    assert len(r["chunks"]) >= 5
    assert [w["start"] for w in ws] == sorted(w["start"] for w in ws)
    for w in ws:
        assert 0 <= w["start"] <= w["end"] <= dur + 1e-3
        assert any(c["start"] - 1e-3 <= w["start"] and w["end"] <= c["end"] + 1e-3 for c in r["chunks"])
    # Boundary check: no word repeated across a cut, and no gross loss/duplication overall.
    for c in r["chunks"][1:]:
        before = [w["word"] for w in ws if c["start"] - 2 <= w["start"] < c["start"]]
        after = [w["word"] for w in ws if c["start"] <= w["start"] < c["start"] + 2]
        assert not (before and after and before[-1] == after[0]), f"word repeated across cut at {c['start']}"
    s = score(" ".join(refs), r["text"])
    assert s["ins"] <= 0.05 * s["words"] and s["del"] <= 0.08 * s["words"], s
    assert len(norm_text(r["text"]).split()) == len(ws)
