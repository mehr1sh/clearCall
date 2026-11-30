"""Batched zero-shot classification of transcript windows and segments with Yama (schema 2.0).

For every text, the noul SIGNALS and the choice AXES are answered in ONE `predict_batch` call
(thx01 accepts a per-text question list, so items can ask different axes). thx01 builds one
sequence per (text, question):

    [CLS] <type> question: <instructions> [SEP] [MASK] opt0 [MASK] opt1 ... [SEP] text [SEP]

The sequence limit is 512 tokens and thx01 truncates the *end* of the text. Choice questions with
many options have a much longer head than a noul question, so the text budget is computed from
the measured head length of the longest question asked (not a fixed guess), and long texts are
trimmed from the front here to keep the newest words (the window's latest utterance).
"""
from __future__ import annotations

import time

import torch

from .classifications import AXES, SCHEMA_VERSION, SIGNALS, axis_questions, questions
from .model_loader import YamaModel

MAX_LEN = 512
#: Fallback budget when the tokenizer cannot be used to measure heads (e.g. a test double).
TEXT_TOKEN_BUDGET = 400
_head_cache: dict[tuple, int] = {}


def trim_front(tok, text: str, budget: int = TEXT_TOKEN_BUDGET) -> tuple[str, bool]:
    ids = tok(text, add_special_tokens=False)["input_ids"]
    if len(ids) <= budget:
        return text, False
    return tok.decode(ids[-budget:], skip_special_tokens=True), True


def head_tokens(agent, qs: dict) -> int:
    """Longest measured head ([CLS] question [SEP] options [SEP]) among `qs`, using thx01's own builder."""
    from thx01.common import build_sequence

    worst = 0
    for qid, qdef in qs.items():
        key = (qid, repr(sorted(qdef.items())))
        if key not in _head_cache:
            q = agent._to_internal(qdef)
            ids, _ = build_sequence(agent.tok, "", q, MAX_LEN, agent._head_budget(q))
            _head_cache[key] = len(ids) - 1  # without the final [SEP] that follows the (empty) text
        worst = max(worst, _head_cache[key])
    return worst


def text_budget(agent, qs: dict, margin: int = 4) -> int:
    """Tokens left for the text so head + text + [SEP] stays under 512 for every question."""
    try:
        return max(32, MAX_LEN - head_tokens(agent, qs) - 1 - margin)
    except Exception:  # test doubles without a real tokenizer / thx01 internals
        return TEXT_TOKEN_BUDGET


def _parse(o: dict, keys: list[str], axes: list[str]) -> tuple[dict, dict]:
    ans = o.get("answers", {})
    scores = {k: float(ans[k]["noul"]) for k in keys if k in ans}
    intents = {}
    for a in axes:
        r = ans.get(a)
        if not r or "choice" not in r:
            continue
        intents[a] = {
            "choice": r["choice"],
            "probabilities": {k: float(v) for k, v in r.get("probabilities", {}).items()},
            "confidence": float(r.get("confidence", 0.0)),
        }
    return scores, intents


def classify(model: YamaModel, items: list[dict], keys: list[str] | None = None, axes: list[str] | None = None, batch_size: int = 32) -> dict:
    """Answer noul `keys` (all SIGNALS when None) and choice `axes` (none when None) for every item.

    An item may carry its own `axes` list (e.g. `recipient_response` only for recipient text);
    it overrides the call-level `axes` for that item.
    """
    model.load()
    agent = model.agent
    keys = [k for k in (keys or list(SIGNALS)) if k in SIGNALS]
    base_axes = [a for a in (axes or []) if a in AXES]
    noul = questions(keys)
    texts, qlist, item_axes, truncated = [], [], [], 0
    for it in items:
        ax = [a for a in it["axes"] if a in AXES] if it.get("axes") is not None else base_axes
        qs = {**noul, **axis_questions(ax)}
        t, cut = trim_front(agent.tok, it["text"], text_budget(agent, qs))
        truncated += int(cut)
        texts.append(t)
        qlist.append(qs)
        item_axes.append(ax)
    same = all(q.keys() == qlist[0].keys() for q in qlist) if qlist else True
    qarg = qlist[0] if same and qlist else qlist
    t0 = time.time()
    try:
        out = agent.predict_batch(texts, qarg, batch_size=batch_size)
    except torch.cuda.OutOfMemoryError:
        torch.cuda.empty_cache()
        model.to_cpu()
        out = model.agent.predict_batch(texts, qarg, batch_size=8)
    results = []
    for it, o, ax in zip(items, out, item_axes):
        scores, intents = _parse(o, keys, ax)
        r = {"id": it["id"], "scores": scores}
        if ax:
            r["intents"] = intents
        results.append(r)
    return {
        "results": results,
        "device": str(model.agent.device if model.agent is not None else model.device),
        "elapsedMs": int((time.time() - t0) * 1000),
        "decisions": sum(len(keys) + len(ax) for ax in item_axes),
        "truncated": truncated,
        "schemaVersion": SCHEMA_VERSION,
    }
