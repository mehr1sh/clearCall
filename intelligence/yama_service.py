"""Batched zero-shot classification of transcript windows and segments with Yama.

All ten ClearCall questions are answered for every text in one `predict_batch` call. thx01 builds
one sequence per (text, question): "[CLS] noul question: ... [SEP] [MASK] no [MASK] yes [SEP] text".
The sequence limit is 512 tokens and thx01 truncates the *end* of the text, so long texts are
trimmed from the front here to keep the newest words (the window's latest utterance).
"""
from __future__ import annotations

import time

import torch

from .classifications import SIGNALS, questions
from .model_loader import YamaModel

# Room for "[CLS] noul question: <longest instruction> [SEP] [MASK] no [MASK] yes [SEP] ... [SEP]".
TEXT_TOKEN_BUDGET = 400


def trim_front(tok, text: str, budget: int = TEXT_TOKEN_BUDGET) -> tuple[str, bool]:
    ids = tok(text, add_special_tokens=False)["input_ids"]
    if len(ids) <= budget:
        return text, False
    return tok.decode(ids[-budget:], skip_special_tokens=True), True


def classify(model: YamaModel, items: list[dict], keys: list[str] | None = None, batch_size: int = 32) -> dict:
    model.load()
    agent = model.agent
    keys = [k for k in (keys or list(SIGNALS)) if k in SIGNALS]
    qs = questions(keys)
    texts, truncated = [], 0
    for it in items:
        t, cut = trim_front(agent.tok, it["text"])
        truncated += int(cut)
        texts.append(t)
    t0 = time.time()
    try:
        out = agent.predict_batch(texts, qs, batch_size=batch_size)
    except torch.cuda.OutOfMemoryError:
        torch.cuda.empty_cache()
        model.to_cpu()
        out = model.agent.predict_batch(texts, qs, batch_size=8)
    results = []
    for it, o in zip(items, out):
        results.append({"id": it["id"], "scores": {k: float(o["answers"][k]["noul"]) for k in keys}})
    return {
        "results": results,
        "device": str(model.agent.device if model.agent is not None else model.device),
        "elapsedMs": int((time.time() - t0) * 1000),
        "decisions": len(items) * len(keys),
        "truncated": truncated,
    }
