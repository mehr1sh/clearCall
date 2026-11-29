#!/usr/bin/env bash
# Starts the model service (8001), the API (8787) and the web app (3000) natively.
# GPU is used automatically when available. Ctrl+C stops all three.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env ]] && set -a && . ./.env && set +a

export ML_URL=${ML_URL:-http://127.0.0.1:8001}
export DEMO_CACHE=${DEMO_CACHE:-0}
pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap cleanup EXIT INT TERM

.venv/bin/uvicorn asr.app:app --host 127.0.0.1 --port 8001 --log-level warning &
pids+=($!)
npx tsx server/index.ts &
pids+=($!)
npx vite --port 3000 --strictPort &
pids+=($!)
echo "ClearCall: http://localhost:3000  (API :8787, models :8001 - models take ~30 s to load)"
wait -n
