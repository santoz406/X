"""
X v2.0 — Premiere Output Quality & Telemetry Benchmark Engine
Scores an edit 0-100% across Audio, Pacing, Color, Captions, and Hygiene with concrete auto-fixes.
"""

import argparse
import json
from pathlib import Path
from typing import Any

from analyze_audio import detect_silences, measure_loudness
from analyze_color import analyze_frames


def score_audio(loudness: dict[str, Any], target_lufs: float = -14.0) -> tuple[float, list[str]]:
    fixes: list[str] = []
    inp = loudness.get("inputI")
    tp = loudness.get("inputTp")
    if inp is None or inp < -60:
        return 40.0, ["Audio is silent or unreadable."]
    diff = abs(inp - target_lufs)
    s = max(0.0, 100.0 - diff * 4.5)
    if diff > 1.5:
        gain = loudness.get("recommendedGainDb", 0.0)
        fixes.append(f"Normalize audio gain by {gain:+.2f} dB to approach {target_lufs} LUFS.")
    if tp is not None and tp > -1.0:
        s = max(0.0, s - (tp + 1.0) * 15.0)
        fixes.append(f"True peak {tp:.2f} dBTP exceeds -1.0 dBTP; apply Hard Limiter.")
    return round(s, 1), fixes


def score_pacing(silences: list[dict[str, float]], duration: float) -> tuple[float, list[str]]:
    fixes: list[str] = []
    if duration <= 0:
        return 75.0, []
    total_sil = sum(x["duration"] for x in silences)
    ratio = total_sil / duration
    long_pauses = [x for x in silences if x["duration"] >= 1.2]
    s = max(0.0, 100.0 - ratio * 160.0 - len(long_pauses) * 3.5)
    if len(long_pauses) > 0:
        fixes.append(f"Run Auto Cut to remove {len(long_pauses)} long pause(s) (>=1.2s) totaling {total_sil:.1f}s.")
    return round(s, 1), fixes


def score_captions(transcript_path: Path | None) -> tuple[float, list[str]]:
    if not transcript_path or not transcript_path.exists():
        return 70.0, ["No caption transcript audited yet; run Captions for full score."]
    data = json.loads(transcript_path.read_text(encoding="utf-8"))
    cues = data.get("cues", [])
    if not cues:
        return 50.0, ["Transcript contains zero subtitle cues."]
    bad_cps = 0
    long_lines = 0
    for c in cues:
        dur = max(0.1, float(c["end"]) - float(c["start"]))
        txt = str(c["text"])
        if len(txt) / dur > 22.0:
            bad_cps += 1
        if len(txt) > 36:
            long_lines += 1
    s = max(0.0, 100.0 - (bad_cps / len(cues)) * 45.0 - (long_lines / len(cues)) * 35.0)
    fixes: list[str] = []
    if bad_cps > 0:
        fixes.append(f"{bad_cps} caption cue(s) exceed 22 chars/sec reading speed.")
    if long_lines > 0:
        fixes.append(f"{long_lines} caption cue(s) exceed 36 chars; tighten Max Characters.")
    return round(s, 1), fixes


def main() -> int:
    parser = argparse.ArgumentParser(description="Compute 0-100% edit quality benchmark.")
    parser.add_argument("--audio", required=True, help="Audio/video file path")
    parser.add_argument("--frames", nargs="*", default=[], help="Optional PNG/JPG frame paths")
    parser.add_argument("--transcript", default="", help="Optional transcript JSON path")
    parser.add_argument("--target-lufs", type=float, default=-14.0)
    parser.add_argument("--style", default="vibrant")
    args = parser.parse_args()

    audio_path = Path(args.audio).expanduser().resolve()
    if not audio_path.exists():
        print(json.dumps({"ok": False, "error": f"Audio file not found: {audio_path}"}))
        return 1

    loud = measure_loudness(audio_path, args.target_lufs)
    sils = detect_silences(audio_path, noise_db=-35.0, min_duration=0.6)
    dur = max(1.0, max((s["end"] for s in sils), default=60.0))

    a_score, a_fixes = score_audio(loud, args.target_lufs)
    p_score, p_fixes = score_pacing(sils, dur)

    c_score = 75.0
    c_fixes: list[str] = []
    frame_paths = [Path(f).expanduser().resolve() for f in args.frames if Path(f).exists()]
    if frame_paths:
        color_res = analyze_frames(frame_paths, style=args.style)
        c_score = float(color_res["colorScore"])
        if c_score < 85.0:
            c_fixes.append(f"Apply Auto Color ({args.style}) to lift color score from {c_score}%.")
    else:
        c_fixes.append("Provide sampled frame(s) to score color grading.")

    cap_score, cap_fixes = score_captions(Path(args.transcript) if args.transcript else None)
    hygiene_score = 92.0 if not a_fixes else 80.0

    overall = round(
        a_score * 0.28 + p_score * 0.24 + c_score * 0.22 + cap_score * 0.14 + hygiene_score * 0.12,
        1,
    )

    print(json.dumps({
        "ok": True,
        "qualityPercent": overall,
        "scores": {
            "audio": a_score,
            "pacing": p_score,
            "color": c_score,
            "captions": cap_score,
            "hygiene": hygiene_score,
        },
        "loudness": loud,
        "silenceCount": len(sils),
        "recommendations": a_fixes + p_fixes + c_fixes + cap_fixes,
    }))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
