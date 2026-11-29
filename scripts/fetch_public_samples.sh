#!/usr/bin/env bash
# Downloads the public FraudAlign-MCS gallery clips (English, Hindi, Hinglish) for local, non-commercial
# evaluation. They are NOT redistributed and are gitignored. See DATASET_ATTRIBUTION.md.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p datasets/fraudalign-public
BASE=https://raw.githubusercontent.com/Helixometry/FraudSpeechAlignment/HEAD/audio
for lang in en hi hinglish; do
  for f in $(curl -s "https://api.github.com/repos/Helixometry/FraudSpeechAlignment/contents/audio/NEG-gen-$lang" | grep -o '"name": *"[^"]*"' | cut -d'"' -f4); do
    out="datasets/fraudalign-public/$f.mp3"
    [[ -s "$out" ]] || curl -sfL "$BASE/NEG-gen-$lang/$f/$f.mp3" -o "$out" || echo "failed: $f"
  done
done
ls datasets/fraudalign-public | wc -l
