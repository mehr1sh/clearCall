# Diarization benchmark: pyannote/speaker-diarization-community-1

Run 2026-11-30 on an RTX 4060 Laptop (8 GB), 12 CPU threads, torch 2.8.0+cu128, pyannote.audio 4.1.1.
Other agents were using the same GPU/CPU at the time, so timings are noisy (likely pessimistic).
Raw JSON: `tmp/diarization-benchmark/{cuda,cpu}.json`. Script: `diarization/benchmark.py`.
DER uses pyannote.metrics with a 0.25 s collar, computed on the **exclusive** diarization.

## Data caveat

`datasets/legit/*.wav` (8 synthetic calls, 20-60 s, exact reference turns) are MMS-TTS audio where
speaker B is a **pitch-shifted copy of the same TTS voice** as speaker A. That is a hard and
unrealistic case for a speaker-embedding model; the numbers below say little about real calls.
The reference turns also include TTS lead-in/trailing silence, which inflates "missed detection".
The fraudalign-public mp3s have no speaker annotation, so only the speaker count is reported.

## Quality (legit set, 8 files, 45 reference turns)

| Mode | DER | Miss | False alarm | Confusion | Files with 2 speakers found | Turn assignment accuracy* |
|---|---|---|---|---|---|---|
| automatic speaker count | 0.356 | 0.132 | 0.000 | 0.224 | 3 / 8 | 0.559 |
| `num_speakers=2` | 0.441 | 0.132 | 0.000 | 0.309 | 8 / 8 | 0.618 |

*Reference turn counted correct when its majority exclusive-diarization speaker maps (optimal 1:1
mapping) to its true label. With one speaker found, at most half the turns can be correct, so ~0.5 is
the chance level here. Results were identical on CPU and GPU.

fraudalign-public (6 Hindi mp3s, 321 s total, first 6 `hi_*` files): **2 speakers found in all 6**,
0 s overlap. Not verified against ground truth.

## Speed and memory

| Device | RTF legit (auto) | RTF fraudalign | Model load | Peak VRAM (torch allocated) | Process RSS |
|---|---|---|---|---|---|
| CUDA | 0.026 (~0.4-1.1 s per 20-60 s file) | 0.034 (1.1-2.5 s per file) | 4.0 s | 1629 MB | 1.9 GB (max 2.0 GB) |
| CPU (12 threads) | 0.216 | 0.286 | 1.7 s | — | 1.2 GB (max 2.8 GB) |

GPU is ~8x faster than CPU. CPU is still well under real time (a 5 min call ~1.5 min). Peak VRAM is
torch's allocator peak; the CUDA context adds a few hundred MB more. SraVaani + Yama already use ~3.6 GB,
so the GPU budget fits (~5.5 GB total) but is not roomy on 8 GB.

## Recommendation

**Keep diarization optional and off by default.** On the only annotated data we have, it cannot reliably
separate the two (same-voice) speakers: automatic mode merges them in 5/8 files and forcing 2 speakers
raises confusion. Speaker attribution would be wrong about 40 % of the time, and the risk engine must not
attribute warnings to a caller on that basis. On the real Hindi recordings it does find 2 speakers, which
is encouraging, but that is unverified. If enabled, prefer CPU (`DIAR_DEVICE=cpu`) when the GPU is
shared with ASR + Yama, pass `num_speakers=2` only for known two-party calls, keep roles `unknown`
unless set by the user or an annotation, and evaluate on real annotated two-speaker calls before
turning it on by default.
