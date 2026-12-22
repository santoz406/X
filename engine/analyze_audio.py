"""
X — Local Audio Loudness (LUFS), Silence & Waveform Analyzer
Uses FFmpeg loudnorm + silencedetect for zero-credit broadcast-grade mix auditing.
"""

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any


def run_ffmpeg(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["ffmpeg", "-hide_banner", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def measure_loudness(audio_path: Path, target_lufs: float = -14.0) -> dict[str, Any]:
    res = run_ffmpeg(
        ["-i", str(audio_path), "-af", f"loudnorm=I={target_lufs}:print_format=json", "-f", "null", "-"]
    )
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", res.stderr, re.DOTALL)
    if not match:
        return {"inputI": None, "inputTp": None, "inputLra": None, "recommendedGainDb": 0.0}
    data = json.loads(match.group(0))
    input_i = float(data.get("input_i", -70.0))
    input_tp = float(data.get("input_tp", -70.0))
    input_lra = float(data.get("input_lra", 0.0))
    gain = round(max(-24.0, min(18.0, target_lufs - input_i)), 2) if input_i > -60 else 0.0
    # Prevent clipping beyond -1.0 dBTP
    if input_tp > -60 and input_tp + gain > -1.0:
        gain = round(-1.0 - input_tp, 2)
    return {
        "inputI": round(input_i, 2),
        "inputTp": round(input_tp, 2),
        "inputLra": round(input_lra, 2),
        "targetLufs": target_lufs,
        "recommendedGainDb": gain,
    }


def detect_silences(audio_path: Path, noise_db: float = -35.0, min_duration: float = 0.4) -> list[dict[str, float]]:
    res = run_ffmpeg(
        ["-i", str(audio_path), "-af", f"silencedetect=noise={noise_db}dB:d={min_duration}", "-f", "null", "-"]
    )
    silences: list[dict[str, float]] = []
    cur_start: float | None = None
    for line in res.stderr.splitlines():
        sm = re.search(r"silence_start:\s*([0-9.]+)", line)
        if sm:
            cur_start = float(sm.group(1))
            continue
        em = re.search(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", line)
        if em:
            end_v = float(em.group(1))
            dur_v = float(em.group(2))
            start_v = cur_start if cur_start is not None else max(0.0, end_v - dur_v)
            silences.append({"start": round(start_v, 3), "end": round(end_v, 3), "duration": round(dur_v, 3)})
            cur_start = None
    return silences


def extract_waveform_db(audio_path: Path, bin_ms: int = 25) -> list[float]:
    try:
        import numpy as np
    except ImportError:
        return []
    sr = 8000
    cmd = [
        "ffmpeg",
        "-v",
        "quiet",
        "-i",
        str(audio_path),
        "-ar",
        str(sr),
        "-ac",
        "1",
        "-f",
        "f32le",
        "-",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if res.returncode != 0 or not res.stdout:
        return []
    samples = np.frombuffer(res.stdout, dtype=np.float32)
    step = max(1, int(sr * bin_ms / 1000))
    usable = (len(samples) // step) * step
    if usable == 0:
        return []
    reshaped = samples[:usable].reshape(-1, step)
    peaks = np.max(np.abs(reshaped), axis=1)
    rms = np.sqrt(np.mean(np.square(reshaped), axis=1))
    blended = np.maximum(1e-6, peaks * 0.85 + rms * 0.15)
    db = np.clip(20.0 * np.log10(blended), -70.0, 0.0)
    return [round(float(x), 1) for x in db]


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze audio loudness, silences, and waveform bins.")
    parser.add_argument("audio", help="Input audio/video file path")
    parser.add_argument("--target-lufs", type=float, default=-14.0, help="Target integrated loudness LUFS")
    parser.add_argument("--noise-db", type=float, default=-35.0, help="Silence threshold in dB")
    parser.add_argument("--min-silence", type=float, default=0.4, help="Minimum silence duration in seconds")
    parser.add_argument("--waveform", action="store_true", help="Include downsampled dB waveform bins")
    parser.add_argument("--bin-ms", type=int, default=25, help="Waveform bin width in ms")
    args = parser.parse_args()

    audio_path = Path(args.audio).expanduser().resolve()
    if not audio_path.exists():
        print(json.dumps({"ok": False, "error": f"File not found: {audio_path}"}))
        return 1

    loudness = measure_loudness(audio_path, target_lufs=args.target_lufs)
    silences = detect_silences(audio_path, noise_db=args.noise_db, min_duration=args.min_silence)
    payload: dict[str, Any] = {
        "ok": True,
        "file": str(audio_path),
        "loudness": loudness,
        "silenceCount": len(silences),
        "silenceDuration": round(sum(s["duration"] for s in silences), 3),
        "silences": silences,
    }
    if args.waveform:
        bins = extract_waveform_db(audio_path, bin_ms=args.bin_ms)
        payload["binMs"] = args.bin_ms
        payload["waveformDb"] = bins

    print(json.dumps(payload))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
