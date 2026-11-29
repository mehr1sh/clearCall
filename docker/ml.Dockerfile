# ClearCall model service (FastAPI + PyTorch): SraVaani 1.0 and Yama Indic.
# Default build is CPU-only. For an NVIDIA GPU: --build-arg TORCH_INDEX=https://download.pytorch.org/whl/cu128
# and run with the "gpu" compose profile. Model weights are mounted from ./models, never baked in.
FROM python:3.12-slim
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY asr/requirements.txt asr/requirements.txt
RUN pip install --no-cache-dir torch torchaudio --index-url "$TORCH_INDEX" \
 && pip install --no-cache-dir -r asr/requirements.txt
COPY asr ./asr
COPY intelligence ./intelligence
ENV SRAVAANI_DIR=/models/sravaani YAMA_DIR=/models/yama-indic HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
RUN useradd -m app && chown -R app /app
USER app
EXPOSE 8001
# Liveness only: model readiness (e.g. access still pending) is reported by /health, not as a failure.
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8001/health')"
CMD ["uvicorn", "asr.app:app", "--host", "0.0.0.0", "--port", "8001"]
