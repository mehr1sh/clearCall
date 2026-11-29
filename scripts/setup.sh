#!/usr/bin/env bash
# One-time local setup (native, so an NVIDIA GPU can be used without Docker passthrough).
# Checks Python, installs dependencies, checks Hugging Face login, downloads models,
# and runs one real inference per model.
set -euo pipefail
cd "$(dirname "$0")/.."

PY=${PYTHON:-python3.12}
command -v "$PY" >/dev/null || PY=python3
"$PY" - <<'EOF'
import sys
v = sys.version_info
assert (3, 10) <= v[:2] <= (3, 13), f"Python 3.10-3.13 required (found {v.major}.{v.minor}); set PYTHON=python3.12"
print(f"Python {v.major}.{v.minor} ok")
EOF
command -v ffmpeg >/dev/null || { echo "FFmpeg is required (e.g. apt install ffmpeg / pacman -S ffmpeg)"; exit 1; }
command -v node >/dev/null || { echo "Node.js 22+ is required"; exit 1; }

if command -v uv >/dev/null; then
  uv venv -q -p "$PY" .venv
  uv pip install -q -p .venv/bin/python -r asr/requirements.txt
else
  "$PY" -m venv .venv
  .venv/bin/pip install -q -r asr/requirements.txt
fi
npm install --silent

if [[ -n "${HF_TOKEN:-}" || -f "$HOME/.cache/huggingface/token" ]]; then
  echo "Hugging Face token found (not shown)."
else
  echo "No Hugging Face token. SraVaani is gated: run 'hf auth login' or export HF_TOKEN after accepting"
  echo "the conditions at https://huggingface.co/ARTPARK-IISc/SraVaani-1.0"
fi
./scripts/download_models.sh
.venv/bin/python -m scripts.verify_models || true
echo "Setup finished. Start everything with: ./scripts/run_local.sh"
