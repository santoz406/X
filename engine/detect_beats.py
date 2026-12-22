"""
X v2.0 — Local Smart Beats & BPM Detector (FFmpeg PCM + NumPy)
Computes spectral/energy onset flux to extract beat timestamps and estimated BPM with zero external APIs.
"""

import argparse
import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np


def decode_mono_pcm(audio_path: Path, sample_rate: int = 22050) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-v",
        "quiet",
        "-i",
        str(audio_path),
        "-ar",
        str(sample_rate),
        "-ac",
        "1",
        "-f",
        "f32le",
        "-",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if res.returncode != 0 or not res.stdout:
        raise RuntimeError(res.stderr.decode("utf-8", errors="replace") or "FFmpeg decode failed")
    return np.frombuffer(res.stdout, dtype=np.float32)


def detect_beats(
    audio_path: Path,
    sensitivity: float = 1.45,
    min_gap_sec: float = 0.28,
    offset_sec: float = 0.0,
    max_beats: int = 400,
) -> dict[str, Any]:
    sr = 22050
    hop_ms = 10
    hop = int(sr * hop_ms / 1000)
    samples = decode_mono_pcm(audio_path, sr)
    duration = float(len(samples)) / sr
    n_frames = len(samples) // hop
    if n_frames < 20:
        return {"ok": True, "durationSec": round(duration, 3), "bpm": 0.0, "beatCount": 0, "beats": []}

    frames = samples[: n_frames * hop].reshape(n_frames, hop)
    energy = np.sqrt(np.mean(np.square(frames), axis=1))
    # Log compression emphasizes percussive transients
    log_e = np.log1p(energy * 25.0)
    onset = np.maximum(0.0, np.diff(log_e, prepend=log_e[0]))

    # Adaptive local threshold (1.5s sliding window)
    win = max(11, int(1500 / hop_ms))
    kernel = np.ones(win, dtype=np.float32) / win
    local_mean = np.convolve(onset, kernel, mode="same")
    local_std = np.sqrt(np.maximum(1e-8, np.convolve(np.square(onset - local_mean), kernel, mode="same")))
    thresh = local_mean + sensitivity * local_std

    min_gap_frames = max(1, int(min_gap_sec * 1000 / hop_ms))
    beats: list[dict[str, float]] = []
    last_idx = -min_gap_frames

    for i in range(2, n_frames - 2):
        val = float(onset[i])
        if val > float(thresh[i]) and val > 0.08:
            if val >= float(onset[i - 1]) and val >= float(onset[i + 1]) and (i - last_idx) >= min_gap_frames:
                t = offset_sec + (i * hop_ms) / 1000.0
                beats.append({"time": round(t, 3), "strength": round(val, 3)})
                last_idx = i
                if len(beats) >= max_beats:
                    break

    bpm = 0.0
    if len(beats) >= 4:
        intervals = np.diff([b["time"] for b in beats])
        valid = intervals[(intervals >= 0.25) & (intervals <= 1.2)]
        if len(valid) >= 2:
            med = float(np.median(valid))
            raw_bpm = 60.0 / med
            while raw_bpm < 75.0:
                raw_bpm *= 2.0
            while raw_bpm > 180.0:
                raw_bpm /= 2.0
            bpm = round(raw_bpm, 1)

    return {
        "ok": True,
        "file": str(audio_path),
        "durationSec": round(duration, 3),
        "bpm": bpm,
        "beatCount": len(beats),
        "beats": beats,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Detect beat timestamps and BPM from audio.")
    parser.add_argument("audio", help="Input audio/video file path")
    parser.add_argument("--sensitivity", type=float, default=1.45, help="Threshold multiplier (lower = more beats)")
    parser.add_argument("--min-gap", type=float, default=0.28, help="Minimum spacing between beats in seconds")
    parser.add_argument("--offset", type=float, default=0.0, help="Timeline offset in seconds")
    parser.add_argument("--max-beats", type=int, default=400)
    args = parser.parse_args()

    p = Path(args.audio).expanduser().resolve()
    if not p.exists():
        print(json.dumps({"ok": False, "error": f"File not found: {p}"}))
        return 1
    try:
        print(json.dumps(detect_beats(p, args.sensitivity, args.min_gap, args.offset, args.max_beats)))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
