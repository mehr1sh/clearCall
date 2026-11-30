"""Regenerate src/engine/fixtures/yama-dev-traces.json: real Yama outputs (schema 2.0) for the dev calls.

Usage: .venv/bin/python -m intelligence.make_dev_traces src/engine/fixtures/yama-dev-calls.json src/engine/fixtures/yama-dev-traces.json
Windows mirror server/detection/context-analyzer.ts defaults (4 utterances, stride 2).
"""
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from intelligence import classifications as C, yama_service as Y
from intelligence.model_loader import YamaModel
m = YamaModel(); m.load()
calls = json.load(open(sys.argv[1]))
out = {"schemaVersion": C.SCHEMA_VERSION, "model": "LatentAILabs/yama-indic", "note": "Recorded real Yama outputs (schema 2.0) for dev/regression sentences; regenerate with intelligence/make_dev_traces.py.", "calls": {}}
for name, turns in calls.items():
    segs = []; t = 0.0
    for i, (spk, text) in enumerate(turns):
        d = 1.0 + len(text) / 15
        segs.append({"id": f"{name}_s{i+1}", "text": text, "speakerLabel": spk, "startSeconds": round(t, 2), "endSeconds": round(t + d, 2)}); t += d + 0.6
    starts = []; s = 0
    while True:
        starts.append(s)
        if s + 4 >= len(segs): break
        s += 2
    wins = [{"id": f"{name}_w{k+1}", "segmentIds": [x["id"] for x in segs[s:s+4]], "text": "\n".join(x["text"] for x in segs[s:s+4])} for k, s in enumerate(starts)]
    items = [{"id": w["id"], "text": w["text"]} for w in wins] + [{"id": x["id"], "text": x["text"]} for x in segs]
    r = Y.classify(m, items, axes=C.DEFAULT_AXES)
    by = {x["id"]: x for x in r["results"]}
    rnd = lambda d: {k: round(v, 4) for k, v in d.items()}
    ri = lambda it: {a: {"choice": v["choice"], "probabilities": rnd(v["probabilities"]), "confidence": round(v["confidence"], 4)} for a, v in it.items()}
    out["calls"][name] = {
        "segments": segs,
        "windows": [{"id": w["id"], "segmentIds": w["segmentIds"], "scores": rnd(by[w["id"]]["scores"]), "intents": ri(by[w["id"]]["intents"])} for w in wins],
        "segmentScores": {x["id"]: rnd(by[x["id"]]["scores"]) for x in segs},
        "segmentIntents": {x["id"]: ri(by[x["id"]]["intents"]) for x in segs},
    }
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
