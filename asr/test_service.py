"""Unit tests for the model service with fake models (fast, no weights needed).
Real-model smoke tests live in scripts/verify_models.py and the evaluation script.

Run: PRELOAD=0 .venv/bin/python -m pytest asr -q
"""
from __future__ import annotations

import io
import os
from dataclasses import dataclass

import numpy as np
import pytest
import soundfile as sf

os.environ["PRELOAD"] = "0"

from asr.audio_preprocessing import SAMPLE_RATE, split_on_silence, speech_ratio  # noqa: E402
from asr.transcription import normalise_text, transcribe_array  # noqa: E402
from intelligence.classifications import SIGNALS, questions  # noqa: E402
from intelligence.yama_service import classify, trim_front  # noqa: E402


def speechy(seconds: float, freq: float = 220.0) -> np.ndarray:
    t = np.arange(int(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    return (0.3 * np.sin(2 * np.pi * freq * t) * (1 + 0.5 * np.sin(2 * np.pi * 3 * t))).astype(np.float32)


def silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * SAMPLE_RATE), dtype=np.float32)


# ---------- chunking ----------

def test_short_audio_is_one_chunk():
    a = speechy(5)
    chunks = split_on_silence(a, max_chunk_s=30)
    assert len(chunks) == 1 and chunks[0].start == 0 and abs(chunks[0].end - 5) < 1e-6


def test_long_audio_is_cut_in_silences_without_overlap_or_loss():
    parts = []
    for i in range(6):  # 6 x (9 s speech + 1 s pause) = 60 s
        parts += [speechy(9, 200 + 20 * i), silence(1.0)]
    a = np.concatenate(parts)
    chunks = split_on_silence(a, max_chunk_s=25, min_chunk_s=8)
    assert all(c.end - c.start <= 25 + 1e-6 for c in chunks)
    # Contiguous, no overlap, nothing dropped.
    assert chunks[0].start == 0
    for x, y in zip(chunks, chunks[1:]):
        assert abs(x.end - y.start) < 1e-6
    assert sum(len(c.audio) for c in chunks) == len(a)
    # Every cut lands inside a pause (energy at the cut point is silence).
    for c in chunks[1:]:
        s = int(c.start * SAMPLE_RATE)
        assert np.abs(a[s - 160 : s + 160]).max() < 1e-3


def test_speech_ratio_rejects_silence():
    assert speech_ratio(silence(3)) < 0.01
    assert speech_ratio(speechy(3)) > 0.9


# ---------- transcription parsing ----------

@dataclass
class Hyp:
    text: str
    timestamp: dict


class FakeSra:
    def __init__(self, outputs):
        self.outputs = outputs
        self.calls = 0

    def transcribe(self, audio, batch_size=1, return_hypotheses=True, timestamps=True):
        assert return_hypotheses and timestamps
        out = self.outputs[self.calls : self.calls + len(audio)]
        self.calls += len(audio)
        return out


class FakeAsr:
    device = "cpu"

    def __init__(self, model):
        self.model = model

    def load(self):
        pass

    def to_cpu(self):
        pass


def test_word_timestamps_are_offset_by_chunk_start_and_script_is_preserved():
    parts = []
    for _ in range(3):
        parts += [speechy(9), silence(1.0)]
    a = np.concatenate(parts)  # 30 s -> 2 chunks at max 20 s
    hyp = lambda t: Hyp(t, {"word": [{"word": w, "start": 0.5 * i, "end": 0.5 * i + 0.4} for i, w in enumerate(t.split())]})
    fake = FakeSra([hyp("आपका खाता"), hyp("OTP बताइए"), hyp("धन्यवाद")])
    r = transcribe_array(FakeAsr(fake), a, max_chunk_s=20)
    assert len(r["chunks"]) >= 2
    assert r["text"].startswith("आपका खाता OTP बताइए")  # original script, no translation
    second = r["chunks"][1]["start"]
    assert r["words"][2]["word"] == "OTP" and abs(r["words"][2]["start"] - second) < 1e-3
    assert r["timestampSource"] == "model-word-timestamps"


