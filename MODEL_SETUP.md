# Model setup

ClearCall runs two pretrained models locally. There is no training, no fine-tuning and no paid or remote inference API. If a model is unavailable, the app reports it; it never falls back to another speech model such as Whisper or to a generative LLM.

| Role | Model | Licence | Access | Size |
|---|---|---|---|---|
| Speech recognition | [ARTPARK-IISc/SraVaani-1.0](https://huggingface.co/ARTPARK-IISc/SraVaani-1.0): FastConformer, hybrid TDT-CTC, ~430M params, FP16 TorchScript | MIT | **Gated**: accept the conditions on the model page | ~870 MB |
| Context classification | [LatentAILabs/yama-indic](https://huggingface.co/LatentAILabs/yama-indic): XLM-R-large encoder with a decision head, ~586M params | Apache-2.0 | Public | ~1.2 GB |

Weights go in `models/` (gitignored), never in Git.

## 1. Hugging Face access

1. Sign in at huggingface.co and open https://huggingface.co/ARTPARK-IISc/SraVaani-1.0.
2. Accept the access conditions. The repo is auto-approved, so access is granted immediately.
3. Log in locally with `hf auth login` (or `huggingface-cli login`), or `export HF_TOKEN=...`. Never put the token in source files or commit `.env`.

If SraVaani returns HTTP 403, access is still pending: the setup script prints `ACCESS PENDING`. That is an access problem, not a bug.

## 2. Install and download

```bash
./scripts/setup.sh            # Python venv + deps, npm install, model download, smoke tests
# or step by step:
./scripts/download_models.sh  # models/sravaani, models/yama-indic
.venv/bin/python -m scripts.verify_models path/to/call.mp3   # one real inference per model
```

Requirements:
- Python 3.10–3.13. Python 3.14 is too new for some wheels; set `PYTHON=python3.12`.
- FFmpeg and Node.js 22 or newer.
- For GPU, an NVIDIA driver. The PyPI `torch` wheel bundles CUDA.

## 3. How each model is used

### SraVaani 1.0
We use the official loading method, `AutoModel.from_pretrained(dir, trust_remote_code=True)`, then `model.transcribe(..., return_hypotheses=True, timestamps=True)`.

We read the remote code before enabling `trust_remote_code`:
- `modeling_sravaani.py` loads the TorchScript graph `model-asr.fp16.ts`, the preprocessing tensors (`preproc.pt`) and the SentencePiece tokenizer.
- It makes no network calls beyond Hugging Face Hub file download, and it does not `exec` anything.

Behaviour:
- **Word timestamps** come from the TDT decoder's emission frames (80 ms resolution) and are returned per word. ClearCall uses these timestamps directly and does not estimate any of its own.
- **Language:** the model does not report one. ClearCall labels each segment with a script-based guess (`hi`, `en` or `hi-en`) and calls it a guess.
- **Chunking:** recordings longer than `ASR_MAX_CHUNK_SECONDS` (default 30 s) are split only at the quietest point of a real pause, with no overlap. Nothing is duplicated or dropped, and each chunk's offset is added back to its word timestamps.
- **Output** is in the original language and script. ClearCall applies Unicode NFC normalisation and whitespace cleanup only, and never translates.
- **Accuracy varies by language.** The model card reports average WER of 12.4% for Hindi, 14.8% for English, 26.2% for Tamil, 27.7% for Malayalam, and more than 50% for several low-resource languages. Equal quality across all 65 languages is not claimed.

### Yama Indic
We use the documented `thx01` interface: `thx01.load(dir)` and `agent.predict_batch(texts, questions)`.
- **Questions:** ten English yes/no (`noul`) questions are asked per text in one batched call (`intelligence/classifications.py`). The text stays in its original language and script.
- **Output:** `answers[q]["noul"]`, which is P(yes) from the model's calibrated head. ClearCall uses this as a signal for the rule engine, **not** as a probability that the call is a fraud.
- **Input limit:** 512 tokens per (question, text). Long texts are trimmed from the front so the newest words are kept.

## 4. Devices and memory

The model service (`asr/app.py`) loads both models once at startup and serialises requests per model.

| Variable | Default | Meaning |
|---|---|---|
| `ASR_DEVICE` | `auto` | `cuda` if available, else `cpu` |
| `ASR_FP16` | `1` | Keep SraVaani in FP16 on GPU (CPU always runs FP32) |
| `YAMA_DEVICE` | `auto` | `cuda` if available, else `cpu` |
| `ASR_MAX_CHUNK_SECONDS` | `30` | Longest audio chunk per ASR pass |

Out-of-memory recovery:
- **SraVaani:** on a CUDA out-of-memory error it retries with 12 s chunks, then reloads on CPU.
- **Yama:** reloads on CPU.

The measured device choice, peak memory and timings are in TEST_RESULTS.md ("Performance").

Yama is asked the question schema in `intelligence/classifications.py` (`SCHEMA_VERSION = "2.0"`). It contains 10 yes/no signals and 4 choice axes in one `predict_batch` per text. Texts are trimmed from the front so that the longest question plus text stays under 512 tokens.

## 4a. Optional speaker diarization (pyannote Community-1)

[pyannote/speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) is CC-BY-4.0 and gated. To set it up:
1. Accept its conditions on Hugging Face with the same account as SraVaani.
2. Install it in a **separate** venv, so that its torch never changes the main `.venv` (see [diarization/README.md](diarization/README.md)).
3. Start it with `DIARIZE=1 ./scripts/run_local.sh` (port 8002), or set `DIARIZE_URL` for the API.

| Variable | Default | Meaning |
|---|---|---|
| `DIARIZE_URL` | empty (off) | API → diarization service URL. Empty means `diarization.status = "skipped"` |
| `DIAR_DEVICE` | `cuda` if available | `cpu` keeps it off the GPU (about 8 times slower) |
| `DIARIZE_TIMEOUT_SECONDS` | 300 | the API gives up and continues without speakers |

With all three models on one 8 GB GPU the device peaked at 6.3 GB. Docker Compose does not include diarization.

## 5. Docker

```bash
docker compose up --build                                               # CPU
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build  # NVIDIA GPU
```

`./models` is mounted read-only into the `ml` container, so download the models first.
- The `ml` health check checks only that the service is running. A pending model download or access approval does not fail it.
- Model readiness is reported at `/api/health` and in the demo panel beside the phone.
