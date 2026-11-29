"""Loads SraVaani 1.0 once per process.

Uses the official loading method (AutoModel.from_pretrained, trust_remote_code=True). The remote
code was inspected before enabling it: it loads TorchScript graphs, a preprocessing tensor file and
a SentencePiece tokenizer from the model directory, with no network access beyond the Hub download.
"""
from __future__ import annotations

import os
import threading
import time

import torch

REPO = "ARTPARK-IISc/SraVaani-1.0"


def pick_device(pref: str) -> str:
    pref = (pref or "auto").lower()
    if pref == "auto":
        return "cuda" if torch.cuda.is_available() else "cpu"
    if pref == "cuda" and not torch.cuda.is_available():
        return "cpu"
    return pref


class AsrModel:
    def __init__(self) -> None:
        self.model_dir = os.environ.get("SRAVAANI_DIR", "models/sravaani")
        self.requested = os.environ.get("ASR_DEVICE", "auto")
        self.device = pick_device(self.requested)
        # fp16 on GPU halves memory; the shipped graphs are fp16 on disk.
        self.fp16 = os.environ.get("ASR_FP16", "1") == "1"
        self.model = None
        self.error: str | None = None
        self.load_seconds: float | None = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self.model is not None

    def load(self) -> None:
        with self._lock:
            if self.model is not None:
                return
            from transformers import AutoModel

            if not os.path.isfile(os.path.join(self.model_dir, "model-asr.fp16.ts")):
                self.error = f"SraVaani files not found in {self.model_dir}. Run scripts/download_models.sh (needs approved access to {REPO})."
                raise FileNotFoundError(self.error)
            t0 = time.time()
            kwargs = {"trust_remote_code": True}
            if self.device == "cuda" and self.fp16:
                kwargs["torch_dtype"] = torch.float16
            model = AutoModel.from_pretrained(self.model_dir, **kwargs).to(self.device).eval()
            model._ensure_loaded(self.device)
            self.model = model
            self.error = None
            self.load_seconds = round(time.time() - t0, 2)

    def to_cpu(self) -> None:
        """Recovery path after repeated CUDA OOM: reload on CPU (fp32)."""
        with self._lock:
            self.model = None
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            self.device = "cpu"
        self.load()

    def info(self) -> dict:
        return {"id": REPO, "device": self.device, "loaded": self.loaded, "error": self.error, "loadSeconds": self.load_seconds}
