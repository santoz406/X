"""
X v2.0 — Local OpenCV + NumPy Auto Color Engine
Inspects one or more sampled frames and calculates objective Lumetri Color Basic corrections
plus a 0-100 visual quality score (zero cloud credits).
"""

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np

STYLE_TARGETS: dict[str, dict[str, float]] = {
    "natural": {"luma": 122.0, "std": 56.0, "sat": 88.0, "contrast_bias": 4.0, "vibrance_bias": 6.0},
    "vibrant": {"luma": 124.0, "std": 62.0, "sat": 112.0, "contrast_bias": 10.0, "vibrance_bias": 18.0},
    "gaming": {"luma": 126.0, "std": 66.0, "sat": 126.0, "contrast_bias": 14.0, "vibrance_bias": 24.0},
    "filmic": {"luma": 112.0, "std": 58.0, "sat": 78.0, "contrast_bias": 8.0, "vibrance_bias": 6.0},
}


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def analyze_frames(paths: list[Path], style: str = "vibrant") -> dict[str, Any]:
    target = STYLE_TARGETS.get(style.lower(), STYLE_TARGETS["vibrant"])
    luma_means: list[float] = []
    luma_stds: list[float] = []
    hi_clips: list[float] = []
    lo_clips: list[float] = []
    sat_means: list[float] = []
    r_means: list[float] = []
    g_means: list[float] = []
    b_means: list[float] = []
    skin_hues: list[float] = []

    for p in paths:
        img = cv2.imread(str(p))
        if img is None:
            continue
        # Resize for consistent fast metrics
        h, w = img.shape[:2]
        if max(h, w) > 960:
            scale = 960.0 / float(max(h, w))
            img = cv2.resize(img, (int(w * scale), int(h * scale)))

        b_ch, g_ch, r_ch = cv2.split(img.astype(np.float32))
        luma = 0.2126 * r_ch + 0.7152 * g_ch + 0.0722 * b_ch
        luma_means.append(float(np.mean(luma)))
        luma_stds.append(float(np.std(luma)))
        hi_clips.append(float(np.mean(luma >= 250.0) * 100.0))
        lo_clips.append(float(np.mean(luma <= 5.0) * 100.0))

        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        sat_means.append(float(np.mean(hsv[:, :, 1])))

        # Neutral-weighted RGB cast estimate (ignore clipped extremes)
        mid_mask = (luma > 35.0) & (luma < 220.0)
        if np.any(mid_mask):
            r_means.append(float(np.mean(r_ch[mid_mask])))
            g_means.append(float(np.mean(g_ch[mid_mask])))
            b_means.append(float(np.mean(b_ch[mid_mask])))
        else:
            r_means.append(float(np.mean(r_ch)))
            g_means.append(float(np.mean(g_ch)))
            b_means.append(float(np.mean(b_ch)))

        # Approximate skin hue sample (HSV OpenCV H in 0..179)
        skin_mask = (hsv[:, :, 0] >= 4) & (hsv[:, :, 0] <= 24) & (hsv[:, :, 1] >= 45) & (hsv[:, :, 1] <= 185) & (hsv[:, :, 2] >= 70)
        if int(np.sum(skin_mask)) > 150:
            skin_hues.append(float(np.median(hsv[:, :, 0][skin_mask]) * 2.0))

    if not luma_means:
        raise RuntimeError("No readable image frames supplied")

    mean_luma = float(np.mean(luma_means))
    mean_std = float(np.mean(luma_stds))
    hi_clip = float(np.mean(hi_clips))
    lo_clip = float(np.mean(lo_clips))
    mean_sat = float(np.mean(sat_means))
    r_m, g_m, b_m = float(np.mean(r_means)), float(np.mean(g_means)), float(np.mean(b_means))
    avg_rgb = max(1.0, (r_m + g_m + b_m) / 3.0)

    # Calculate Lumetri corrections (clamped safely to avoid destroying gameplay/UI)
    exposure = round(clamp((target["luma"] - mean_luma) / 68.0, -0.8, 0.8), 2)
    contrast = round(clamp((target["std"] - mean_std) * 0.45 + target["contrast_bias"], -12.0, 22.0), 0)
    highlights = round(clamp(-hi_clip * 2.2 + (4.0 if hi_clip < 1.5 else 0.0), -25.0, 12.0), 0)
    shadows = round(clamp(lo_clip * 1.4 + (4.0 if lo_clip < 4.0 else 0.0), -10.0, 24.0), 0)
    whites = round(clamp(8.0 - hi_clip * 2.5, -18.0, 12.0), 0)
    blacks = round(clamp(-6.0 + lo_clip * 1.0, -14.0, 8.0), 0)

    # Subtle WB correction (dampened for stylized gaming frames)
    temp_raw = ((b_m - r_m) / avg_rgb) * 32.0
    tint_raw = ((g_m - (r_m + b_m) / 2.0) / avg_rgb) * 28.0
    temperature = round(clamp(temp_raw, -12.0, 12.0), 0)
    tint = round(clamp(tint_raw, -8.0, 8.0), 0)

    sat_delta = ((target["sat"] - mean_sat) / max(30.0, target["sat"])) * 30.0
    saturation = round(clamp(100.0 + sat_delta, 92.0, 122.0), 0)
    vibrance = round(clamp(target["vibrance_bias"] + sat_delta * 0.5, -10.0, 32.0), 0)

    # Objective 0-100 color quality score
    luma_pen = min(25.0, abs(mean_luma - target["luma"]) * 0.35)
    clip_pen = min(30.0, hi_clip * 2.2 + max(0.0, lo_clip - 6.0) * 1.4)
    dr_pen = min(20.0, max(0.0, 46.0 - mean_std) * 0.8)
    sat_pen = min(15.0, abs(mean_sat - target["sat"]) * 0.2)
    cast_pen = min(10.0, abs(temp_raw) * 0.4 + abs(tint_raw) * 0.3)
    color_score = round(clamp(100.0 - luma_pen - clip_pen - dr_pen - sat_pen - cast_pen, 0.0, 100.0), 1)

    return {
        "ok": True,
        "style": style,
        "frameCount": len(luma_means),
        "metrics": {
            "meanLuma": round(mean_luma, 1),
            "dynamicRangeStd": round(mean_std, 1),
            "highlightClipPct": round(hi_clip, 2),
            "shadowClipPct": round(lo_clip, 2),
            "meanSaturation": round(mean_sat, 1),
            "avgRgb": [round(r_m, 1), round(g_m, 1), round(b_m, 1)],
            "skinHueDeg": round(float(np.mean(skin_hues)), 1) if skin_hues else None,
        },
        "colorScore": color_score,
        "lumetriValues": {
            "exposure": exposure,
            "contrast": int(contrast),
            "highlights": int(highlights),
            "shadows": int(shadows),
            "whites": int(whites),
            "blacks": int(blacks),
            "temperature": int(temperature),
            "tint": int(tint),
            "saturation": int(saturation),
            "vibrance": int(vibrance),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze frames and compute Lumetri Auto Color values.")
    parser.add_argument("images", nargs="+", help="One or more image frame paths (PNG/JPG)")
    parser.add_argument("--style", default="vibrant", choices=list(STYLE_TARGETS.keys()))
    args = parser.parse_args()

    paths = [Path(p).expanduser().resolve() for p in args.images]
    try:
        res = analyze_frames(paths, style=args.style)
        print(json.dumps(res))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
