"""
X v2.2 — Transcript & Acoustic Intelligence Engine
Detects elongated fillers, 1/2/3-gram repeats & false starts, abandoned prefixes,
recording chatter, acoustic breaths, residual dead air, profanity, chapters, and virals.
Applies 5ms RMS valley-snapping when source audio is provided.
Runs 100% locally (zero cloud credits).
"""

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any

HOP_SEC = 0.005
SAMPLE_RATE = 16000

FILLERS = {
    "uh", "uhh", "uhhh", "uhm", "uhmm", "um", "umm", "ummm", "ummmm",
    "erm", "er", "err", "ah", "ahh", "ahhh", "hmm", "hmmm", "mhm",
    "tipo", "hã", "hum", "eh", "ehh",
}

FILLER_RE = re.compile(r"^(u+h+m*|u+m+|a+h+|e+r+m*|h+m+|m+h+m+|h+u+h+|e+h+)$")

INTENTIONAL_DOUBLES = {"very", "no", "way", "really", "so", "yes", "yeah", "ha", "oh", "wait", "go", "bye", "more", "little", "big"}

FALSE_START_PRONOUNS = {
    "i", "i'll", "i'm", "i've", "we", "we'll", "we're", "you", "you'll", "you're",
    "it", "it's", "that", "that's", "this", "they", "the", "a", "an", "to", "for",
    "of", "in", "on", "and", "so", "but", "if", "when", "just",
}

CHATTER_PHRASES = [
    "let me restart",
    "let me redo",
    "cut this part",
    "i'll cut this",
    "hold on let me",
    "record the intro",
    "let me lock in",
    "vou cortar isto",
    "deixa repetir",
    "outra vez",
]

DEFAULT_PROFANITY = {
    "fuck", "fucking", "fucked", "shit", "bitch", "asshole", "bastard", "dick", "cunt",
    "motherfucker", "bullshit", "damn", "merda", "caralho", "porra", "foda", "foder",
    "puta", "cabrao", "cabrão", "filho da puta", "cona",
}

HOOK_WORDS = {
    "how", "why", "secret", "best", "free", "fastest", "mistake", "never", "stop",
    "insane", "op", "broken", "proof", "step", "como", "melhor", "gratis", "segredo",
    "erro", "nunca", "para", "facil", "rapido",
}


def norm_word(w: str) -> str:
    return re.sub(r"[^a-zA-Z0-9áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ']+", "", w.lower()).strip()


def is_filler(nw: str) -> bool:
    if not nw:
        return False
    return nw in FILLERS or bool(FILLER_RE.match(nw))


