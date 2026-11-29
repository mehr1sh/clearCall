"""Loads Yama (LatentAILabs/yama-indic) once per process through the documented thx01 interface."""
from __future__ import annotations

import os
import threading
import time

import torch

REPO = "LatentAILabs/yama-indic"


class YamaModel:
    def __init__(self) -> None:
        self.model_dir = os.environ.get("YAMA_DIR", "models/yama-indic")
        pref = os.environ.get("YAMA_DEVICE", "auto").lower()
        self.device = ("cuda" if torch.cuda.is_available() else "cpu") if pref == "auto" else pref
        if self.device == "cuda" and not torch.cuda.is_available():
            self.device = "cpu"
        self.agent = None
        self.error: str | None = None
        self.load_seconds: float | None = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self.agent is not None

    def load(self) -> None:
        with self._lock:
            if self.agent is not None:
                return
            import thx01

            if not os.path.isfile(os.path.join(self.model_dir, "model.safetensors")):
                self.error = f"Yama files not found in {self.model_dir}. Run scripts/download_models.sh."
                raise FileNotFoundError(self.error)
            t0 = time.time()
            self.agent = thx01.load(self.model_dir, device=self.device)
            self.error = None
            self.load_seconds = round(time.time() - t0, 2)

    def to_cpu(self) -> None:
        with self._lock:
            self.agent = None
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            self.device = "cpu"
        self.load()

    def info(self) -> dict:
        return {"id": REPO, "device": self.device, "loaded": self.loaded, "error": self.error, "loadSeconds": self.load_seconds}
