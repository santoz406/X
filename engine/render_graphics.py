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


def make_step_pill(
    index: str,
    title: str,
    out_path: Path,
    duration: float = 3.8,
    accent_hex: str = "#E11D48",
    fps: int = 60,
    width: int = 1920,
    height: int = 1080,
) -> dict:
    """Render a sleek 60fps transparent RGBA top-right step pill (.mov qtrle/argb) with smooth slide+fade."""
    from PIL import Image, ImageDraw, ImageFont

    def hex_rgba(h: str, a: int = 255) -> tuple[int, int, int, int]:
        h = h.lstrip("#")
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

    font_candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
    ]
    font_path = next((p for p in font_candidates if Path(p).exists()), None)
    idx_font = ImageFont.truetype(font_path, 26) if font_path else ImageFont.load_default()
    lbl_font = ImageFont.truetype(font_path, 25) if font_path else ImageFont.load_default()

    idx_txt = index.strip().upper()[:4]
    lbl_txt = title.strip().upper()[:38]

    # Measure text width using dummy draw
    tmp_img = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp_img)
    ib = td.textbbox((0, 0), idx_txt, font=idx_font)
    lb = td.textbbox((0, 0), lbl_txt, font=lbl_font)
    idx_w = max(44, (ib[2] - ib[0]) + 24)
    lbl_w = (lb[2] - lb[0])

    pill_h = 62
    pill_w = min(680, idx_w + 22 + lbl_w + 28)
    pill_img = Image.new("RGBA", (pill_w, pill_h), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill_img)

    # Obsidian frosted pill + hairline border
    pd.rounded_rectangle(
        [0, 0, pill_w - 1, pill_h - 1],
        radius=16,
        fill=(11, 13, 18, 224),
        outline=(255, 255, 255, 42),
        width=2,
    )
    # Accent index badge
    pd.rounded_rectangle(
        [8, 8, 8 + idx_w, pill_h - 9],
        radius=11,
        fill=hex_rgba(accent_hex, 255),
    )
    ih = ib[3] - ib[1]
    iw = ib[2] - ib[0]
    pd.text((8 + (idx_w - iw) / 2 - ib[0], (pill_h - ih) / 2 - ib[1]), idx_txt, font=idx_font, fill=(255, 255, 255, 255))

    lh = lb[3] - lb[1]
    pd.text((8 + idx_w + 18 - lb[0], (pill_h - lh) / 2 - lb[1]), lbl_txt, font=lbl_font, fill=(248, 250, 252, 255))

    # Render PNG and animate cleanly via FFmpeg RGBA qtrle (guarantees ALPHA_MAX=255)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    png_path = out_path.with_suffix(".tmp_pill.png")
    pill_img.save(str(png_path), "PNG")

    dur = max(1.2, float(duration))
    tx_final = width - pill_w - 48
    ty_final = 42
    fade_in = 0.28
    fade_out = 0.32
    fade_out_st = max(0.35, dur - fade_out)

    # Ease-out cubic slide from right + alpha fade in/out
    x_expr = f"if(lt(t,{fade_in}),{tx_final}+72*pow(1-t/{fade_in},3),{tx_final})"
    vf = (
        f"[1:v]format=rgba,fade=t=in:st=0:d={fade_in}:alpha=1,"
        f"fade=t=out:st={fade_out_st:.3f}:d={fade_out}:alpha=1[p];"
        f"[0:v][p]overlay=x='{x_expr}':y={ty_final}:format=auto,format=argb"
    )
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", f"color=c=black@0.0:s={width}x{height}:r={fps}:d={dur:.3f},format=rgba",
        "-loop", "1", "-t", f"{dur:.3f}", "-i", str(png_path),
        "-filter_complex", vf,
        "-c:v", "qtrle", "-pix_fmt", "argb",
        str(out_path),
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
    try:
        png_path.unlink(missing_ok=True)
    except OSError:
        pass
    if res.returncode != 0 or not out_path.exists():
        raise RuntimeError(res.stderr.strip() or "FFmpeg step-pill render failed")

    # Quick alpha check at midpoint
    mid_t = dur * 0.5
    raw = subprocess.run(
        ["ffmpeg", "-v", "quiet", "-ss", f"{mid_t:.2f}", "-i", str(out_path), "-vframes", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
        stdout=subprocess.PIPE, check=False,
    ).stdout
    alpha_max = 0
    if len(raw) == width * height * 4:
        arr = np.frombuffer(raw, dtype=np.uint8).reshape(height, width, 4)
        alpha_max = int(arr[:, :, 3].max())

    return {
        "ok": True,
        "type": "step-pill",
        "path": str(out_path),
        "duration": dur,
        "alphaMax": alpha_max,
        "sizeBytes": out_path.stat().st_size,
    }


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

    p_sp = sub.add_parser("step-pill")
    p_sp.add_argument("--index", required=True)
    p_sp.add_argument("--title", required=True)
    p_sp.add_argument("--duration", type=float, default=3.8)
    p_sp.add_argument("--accent", default="#E11D48")
    p_sp.add_argument("--out", required=True)

    args = parser.parse_args()
    try:
        if args.cmd == "safe-zone":
            res = make_safe_zone(args.platform, Path(args.out).expanduser().resolve())
        elif args.cmd == "lower-third":
            res = make_lower_third(args.title, args.subtitle, Path(args.out).expanduser().resolve(), args.width, args.height)
        elif args.cmd == "bleep":
            res = make_bleep(args.duration, Path(args.out).expanduser().resolve())
        elif args.cmd == "step-pill":
            res = make_step_pill(args.index, args.title, Path(args.out).expanduser().resolve(), args.duration, args.accent)
        else:
            res = make_voiceover(args.text, Path(args.out).expanduser().resolve(), args.rate)
        print(json.dumps(res))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
