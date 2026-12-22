"""
X — Scene Change & Contact-Sheet Visual Inspector
Extracts timestamped contact-sheet JPG grids or exact scene cut boundaries using FFmpeg / PySceneDetect.
"""

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any


def detect_cuts_ffmpeg(video_path: Path, threshold: float = 0.32) -> list[float]:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-i",
        str(video_path),
        "-filter:v",
        f"select='gt(scene,{threshold})',showinfo",
        "-f",
        "null",
        "-",
    ]
    res = subprocess.run(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", check=False
    )
    cuts: list[float] = []
    for line in res.stderr.splitlines():
        m = re.search(r"pts_time:([0-9.]+)", line)
        if m:
            cuts.append(round(float(m.group(1)), 3))
    return cuts


def build_contact_sheets(
    video_path: Path, out_dir: Path, interval: float = 5.0, cols: int = 4, rows: int = 4, width: int = 480
) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    pattern = out_dir / f"{video_path.stem}_grid_%03d.jpg"
    vf = (
        f"fps=1/{interval},"
        f"scale={width}:-1,"
        "drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=4,"
        f"tile={cols}x{rows}"
    )
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(video_path),
        "-vf",
        vf,
        "-q:v",
        "4",
        str(pattern),
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or "FFmpeg contact sheet failed")
    return [str(p) for p in sorted(out_dir.glob(f"{video_path.stem}_grid_*.jpg"))]


def main() -> int:
    parser = argparse.ArgumentParser(description="Detect scene cuts and generate timestamped contact sheets.")
    parser.add_argument("video", help="Input video file path")
    parser.add_argument("--threshold", type=float, default=0.32, help="FFmpeg scene change threshold (0.0-1.0)")
    parser.add_argument("--sheets-dir", default="", help="Optional directory to output JPG contact sheets")
    parser.add_argument("--interval", type=float, default=5.0, help="Seconds per tile in contact sheet")
    args = parser.parse_args()

    video_path = Path(args.video).expanduser().resolve()
    if not video_path.exists():
        print(json.dumps({"ok": False, "error": f"Video not found: {video_path}"}))
        return 1

    try:
        cuts = detect_cuts_ffmpeg(video_path, threshold=args.threshold)
        sheets: list[str] = []
        if args.sheets_dir:
            sheets = build_contact_sheets(video_path, Path(args.sheets_dir).expanduser().resolve(), interval=args.interval)
        payload: dict[str, Any] = {
            "ok": True,
            "file": str(video_path),
            "sceneCutCount": len(cuts),
            "sceneCuts": cuts,
            "contactSheets": sheets,
        }
        print(json.dumps(payload))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
