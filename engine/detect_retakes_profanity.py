"""
X v2.0 — Transcript Intelligence Engine (Retakes, Fillers, Profanity, Glossary, Chapters, Virals)
Runs 100% locally in milliseconds on word-level JSON from transcribe.py (zero cloud credits).
"""

import argparse
import json
import re
from pathlib import Path
from typing import Any

FILLERS = {"uh", "um", "uhm", "erm", "er", "ah", "hmm", "tipo", "hã", "hum"}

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


def load_words(transcript: dict[str, Any]) -> list[dict[str, Any]]:
    words: list[dict[str, Any]] = []
    for seg in transcript.get("segments", []):
        if seg.get("words"):
            for w in seg["words"]:
                words.append({"start": float(w["start"]), "end": float(w["end"]), "word": str(w["word"]).strip()})
        else:
            txt = str(seg.get("text", "")).strip().split()
            if not txt:
                continue
            s, e = float(seg["start"]), float(seg["end"])
            step = (e - s) / len(txt)
            for idx, tok in enumerate(txt):
                words.append({"start": s + idx * step, "end": s + (idx + 1) * step, "word": tok})
    return words


def detect_retakes_and_fillers(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    removals: list[dict[str, Any]] = []
    norms = [norm_word(w["word"]) for w in words]

    # 1. Isolated filler words
    for i, nw in enumerate(norms):
        if nw in FILLERS:
            removals.append({
                "kind": "filler",
                "start": round(words[i]["start"], 3),
                "end": round(words[i]["end"], 3),
                "text": words[i]["word"],
                "confidence": 0.9,
            })

    # 2. Recording chatter phrases
    joined_spans = [(words[i]["start"], words[i]["end"], norms[i]) for i in range(len(words))]
    full_tokens = [x[2] for x in joined_spans]
    for phrase in CHATTER_PHRASES:
        ptoks = [norm_word(t) for t in phrase.split()]
        plen = len(ptoks)
        for i in range(0, len(full_tokens) - plen + 1):
            if full_tokens[i : i + plen] == ptoks:
                removals.append({
                    "kind": "recording_chatter",
                    "start": round(joined_spans[i][0], 3),
                    "end": round(joined_spans[i + plen - 1][1], 3),
                    "text": phrase,
                    "confidence": 0.88,
                })

    # 3. Repeated 3-gram sentence starts within 12s window (keep last take)
    for i in range(len(full_tokens) - 6):
        tri = full_tokens[i : i + 3]
        if any(not t for t in tri):
            continue
        for j in range(i + 3, min(len(full_tokens) - 2, i + 28)):
            if words[j]["start"] - words[i]["start"] > 12.0:
                break
            if full_tokens[j : j + 3] == tri:
                removals.append({
                    "kind": "repeated_take",
                    "start": round(words[i]["start"], 3),
                    "end": round(words[j]["start"] - 0.04, 3),
                    "text": " ".join(w["word"] for w in words[i:j]),
                    "confidence": 0.82,
                })
                break

    # Deduplicate overlapping removals
    removals.sort(key=lambda r: (r["start"], -(r["end"] - r["start"])))
    merged: list[dict[str, Any]] = []
    for r in removals:
        if r["end"] - r["start"] < 0.08:
            continue
        if not merged or r["start"] > merged[-1]["end"] + 0.05:
            merged.append(r)
        elif r["confidence"] > merged[-1]["confidence"]:
            merged[-1] = r
    return merged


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
            words = re.sub(r"[^a-zA-Z0-9áàâãéêíóôõúç\s]", "", str(seg.get("text", ""))).split()
            title = " ".join(words[:5]).strip().title() or f"Section {len(chapters) + 1}"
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
    parser = argparse.ArgumentParser(description="Analyze word-level transcript JSON locally.")
    parser.add_argument("transcript_json", help="Path to JSON generated by transcribe.py")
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

    extra = [x.strip() for x in args.extra_profanity.split(",") if x.strip()]
    retakes = detect_retakes_and_fillers(words)
    profanity = detect_profanity(words, extra)
    chapters = detect_chapters(segments)
    virals = detect_virals(segments)

    print(json.dumps({
        "ok": True,
        "wordCount": len(words),
        "retakeCount": len(retakes),
        "retakes": retakes,
        "profanityCount": len(profanity),
        "profanity": profanity,
        "chapters": chapters,
        "virals": virals,
        "cleanedSrtPath": args.out_srt if (glossary and args.out_srt) else "",
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
