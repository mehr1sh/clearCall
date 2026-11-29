"""Status report and one real inference smoke test per model.

Distinguishes "access pending / files missing" from implementation errors.
Run: .venv/bin/python -m scripts.verify_models [path/to/audio.wav]
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)


def line(ok: bool | None, label: str, detail: str = "") -> None:
    mark = {True: "OK  ", False: "FAIL", None: "WAIT"}[ok]
    print(f"[{mark}] {label}{(' - ' + detail) if detail else ''}")


def main() -> int:
    failures = 0
    print(f"Python {sys.version.split()[0]}")
    import torch

    cuda = torch.cuda.is_available()
    line(True, f"PyTorch {torch.__version__}", f"CUDA {'available: ' + torch.cuda.get_device_name(0) if cuda else 'not available (CPU mode)'}")
    line(subprocess.run(["ffmpeg", "-version"], capture_output=True).returncode == 0, "FFmpeg")

    from asr.model_loader import AsrModel

    asr = AsrModel()
    if not os.path.isfile(os.path.join(asr.model_dir, "model-asr.fp16.ts")):
        line(None, "SraVaani 1.0", "files missing: access pending or not downloaded (scripts/download_models.sh)")
    else:
        try:
            from asr.transcription import transcribe_array
            import soundfile as sf

            audio_path = sys.argv[1] if len(sys.argv) > 1 else None
            if audio_path:
                with tempfile.TemporaryDirectory() as d:
                    wav = os.path.join(d, "a.wav")
                    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", audio_path, "-ar", "16000", "-ac", "1", wav], check=True)
                    audio, _ = sf.read(wav, dtype="float32")
            else:
                import numpy as np

                audio = np.zeros(16000, dtype="float32")
            t0 = time.time()
            asr.load()
            r = transcribe_array(asr, audio)
            line(True, "SraVaani 1.0", f"{asr.device}, load {asr.load_seconds}s, inference {r['elapsedMs']} ms, {len(r['words'])} words")
            if audio_path:
                print("     transcript:", r["text"][:200])
            del t0
        except Exception as e:  # noqa: BLE001
            failures += 1
            line(False, "SraVaani 1.0", f"{type(e).__name__}: {e}")

    from intelligence.model_loader import YamaModel
    from intelligence.yama_service import classify

    yama = YamaModel()
    if not os.path.isfile(os.path.join(yama.model_dir, "model.safetensors")):
        line(None, "Yama Indic", "files missing (scripts/download_models.sh)")
    else:
        try:
            r = classify(yama, [{"id": "t", "text": "आपका खाता बंद हो जाएगा, अभी OTP बताइए।"}])
            s = r["results"][0]["scores"]
            line(True, "Yama Indic", f"{r['device']}, load {yama.load_seconds}s, {r['decisions']} decisions in {r['elapsedMs']} ms; credential={s['credential']:.2f} threat={s['threat']:.2f}")
        except Exception as e:  # noqa: BLE001
            failures += 1
            line(False, "Yama Indic", f"{type(e).__name__}: {e}")
    if cuda:
        print(f"Peak GPU memory: {torch.cuda.max_memory_allocated() / 1048576:.0f} MB")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