def test_normalise_text_is_nfc_and_whitespace_only():
    # NFC composes Latin e + acute; Devanagari nukta forms stay decomposed (composition exclusion).
    assert normalise_text("  cafe\u0301   OTP  ") == "caf\u00e9 OTP"
    assert normalise_text("\u0915\u093c  ओटीपी") == "\u0915\u093c ओटीपी"


# ---------- Yama ----------

class FakeTok:
    def __call__(self, text, add_special_tokens=False):
        return {"input_ids": list(range(len(text.split())))}

    def decode(self, ids, skip_special_tokens=True):
        return " ".join(f"t{i}" for i in ids)


class FakeAgent:
    tok = FakeTok()
    device = "cpu"

    def __init__(self):
        self.seen = None

    def predict_batch(self, texts, qs, batch_size=32):
        self.seen = (texts, qs)
        return [{"model": "THX-01", "answers": {k: {"type": "noul", "noul": 0.9 if ("OTP" in t and k == "credential") else 0.1, "confidence": 0.9} for k in qs}} for t in texts]


class FakeYama:
    device = "cpu"

    def __init__(self):
        self.agent = FakeAgent()

    def load(self):
        pass


def test_questions_are_english_noul_and_cover_all_signals():
    q = questions()
    assert list(q) == list(SIGNALS) and len(q) == 10
    assert all(v["type"] == "noul" and v["instructions"].endswith("?") for v in q.values())


def test_classify_batches_all_questions_and_parses_scores():
    y = FakeYama()
    r = classify(y, [{"id": "a", "text": "Tell me the OTP"}, {"id": "b", "text": "दिन अच्छा हो"}])
    texts, qs = y.agent.seen
    assert texts == ["Tell me the OTP", "दिन अच्छा हो"]  # original text sent unchanged
    assert len(qs) == 10
    assert r["results"][0]["scores"]["credential"] == 0.9
    assert r["results"][1]["scores"]["credential"] == 0.1
    assert r["decisions"] == 20


def test_long_text_is_trimmed_from_the_front_to_keep_the_newest_words():
    tok = FakeTok()
    text = " ".join(f"w{i}" for i in range(500))
    out, cut = trim_front(tok, text, budget=10)
    assert cut and out.split()[-1] == "t499" and len(out.split()) == 10


# ---------- API ----------

def wav_bytes(a: np.ndarray, sr: int = SAMPLE_RATE) -> bytes:
    b = io.BytesIO()
    sf.write(b, a, sr, format="WAV", subtype="PCM_16")
    return b.getvalue()


@pytest.fixture()
def client(monkeypatch):
    from fastapi.testclient import TestClient

    import asr.app as appmod

    return TestClient(appmod.app), appmod


def test_health_reports_unloaded_models_without_failing(client):
    c, appmod = client
    r = c.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["asr"]["id"] == "ARTPARK-IISc/SraVaani-1.0"
    assert body["classifier"]["id"] == "LatentAILabs/yama-indic"


def test_transcribe_rejects_wrong_sample_rate_and_returns_empty_for_silence(client):
    c, _ = client
    r = c.post("/transcribe", files={"file": ("a.wav", wav_bytes(speechy(1), 8000), "audio/wav")})
    assert r.status_code == 400
    r = c.post("/transcribe", files={"file": ("a.wav", wav_bytes(silence(2)), "audio/wav")})
    assert r.status_code == 200 and r.json()["words"] == []


def test_transcribe_returns_503_when_model_unavailable(client, monkeypatch):
    c, appmod = client
    monkeypatch.setattr(appmod.asr, "model", None)
    monkeypatch.setattr(appmod.asr, "model_dir", "/nonexistent")
    r = c.post("/transcribe", files={"file": ("a.wav", wav_bytes(speechy(2)), "audio/wav")})
    assert r.status_code == 503 and "not found" in r.json()["detail"]


def test_classify_endpoint_uses_loaded_model(client, monkeypatch):
    c, appmod = client
    fake = FakeYama()
    monkeypatch.setattr(appmod, "yama", type("Y", (), {"loaded": True, "device": "cpu", "agent": fake.agent, "load": lambda self: None})())
    r = c.post("/classify", json={"items": [{"id": "x", "text": "Share your OTP now"}]})
    assert r.status_code == 200
    assert r.json()["results"][0]["scores"]["credential"] == 0.9
