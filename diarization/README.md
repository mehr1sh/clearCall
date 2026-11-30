# ClearCall diarization service (optional)

FastAPI service on port 8002 implementing the `POST /diarize` / `GET /health` contract in
[docs/CONTRACT.md](../docs/CONTRACT.md). Speaker ids are anonymous (`SPEAKER_00`, ...). The service
never decides who the caller is; roles are mapped in `server/speakers/roles.ts`.

## Model and attribution

Uses **pyannote/speaker-diarization-community-1** by pyannoteAI / Hervé Bredin et al.,
<https://huggingface.co/pyannote/speaker-diarization-community-1>, licensed
**CC-BY-4.0** (<https://creativecommons.org/licenses/by/4.0/>). The model is gated: accept the
conditions on Hugging Face and log in (`huggingface-cli login`) before first use. The code here
does not modify the model. Software: pyannote.audio 4.x (MIT).

## Setup (separate venv; the main `.venv` is not touched)

```sh
uv venv --python .venv/bin/python .venv-diar
VIRTUAL_ENV=$PWD/.venv-diar uv pip install --index-strategy unsafe-best-match \
  --extra-index-url https://download.pytorch.org/whl/cu128 \
  "torch==2.8.*" "torchaudio==2.8.*" pyannote.audio pyannote.metrics \
  fastapi uvicorn python-multipart soundfile psutil
```

Installed and verified: torch 2.8.0+cu128, pyannote.audio 4.1.1, Python 3.12. torchcodec warns at import
(missing libnvrtc.so.13); this is harmless because the service decodes WAV with soundfile and passes the
waveform in memory.

## Run

```sh
HF_HOME=~/.cache/huggingface DIAR_DEVICE=cuda DIAR_PRELOAD=1 \
  .venv-diar/bin/python -m uvicorn --app-dir diarization app:app --host 127.0.0.1 --port 8002
curl -s localhost:8002/health
curl -s -F file=@call.wav -F num_speakers=2 localhost:8002/diarize
```

Env: `DIAR_DEVICE` (`cuda`|`cpu`, default cuda if available), `DIAR_PRELOAD=1` loads the model at
startup (otherwise on first request), `DIAR_MODEL`, `DIAR_MAX_BYTES`.
Input: 16 kHz WAV (multi-channel is averaged to mono). Errors: 400 bad audio/params, 413 too large,
503 model unavailable or CUDA OOM, 500 pipeline failure. Audio and results are never logged
(uvicorn's access log only records method/path/status).

Weights are cached in the Hugging Face cache (`HF_HOME`), outside the repo. Do not commit them.

## Benchmark

`.venv-diar/bin/python diarization/benchmark.py cuda|cpu` -> `tmp/diarization-benchmark/`. Results in
[BENCHMARK.md](BENCHMARK.md).
