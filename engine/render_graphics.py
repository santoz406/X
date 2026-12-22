"""
X v2.0 — Local Graphics, Safe Zones, Bleep & Offline VoiceOver Generator
Uses OpenCV (BGRA alpha PNG) + FFmpeg (sine bleep) + Windows SpeechSynthesizer / edge-tts (offline WAV).
"""

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np


def make_safe_zone(platform: str, out_path: Path) -> dict:
    plat = platform.lower()
    if plat in ("tiktok", "reels", "shorts"):
        w, h = 1080, 1920
    else:
        w, h = 1920, 1080

    img = np.zeros((h, w, 4), dtype=np.uint8)
    red = (70, 70, 240, 180)
    cyan = (240, 200, 70, 210)
    dim = (0, 0, 0, 95)

    if plat in ("tiktok", "reels", "shorts"):
        top = 220 if plat == "tiktok" else 200
        bot = 420 if plat == "tiktok" else 360
        right = 150
        left = 60
        # Shaded unsafe zones
        img[0:top, :] = dim
        img[h - bot : h, :] = dim
        img[top : h - bot, w - right : w] = dim
        img[top : h - bot, 0:left] = dim
        # Safe frame box
        cv2.rectangle(img, (left, top), (w - right, h - bot), cyan, 3)
        cv2.putText(img, f"{plat.upper()} SAFE ZONE", (left + 20, top + 48), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255, 230), 2, cv2.LINE_AA)
        cv2.putText(img, "UI / CAPTION ZONE", (left + 20, h - bot + 60), cv2.FONT_HERSHEY_SIMPLEX, 1.0, red, 2, cv2.LINE_AA)
    else:
        # 16:9 Action Safe (90%) & Title Safe (80%)
        ax, ay = int(w * 0.05), int(h * 0.05)
        tx, ty = int(w * 0.10), int(h * 0.10)
        cv2.rectangle(img, (ax, ay), (w - ax, h - ay), red, 2)
        cv2.rectangle(img, (tx, ty), (w - tx, h - ty), cyan, 2)
        cv2.line(img, (w // 2, ty), (w // 2, ty + 24), cyan, 2)
        cv2.line(img, (w // 2, h - ty), (w // 2, h - ty - 24), cyan, 2)
        cv2.putText(img, "TITLE SAFE (80%)", (tx + 16, ty + 34), cv2.FONT_HERSHEY_SIMPLEX, 0.85, cyan, 2, cv2.LINE_AA)
        cv2.putText(img, "ACTION SAFE (90%)", (ax + 16, ay + 30), cv2.FONT_HERSHEY_SIMPLEX, 0.75, red, 2, cv2.LINE_AA)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), img)
    return {"ok": True, "type": "safe-zone", "platform": plat, "width": w, "height": h, "path": str(out_path)}


def make_lower_third(title: str, subtitle: str, out_path: Path, width: int = 1920, height: int = 1080) -> dict:
    img = np.zeros((height, width, 4), dtype=np.uint8)
    x0, y0 = 96, height - 210
    card_w = min(820, max(440, int(max(len(title), len(subtitle)) * 24 + 90)))
    card_h = 118

    # Clean matte obsidian card with subtle hairline border & accent bar
    cv2.rectangle(img, (x0, y0), (x0 + card_w, y0 + card_h), (24, 24, 27, 232), -1)
    cv2.rectangle(img, (x0, y0), (x0 + card_w, y0 + card_h), (63, 63, 70, 255), 2)
    cv2.rectangle(img, (x0, y0), (x0 + 6, y0 + card_h), (246, 130, 59, 255), -1)  # BGR #3b82f6

    cv2.putText(img, title[:38], (x0 + 28, y0 + 52), cv2.FONT_HERSHEY_SIMPLEX, 1.25, (245, 244, 244, 255), 3, cv2.LINE_AA)
    if subtitle:
        cv2.putText(img, subtitle[:56], (x0 + 28, y0 + 92), cv2.FONT_HERSHEY_SIMPLEX, 0.78, (170, 161, 161, 255), 2, cv2.LINE_AA)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), img)
    return {"ok": True, "type": "lower-third", "width": width, "height": height, "path": str(out_path)}


def make_bleep(duration: float, out_path: Path) -> dict:
    dur = max(0.15, min(10.0, float(duration)))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", f"sine=frequency=1000:duration={dur}",
        "-af", "volume=-14dB,afade=t=in:st=0:d=0.01,afade=t=out:st=" + f"{max(0.01, dur - 0.01):.3f}" + ":d=0.01",
        str(out_path),
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or "FFmpeg bleep generation failed")
    return {"ok": True, "type": "bleep", "duration": dur, "path": str(out_path)}


def make_voiceover(text: str, out_path: Path, rate: int = 0) -> dict:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    safe_text = text.replace("'", "''")
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.Rate = {int(max(-5, min(5, rate)))}; "
        f"$s.SetOutputToWaveFile('{str(out_path)}'); "
        f"$s.Speak('{safe_text}'); "
        "$s.Dispose();"
    )
    res = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    if res.returncode != 0 or not out_path.exists():
        raise RuntimeError(res.stderr.strip() or "Windows TTS voiceover failed")
    return {"ok": True, "type": "voiceover", "path": str(out_path), "sizeBytes": out_path.stat().st_size}


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate local Safe Zones, Lower Thirds, Bleeps, and VoiceOvers.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_sz = sub.add_parser("safe-zone")
    p_sz.add_argument("--platform", default="tiktok", choices=["tiktok", "reels", "shorts", "youtube_16_9"])
    p_sz.add_argument("--out", required=True)

    p_lt = sub.add_parser("lower-third")
    p_lt.add_argument("--title", required=True)
    p_lt.add_argument("--subtitle", default="")
    p_lt.add_argument("--out", required=True)
    p_lt.add_argument("--width", type=int, default=1920)
    p_lt.add_argument("--height", type=int, default=1080)

    p_bl = sub.add_parser("bleep")
    p_bl.add_argument("--duration", type=float, default=0.5)
    p_bl.add_argument("--out", required=True)

    p_vo = sub.add_parser("voiceover")
    p_vo.add_argument("--text", required=True)
    p_vo.add_argument("--rate", type=int, default=0)
    p_vo.add_argument("--out", required=True)

    args = parser.parse_args()
    try:
        if args.cmd == "safe-zone":
            res = make_safe_zone(args.platform, Path(args.out).expanduser().resolve())
        elif args.cmd == "lower-third":
            res = make_lower_third(args.title, args.subtitle, Path(args.out).expanduser().resolve(), args.width, args.height)
        elif args.cmd == "bleep":
            res = make_bleep(args.duration, Path(args.out).expanduser().resolve())
        else:
            res = make_voiceover(args.text, Path(args.out).expanduser().resolve(), args.rate)
        print(json.dumps(res))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