def decode_audio_ffmpeg(audio_path: Path, sample_rate: int = SAMPLE_RATE) -> Any:
    import numpy as np

    cmd = [
        "ffmpeg", "-v", "quiet", "-i", str(audio_path),
        "-ar", str(sample_rate), "-ac", "1", "-f", "f32le", "-",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if res.returncode != 0 or not res.stdout:
        raise RuntimeError(f"FFmpeg decode failed: {res.stderr.decode('utf-8', errors='replace')}")
    return np.frombuffer(res.stdout, dtype=np.float32)


def compute_rms_db(audio_np: Any, sample_rate: int = SAMPLE_RATE, hop_sec: float = HOP_SEC) -> Any:
    import numpy as np

    hop = max(1, int(round(sample_rate * hop_sec)))
    n_frames = len(audio_np) // hop
    if n_frames <= 0:
        return np.array([], dtype=np.float32)
    frames = audio_np[: n_frames * hop].reshape(n_frames, hop)
    rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
    return (20.0 * np.log10(rms + 1e-12)).astype(np.float32)


def load_words(transcript: dict[str, Any]) -> list[dict[str, Any]]:
    words: list[dict[str, Any]] = []
    for seg in transcript.get("segments", []):
        if seg.get("words"):
            for w in seg["words"]:
                words.append({
                    "start": float(w["start"]),
                    "end": float(w["end"]),
                    "word": str(w["word"]).strip(),
                    "probability": float(w.get("probability", 1.0)),
                })
        else:
            txt = str(seg.get("text", "")).strip().split()
            if not txt:
                continue
            s, e = float(seg["start"]), float(seg["end"])
            step = (e - s) / len(txt)
            for idx, tok in enumerate(txt):
                words.append({"start": s + idx * step, "end": s + (idx + 1) * step, "word": tok, "probability": 1.0})
    words.sort(key=lambda x: (x["start"], x["end"]))
    return words


def detect_acoustic_breaths_and_dead_air(
    words: list[dict[str, Any]],
    audio_np: Any,
    rms_db: Any,
    offset: float = 0.0,
    detect_breaths: bool = True,
    min_silence: float = 0.55,
) -> list[dict[str, Any]]:
    import numpy as np

    if len(words) < 2 or len(audio_np) == 0 or len(rms_db) == 0:
        return []

    audio_dur = len(audio_np) / SAMPLE_RATE
    findings: list[dict[str, Any]] = []

    for i in range(len(words) - 1):
        w_prev = words[i]
        w_next = words[i + 1]
        gap_abs_s = w_prev["end"]
        gap_abs_e = w_next["start"]
        gap_dur = gap_abs_e - gap_abs_s
        if gap_dur < 0.18:
            continue

        # Safe edge margins so spoken consonants are never clipped
        trim_s = gap_abs_s + 0.045
        trim_e = gap_abs_e - 0.045
        if trim_e - trim_s < 0.12:
            continue

        rel_s = max(0.0, trim_s - offset)
        rel_e = min(audio_dur, trim_e - offset)
        if rel_e - rel_s < 0.12:
            continue

        b0 = max(0, min(len(rms_db) - 1, int(round(rel_s / HOP_SEC))))
        b1 = max(b0 + 1, min(len(rms_db), int(round(rel_e / HOP_SEC))))
        gap_rms = rms_db[b0:b1]
        if len(gap_rms) == 0:
            continue

        # Dead air detection inside long gaps
        if gap_dur >= min_silence and float(np.median(gap_rms)) < -38.0:
            da_s = max(gap_abs_s + 0.09, trim_s)
            da_e = min(gap_abs_e - 0.09, trim_e)
            if da_e - da_s >= 0.25:
                findings.append({
                    "kind": "dead_air",
                    "start": round(da_s, 3),
                    "end": round(da_e, 3),
                    "text": f"[dead air {gap_dur:.2f}s]",
                    "confidence": 0.92,
                })
                continue

        if not detect_breaths:
            continue

        # Find contiguous audible burst frames between -46 dBFS and -15 dBFS
        active = (gap_rms >= -46.0) & (gap_rms <= -15.0)
        best_len = 0
        best_run = (0, 0)
        run_s = None
        for idx, is_act in enumerate(active):
            if is_act and run_s is None:
                run_s = idx
            elif not is_act and run_s is not None:
                if idx - run_s > best_len:
                    best_len = idx - run_s
                    best_run = (run_s, idx)
                run_s = None
        if run_s is not None and (len(active) - run_s) > best_len:
            best_len = len(active) - run_s
            best_run = (run_s, len(active))

        burst_dur = best_len * HOP_SEC
        if burst_dur < 0.14:
            continue

        rs_abs = offset + (b0 + best_run[0]) * HOP_SEC
        re_abs = offset + (b0 + best_run[1]) * HOP_SEC
        # Clamp strictly inside safe margins
        rs_abs = max(trim_s, rs_abs - 0.015)
        re_abs = min(trim_e, re_abs + 0.015)
        if re_abs - rs_abs < 0.14:
            continue

        # Analyze acoustic signature on raw PCM burst
        s0 = max(0, int(round((rs_abs - offset) * SAMPLE_RATE)))
        s1 = min(len(audio_np), int(round((re_abs - offset) * SAMPLE_RATE)))
        seg = audio_np[s0:s1]
        if len(seg) < 512:
            continue

        rms_val = float(20.0 * np.log10(np.sqrt(np.mean(seg * seg) + 1e-12) + 1e-12))
        if rms_val < -46.0 or rms_val > -15.0:
            continue

        zcr = float(np.mean(np.abs(np.diff(np.signbit(seg).astype(np.float32)))))
        spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
        freqs = np.fft.rfftfreq(len(seg), d=1.0 / SAMPLE_RATE)
        total_e = float(np.sum(spec) + 1e-12)
        hf_e = float(np.sum(spec[(freqs >= 1800.0) & (freqs <= 7500.0)]))
        hf_ratio = hf_e / total_e

        # Breaths show broadband high-frequency noise / high ZCR vs voiced speech
        if zcr >= 0.10 or hf_ratio >= 0.30:
            findings.append({
                "kind": "breath",
                "start": round(rs_abs, 3),
                "end": round(re_abs, 3),
                "text": f"[breath {re_abs - rs_abs:.2f}s {rms_val:.0f}dB zcr={zcr:.2f} hf={hf_ratio:.2f}]",
                "confidence": round(min(0.95, 0.72 + (0.12 if zcr >= 0.14 else 0.0) + (0.10 if hf_ratio >= 0.42 else 0.0)), 2),
            })

    return findings


def detect_retakes_and_fillers(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    removals: list[dict[str, Any]] = []
    norms = [norm_word(w["word"]) for w in words]
    n = len(words)

    # 1. Elongated & isolated filler words + "and yeah" transitional filler
    for i, nw in enumerate(norms):
        if is_filler(nw):
            removals.append({
                "kind": "filler",
                "start": round(words[i]["start"], 3),
                "end": round(words[i]["end"], 3),
                "text": words[i]["word"],
                "confidence": 0.93,
            })
        elif (
            i + 1 < n
            and nw == "and"
            and norms[i + 1] == "yeah"
            and i + 2 < n
            and (words[i + 2]["start"] - words[i + 1]["end"]) <= 1.2
            and (norms[i + 2] == "and" or norms[i + 2] in {"so", "without", "hope", "if", "now", "we", "you"})
        ):
            removals.append({
                "kind": "filler",
                "start": round(words[i]["start"], 3),
                "end": round(words[i + 2]["start"] - 0.03, 3),
                "text": f"{words[i]['word']} {words[i + 1]['word']}",
                "confidence": 0.85,
            })

    # 2. Recording chatter phrases
    for phrase in CHATTER_PHRASES:
        ptoks = [norm_word(t) for t in phrase.split()]
        plen = len(ptoks)
        for i in range(0, n - plen + 1):
            if norms[i : i + plen] == ptoks:
                removals.append({
                    "kind": "recording_chatter",
                    "start": round(words[i]["start"], 3),
                    "end": round(words[i + plen - 1]["end"], 3),
                    "text": phrase,
                    "confidence": 0.90,
                })

    # 3. 1-gram immediate stutters ("to to", "for for", "the the", "our our", "just just")
    for i in range(n - 1):
        nw = norms[i]
        if not nw or nw in INTENTIONAL_DOUBLES:
            continue
        if nw == norms[i + 1] and (words[i + 1]["start"] - words[i]["start"]) <= 1.6:
            end_t = words[i + 1]["start"] - 0.03
            if end_t - words[i]["start"] >= 0.08:
                removals.append({
                    "kind": "stutter_1gram",
                    "start": round(words[i]["start"], 3),
                    "end": round(end_t, 3),
                    "text": f"{words[i]['word']} -> {words[i + 1]['word']}",
                    "confidence": 0.88,
                })

    # 4a. 3-gram repeated sentence starts within 14s / 32 words (last-take-wins)
    for i in range(n - 6):
        tri = norms[i : i + 3]
        if any(not t for t in tri):
            continue
        for j in range(i + 3, min(n - 2, i + 32)):
            if words[j]["start"] - words[i]["start"] > 14.0:
                break
            if norms[j : j + 3] == tri:
                end_t = words[j]["start"] - 0.035
                if end_t - words[i]["start"] >= 0.15:
                    removals.append({
                        "kind": "repeated_take",
                        "start": round(words[i]["start"], 3),
                        "end": round(end_t, 3),
                        "text": " ".join(w["word"] for w in words[i:j]),
                        "confidence": 0.87,
                    })
                break

    # 4b. 2-gram false starts / repeats within 8s / 14 words (last-take-wins)
    for i in range(n - 4):
        bi = norms[i : i + 2]
        if any(not t for t in bi):
            continue
        # Skip overly generic short prepositions unless close
        is_generic = bi[0] in {"in", "on", "to", "of", "at", "by", "for"} and bi[1] in {"the", "a", "an", "this", "that"}
        for j in range(i + 2, min(n - 1, i + 14)):
            dt = words[j]["start"] - words[i]["start"]
            if dt > (4.0 if is_generic else 8.0):
                break
            if norms[j : j + 2] == bi:
                end_t = words[j]["start"] - 0.035
                if end_t - words[i]["start"] >= 0.12:
                    removals.append({
                        "kind": "false_start_2gram",
                        "start": round(words[i]["start"], 3),
                        "end": round(end_t, 3),
                        "text": " ".join(w["word"] for w in words[i:j]),
                        "confidence": 0.84,
                    })
                break

    # 4c. Short abandoned false-start pronouns/prefixes before pause >= 0.35s + restart
    for i in range(n - 2):
        gap = words[i + 1]["start"] - words[i]["end"]
        if gap < 0.35:
            continue
        # Look back 1 word for a 1-word or 2-word fragment restarting with same first word
        for span_len in (1, 2):
            s_idx = i - span_len + 1
            if s_idx < 0:
                continue
            prev_gap = (words[s_idx]["start"] - words[s_idx - 1]["end"]) if s_idx > 0 else 1.0
            first_tok = norms[s_idx]
            next_tok = norms[i + 1]
            if prev_gap >= 0.25 and first_tok in FALSE_START_PRONOUNS:
                # Same first word restart ("I'll make [pause] I'll check") OR isolated pronoun ("We [pause] You get")
                if first_tok == next_tok or (span_len == 1 and next_tok in {"i", "we", "you", "they", "it", "this", "that"} and not words[i]["word"].endswith((".", "!", "?"))):
                    end_t = words[i + 1]["start"] - 0.035
                    if 0.15 <= end_t - words[s_idx]["start"] <= 1.8:
                        removals.append({
                            "kind": "abandoned_false_start",
                            "start": round(words[s_idx]["start"], 3),
                            "end": round(end_t, 3),
                            "text": " ".join(w["word"] for w in words[s_idx : i + 1]),
                            "confidence": 0.78,
                        })
                    break

    return removals


def snap_cut_to_valley(
    start: float,
    end: float,
    rms_db: Any,
    offset: float,
    words: list[dict[str, Any]],
    search_sec: float = 0.05,
) -> tuple[float, float]:
    import numpy as np

    if len(rms_db) == 0:
        return start, end

    def snap_edge(t: float, is_start: bool) -> float:
        rel_t = t - offset
        lo = max(0.0, rel_t - search_sec)
        hi = min(len(rms_db) * HOP_SEC, rel_t + search_sec)
        # Do not cross into an adjacent kept word's core (leave 30ms buffer)
        for w in words:
            if is_start and w["end"] <= t + 0.015:
                lo = max(lo, (w["end"] - offset) - 0.01)
            if not is_start and w["start"] >= t - 0.015:
                hi = min(hi, (w["start"] - offset) + 0.01)
        if hi <= lo:
            return t
        b0 = max(0, min(len(rms_db) - 1, int(round(lo / HOP_SEC))))
        b1 = max(b0 + 1, min(len(rms_db), int(round(hi / HOP_SEC)) + 1))
        best_bin = b0 + int(np.argmin(rms_db[b0:b1]))
        return round(offset + best_bin * HOP_SEC, 3)

    s_snapped = snap_edge(start, True)
    e_snapped = snap_edge(end, False)
    if e_snapped <= s_snapped + 0.06:
        return start, end
    return s_snapped, e_snapped


def merge_removals(
    removals: list[dict[str, Any]],
    rms_db: Any | None = None,
    offset: float = 0.0,
    words: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    filtered = [r for r in removals if (r["end"] - r["start"]) >= 0.08]
    filtered.sort(key=lambda r: (r["start"], -(r["end"] - r["start"])))

    # Keep deduplicated categorized items
    deduped: list[dict[str, Any]] = []
    for r in filtered:
        if not deduped or r["start"] > deduped[-1]["end"] + 0.04:
            deduped.append(dict(r))
        else:
            # Prefer wider retake span if overlapping higher-confidence single filler inside it
            prev = deduped[-1]
            prev_dur = prev["end"] - prev["start"]
            cur_dur = r["end"] - r["start"]
            if cur_dur > prev_dur and r["confidence"] >= 0.78:
                prev["start"] = min(prev["start"], r["start"])
                prev["end"] = max(prev["end"], r["end"])
                if prev["kind"] in {"filler", "breath", "dead_air"}:
                    prev["kind"] = r["kind"]
                    prev["text"] = r["text"]
                prev["confidence"] = max(prev["confidence"], r["confidence"])
            else:
                prev["end"] = max(prev["end"], r["end"])
                prev["confidence"] = max(prev["confidence"], r["confidence"])

    # Snap and merge into contiguous cutRanges ready for x_auto_cut
    cut_ranges: list[dict[str, Any]] = []
    for r in deduped:
        s, e = r["start"], r["end"]
        if rms_db is not None and len(rms_db) > 0 and words is not None:
            s, e = snap_cut_to_valley(s, e, rms_db, offset, words)
            r["start"], r["end"] = s, e
        if e - s < 0.08:
            continue
        if not cut_ranges or s > cut_ranges[-1]["end"] + 0.08:
            cut_ranges.append({"start": round(s, 3), "end": round(e, 3), "kind": r["kind"]})
        else:
            cut_ranges[-1]["end"] = round(max(cut_ranges[-1]["end"], e), 3)

    return deduped, cut_ranges


def detect_profanity(words: list[dict[str, Any]], extra_words: list[str] | None = None) -> list[dict[str, Any]]:
    bad = set(DEFAULT_PROFANITY)
    if extra_words:
        for ew in extra_words:
            if ew.strip():
                bad.add(norm_word(ew))
    hits: list[dict[str, Any]] = []
    for w in words:
        nw = norm_word(w["word"])
        if nw in bad:
            hits.append({
                "start": round(max(0.0, w["start"] - 0.03), 3),
                "end": round(w["end"] + 0.05, 3),
                "word": w["word"],
            })
    return hits


def apply_glossary(text: str, glossary: dict[str, str]) -> str:
    out = text
    for wrong, right in glossary.items():
        if not wrong:
            continue
        out = re.sub(re.escape(wrong), right, out, flags=re.IGNORECASE)
    return out


def detect_chapters(segments: list[dict[str, Any]], min_gap_sec: float = 1.8) -> list[dict[str, Any]]:
    if not segments:
        return []
    chapters: list[dict[str, Any]] = [{"time": round(float(segments[0]["start"]), 2), "title": "Intro"}]
    last_t = float(segments[0]["start"])
    cues = ("first", "next", "now", "step", "so ", "finally", "outro", "agora", "proximo", "primeiro", "por fim")
    for i in range(1, len(segments)):
        seg = segments[i]
        t = float(seg["start"])
        prev_end = float(segments[i - 1]["end"])
        gap = t - prev_end
        low = str(seg.get("text", "")).lower().strip()
        if (t - last_t >= 35.0) and (gap >= min_gap_sec or any(low.startswith(c) for c in cues)):
            toks = re.sub(r"[^a-zA-Z0-9áàâãéêíóôõúç\s]", "", str(seg.get("text", ""))).split()
            title = " ".join(toks[:5]).strip().title() or f"Section {len(chapters) + 1}"
            chapters.append({"time": round(t, 2), "title": title})
            last_t = t
    return chapters


def detect_virals(segments: list[dict[str, Any]], min_len: float = 20.0, max_len: float = 55.0) -> list[dict[str, Any]]:
    if not segments:
        return []
    candidates: list[dict[str, Any]] = []
    n = len(segments)
    for i in range(n):
        start = float(segments[i]["start"])
        text_acc: list[str] = []
        end = start
        for j in range(i, n):
            text_acc.append(str(segments[j].get("text", "")))
            end = float(segments[j]["end"])
            dur = end - start
            if dur >= min_len:
                if dur <= max_len:
                    joined = " ".join(text_acc)
                    toks = [norm_word(x) for x in joined.split() if norm_word(x)]
                    wps = len(toks) / max(1.0, dur)
                    hook_hits = sum(1 for t in toks[:18] if t in HOOK_WORDS)
                    score = round(min(100.0, wps * 22.0 + hook_hits * 12.0 + (8.0 if "?" in joined[:100] else 0.0)), 1)
                    candidates.append({
                        "start": round(start, 2),
                        "end": round(end, 2),
                        "duration": round(dur, 2),
                        "score": score,
                        "hook": str(segments[i].get("text", "")).strip()[:80],
                    })
                break
    candidates.sort(key=lambda x: x["score"], reverse=True)
    picked: list[dict[str, Any]] = []
    for c in candidates:
        if all(c["end"] < p["start"] or c["start"] > p["end"] for p in picked):
            picked.append(c)
        if len(picked) >= 5:
            break
    return picked


def fmt_srt_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    ms = int(round((seconds - int(seconds)) * 1000))
    total = int(seconds)
    if ms >= 1000:
        ms -= 1000
        total += 1
    return f"{total // 3600:02d}:{(total % 3600) // 60:02d}:{total % 60:02d},{ms:03d}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze word-level transcript & audio locally.")
    parser.add_argument("transcript_json", help="Path to JSON generated by transcribe.py")
    parser.add_argument("--audio", default="", help="Optional solo voice WAV/audio path for breath/dead-air detection & valley snapping")
    parser.add_argument("--offset", type=float, default=0.0, help="Timeline offset in seconds matching the transcript")
    parser.add_argument("--detect-breaths", action="store_true", help="Scan inter-word gaps for audible inhales/exhales")
    parser.add_argument("--min-silence", type=float, default=0.55, help="Minimum inter-word dead-air silence gap in seconds")
    parser.add_argument("--glossary", default="", help="Optional JSON string or file path mapping wrong->right words")
    parser.add_argument("--extra-profanity", default="", help="Comma-separated extra swear words")
    parser.add_argument("--out-srt", default="", help="Optional cleaned SRT output path after glossary fixes")
    args = parser.parse_args()

    tp = Path(args.transcript_json).expanduser().resolve()
    if not tp.exists():
        print(json.dumps({"ok": False, "error": f"Transcript not found: {tp}"}))
        return 1

    data = json.loads(tp.read_text(encoding="utf-8"))
    words = load_words(data)
    segments = data.get("segments", [])

    glossary: dict[str, str] = {}
    if args.glossary:
        gp = Path(args.glossary)
        if gp.exists():
            glossary = json.loads(gp.read_text(encoding="utf-8"))
        else:
            glossary = json.loads(args.glossary)

    if glossary and args.out_srt and data.get("cues"):
        lines: list[str] = []
        for idx, cue in enumerate(data["cues"], start=1):
            lines.append(str(idx))
            lines.append(f"{fmt_srt_time(float(cue['start']))} --> {fmt_srt_time(float(cue['end']))}")
            lines.append(apply_glossary(str(cue["text"]), glossary))
            lines.append("")
        Path(args.out_srt).expanduser().resolve().write_text("\n".join(lines), encoding="utf-8")

    raw_removals = detect_retakes_and_fillers(words)
    rms_db = None
    audio_used = False
    if args.audio:
        ap = Path(args.audio).expanduser().resolve()
        if ap.exists():
            audio_np = decode_audio_ffmpeg(ap, SAMPLE_RATE)
            rms_db = compute_rms_db(audio_np, SAMPLE_RATE, HOP_SEC)
            audio_used = True
            acoustic_hits = detect_acoustic_breaths_and_dead_air(
                words,
                audio_np,
                rms_db,
                offset=args.offset,
                detect_breaths=bool(args.detect_breaths),
                min_silence=args.min_silence,
            )
            raw_removals.extend(acoustic_hits)

    retakes, cut_ranges = merge_removals(raw_removals, rms_db=rms_db, offset=args.offset, words=words)
    extra = [x.strip() for x in args.extra_profanity.split(",") if x.strip()]
    profanity = detect_profanity(words, extra)
    chapters = detect_chapters(segments)
    virals = detect_virals(segments)

    by_kind: dict[str, int] = {}
    for r in retakes:
        by_kind[r["kind"]] = by_kind.get(r["kind"], 0) + 1

    print(json.dumps({
        "ok": True,
        "wordCount": len(words),
        "audioAnalyzed": audio_used,
        "retakeCount": len(retakes),
        "cutRangeCount": len(cut_ranges),
        "countsByKind": by_kind,
        "retakes": retakes,
        "cutRanges": cut_ranges,
        "profanityCount": len(profanity),
        "profanity": profanity,
        "chapters": chapters,
        "virals": virals,
        "cleanedSrtPath": args.out_srt if (glossary and args.out_srt) else "",
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
