"""
X — Local Faster-Whisper Transcription & Styled SRT Generator
Decodes audio directly via FFmpeg to float32 PCM so PyAV version quirks never break transcription.
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any


DEFAULT_VERBATIM_PROMPT = (
    "Umm, uh, uhm, ah, er, hmm, like, let me restart. "
    "Cronus Zen, Feroz Zens, Zen Studio, Fortnite, Aim Boost, Mod Menu."
)


def decode_audio_ffmpeg(audio_path: Path, sample_rate: int = 16000) -> Any:
    import numpy as np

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
        raise RuntimeError(f"FFmpeg audio decode failed: {res.stderr.decode('utf-8', errors='replace')}")
    return np.frombuffer(res.stdout, dtype=np.float32)


def fmt_srt_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    ms = int(round((seconds - int(seconds)) * 1000))
    total = int(seconds)
    if ms >= 1000:
        ms -= 1000
        total += 1
    hh = total // 3600
    mm = (total % 3600) // 60
    ss = total % 60
    return f"{hh:02d}:{mm:02d}:{ss:02d},{ms:03d}"


def clean_text(text: str, uppercase: bool = False, strip_punct: bool = False) -> str:
    t = text.strip()
    if strip_punct:
        t = re.sub(r"[.,!?;:\"'()\[\]]+", "", t)
        t = re.sub(r"\s+", " ", t).strip()
    if uppercase:
        t = t.upper()
    return t


def build_cues_from_words(
    words: list[dict[str, Any]],
    max_words: int = 4,
    max_chars: int = 28,
    max_gap: float = 0.6,
    uppercase: bool = False,
    strip_punct: bool = False,
) -> list[dict[str, Any]]:
    cues: list[dict[str, Any]] = []
    bucket: list[dict[str, Any]] = []

    def flush() -> None:
        if not bucket:
            return
        raw = " ".join(w["word"].strip() for w in bucket if w["word"].strip())
        txt = clean_text(raw, uppercase=uppercase, strip_punct=strip_punct)
        if txt:
            cues.append(
                {
                    "start": round(bucket[0]["start"], 3),
                    "end": round(max(bucket[-1]["end"], bucket[0]["start"] + 0.12), 3),
                    "text": txt,
                }
            )
        bucket.clear()

    for w in words:
        if bucket:
            gap = w["start"] - bucket[-1]["end"]
            projected = len(" ".join(x["word"].strip() for x in bucket) + " " + w["word"].strip())
            if gap > max_gap or len(bucket) >= max_words or projected > max_chars:
                flush()
        bucket.append(w)
    flush()
    return cues


def write_srt(cues: list[dict[str, Any]], out_srt: Path) -> None:
    lines: list[str] = []
    for idx, c in enumerate(cues, start=1):
        lines.append(str(idx))
        lines.append(f"{fmt_srt_time(c['start'])} --> {fmt_srt_time(c['end'])}")
        lines.append(c["text"])
        lines.append("")
    out_srt.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe audio locally using faster-whisper + FFmpeg.")
    parser.add_argument("audio", help="Input audio/video file path")
    parser.add_argument("--model", default="base", help="Whisper model size: tiny, base, small, medium, large-v3")
    parser.add_argument("--language", default="", help="Language code (en, pt, es) or empty for auto-detect")
    parser.add_argument("--offset", type=float, default=0.0, help="Timeline offset in seconds")
    parser.add_argument("--max-words", type=int, default=4, help="Max words per subtitle cue")
    parser.add_argument("--max-chars", type=int, default=28, help="Max characters per subtitle cue")
    parser.add_argument("--uppercase", action="store_true", help="Uppercase caption text")
    parser.add_argument("--strip-punct", action="store_true", help="Strip punctuation from caption text")
    parser.add_argument(
        "--verbatim",
        action="store_true",
        help="Preserve um/uh fillers, stutters, false starts, and soft breath boundaries verbatim",
    )
    parser.add_argument("--initial-prompt", default="", help="Custom Whisper initial_prompt vocabulary/disfluency bias")
    parser.add_argument("--beam-size", type=int, default=0, help="Whisper beam size (0=auto: 5 in verbatim, 1 otherwise)")
    parser.add_argument(
        "--chunk-sec",
        type=float,
        default=0.0,
        help="Optional sliding chunk window (e.g. 12) for ultra-sensitive disfluency/um/uh detection",
    )
    parser.add_argument("--out-json", default="", help="Output JSON transcript path")
    parser.add_argument("--out-srt", default="", help="Output SRT subtitle path")
    args = parser.parse_args()

    audio_path = Path(args.audio).expanduser().resolve()
    if not audio_path.exists():
        print(json.dumps({"ok": False, "error": f"Audio file not found: {audio_path}"}))
        return 1

    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        print(json.dumps({"ok": False, "error": f"faster-whisper not installed: {exc}"}))
        return 1

    try:
        audio_np = decode_audio_ffmpeg(audio_path, 16000)
        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        beam_size = args.beam_size if args.beam_size > 0 else (5 if args.verbatim else 1)
        kwargs: dict[str, Any] = {
            "beam_size": beam_size,
            "vad_filter": not args.verbatim,
            "word_timestamps": True,
        }
        if args.verbatim:
            kwargs["condition_on_previous_text"] = False
            kwargs["initial_prompt"] = args.initial_prompt.strip() or DEFAULT_VERBATIM_PROMPT
        elif args.initial_prompt.strip():
            kwargs["initial_prompt"] = args.initial_prompt.strip()
        if args.language and args.language.lower() != "auto":
            kwargs["language"] = args.language.lower()

        segments: list[dict[str, Any]] = []
        all_words: list[dict[str, Any]] = []
        info_lang = args.language.lower() if (args.language and args.language.lower() != "auto") else "en"
        info_dur = round(len(audio_np) / 16000.0, 3)

        if args.chunk_sec and args.chunk_sec >= 4.0:
            sr = 16000
            chunk_n = int(round(args.chunk_sec * sr))
            total_n = len(audio_np)
            pos = 0
            while pos < total_n:
                end_pos = min(total_n, pos + chunk_n)
                slice_np = audio_np[pos:end_pos]
                if len(slice_np) < 3200:
                    break
                t_off = pos / sr
                segs_iter, info = model.transcribe(slice_np, **kwargs)
                info_lang = info.language
                for seg in segs_iter:
                    seg_words: list[dict[str, Any]] = []
                    for w in seg.words or []:
                        item = {
                            "start": round(args.offset + t_off + float(w.start), 3),
                            "end": round(args.offset + t_off + float(w.end), 3),
                            "word": w.word,
                            "probability": round(float(getattr(w, "probability", 1.0)), 3),
                        }
                        seg_words.append(item)
                        all_words.append(item)
                    if seg.text.strip():
                        segments.append(
                            {
                                "start": round(args.offset + t_off + float(seg.start), 3),
                                "end": round(args.offset + t_off + float(seg.end), 3),
                                "text": seg.text.strip(),
                                "words": seg_words,
                            }
                        )
                pos += chunk_n
        else:
            segments_iter, info = model.transcribe(audio_np, **kwargs)
            info_lang = info.language
            info_dur = round(float(info.duration), 3)
            for seg in segments_iter:
                seg_words = []
                for w in seg.words or []:
                    item = {
                        "start": round(args.offset + float(w.start), 3),
                        "end": round(args.offset + float(w.end), 3),
                        "word": w.word,
                        "probability": round(float(getattr(w, "probability", 1.0)), 3),
                    }
                    seg_words.append(item)
                    all_words.append(item)
                segments.append(
                    {
                        "start": round(args.offset + float(seg.start), 3),
                        "end": round(args.offset + float(seg.end), 3),
                        "text": seg.text.strip(),
                        "words": seg_words,
                    }
                )

        if all_words:
            cues = build_cues_from_words(
                all_words,
                max_words=args.max_words,
                max_chars=args.max_chars,
                uppercase=args.uppercase,
                strip_punct=args.strip_punct,
            )
        else:
            cues = [
                {
                    "start": s["start"],
                    "end": s["end"],
                    "text": clean_text(s["text"], args.uppercase, args.strip_punct),
                }
                for s in segments
                if s["text"]
            ]

        srt_path_str = ""
        if args.out_srt:
            out_srt = Path(args.out_srt).expanduser().resolve()
            out_srt.parent.mkdir(parents=True, exist_ok=True)
            # SRT cues are relative to 0 if offset is applied at importCaptionTrack
            write_srt(cues, out_srt)
            srt_path_str = str(out_srt)

        payload = {
            "ok": True,
            "language": info_lang,
            "duration": info_dur,
            "model": args.model,
            "verbatim": bool(args.verbatim),
            "chunkSec": args.chunk_sec,
            "offset": args.offset,
            "segmentCount": len(segments),
            "cueCount": len(cues),
            "segments": segments,
            "cues": cues,
            "srtPath": srt_path_str,
        }

        if args.out_json:
            out_json = Path(args.out_json).expanduser().resolve()
            out_json.parent.mkdir(parents=True, exist_ok=True)
            out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

        print(json.dumps(payload, ensure_ascii=False))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
