#!/usr/bin/env bash
# Downloads the two pretrained models into models/ (gitignored). Uses HF_TOKEN or the token saved
# by `huggingface-cli login` / `hf auth login`. The token is never printed.
#   SraVaani 1.0 is gated: accept its conditions at https://huggingface.co/ARTPARK-IISc/SraVaani-1.0
#   Yama Indic is public:   https://huggingface.co/LatentAILabs/yama-indic
set -euo pipefail
cd "$(dirname "$0")/.."

TOKEN="${HF_TOKEN:-}"
[[ -z "$TOKEN" && -f "$HOME/.cache/huggingface/token" ]] && TOKEN="$(cat "$HOME/.cache/huggingface/token")"
AUTH=()
[[ -n "$TOKEN" ]] && AUTH=(-H "Authorization: Bearer $TOKEN")

fetch() { # repo dest file...
  local repo=$1 dest=$2; shift 2
  local status=0
  for f in "$@"; do
    mkdir -p "$dest/$(dirname "$f")"
    if [[ -s "$dest/$f" ]]; then continue; fi
    code=$(curl -sL -w '%{http_code}' "${AUTH[@]}" -o "$dest/$f.part" "https://huggingface.co/$repo/resolve/main/$f")
    if [[ "$code" == "200" ]]; then mv "$dest/$f.part" "$dest/$f"; else rm -f "$dest/$f.part"; status=$code; break; fi
  done
  return $([[ $status == 0 ]] && echo 0 || echo 1)
}

echo "== SraVaani 1.0 (gated)"
if fetch ARTPARK-IISc/SraVaani-1.0 models/sravaani config.json configuration_sravaani.py modeling_sravaani.py processing_sravaani.py \
     model_meta.json preproc.pt tokenizer.model model-asr.fp16.ts README.md; then
  echo "   ok: models/sravaani"
else
  echo "   ACCESS PENDING or failed. Accept the conditions at https://huggingface.co/ARTPARK-IISc/SraVaani-1.0"
  echo "   while logged in, make sure HF_TOKEN (or hf auth login) uses that account, then re-run."
fi

echo "== Yama Indic"
if fetch LatentAILabs/yama-indic models/yama-indic config.json rl_agent_config.json encoder/config.json \
     tokenizer/tokenizer.json tokenizer/tokenizer_config.json model.safetensors LICENSE LICENSES.md NOTICE README.md; then
  echo "   ok: models/yama-indic"
else
  echo "   download failed (network?)"
fi
du -sh models/* 2>/dev/null || true
