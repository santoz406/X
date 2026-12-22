"""
X v2.3 — Procedural Creator SFX Generator (MIT, 100% original 48kHz stereo WAVs)
Generates clean, subtle creator editing SFX using NumPy (zero copyrighted samples):
  - soft_whoosh.wav   (smooth bandpass noise sweep for zooms / step badges)
  - subtle_pop.wav    (short pitch-swept sine bubble pop for captions / UI reveals)
  - ui_click.wav      (crisp minimal UI click)
  - clean_riser.wav   (gentle 1.2s filtered noise riser)
  - sub_hit.wav       (clean subtle sub-bass emphasis hit)
"""

import argparse
import json
import wave
from pathlib import Path
import numpy as np

SR = 48000


def write_wav_stereo(path: Path, mono: np.ndarray, peak: float = 0.72) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    m = np.asarray(mono, dtype=np.float32)
    mx = float(np.max(np.abs(m)) + 1e-12)
    m = m * (peak / mx)
    stereo = np.stack([m, m], axis=1)
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def one_pole_bandpass(x: np.ndarray, f_lo: np.ndarray, f_hi: np.ndarray) -> np.ndarray:
    """Time-varying smooth bandpass via cascaded 1-pole HP + LP."""
    out = np.zeros_like(x)
    lp = 0.0
    hp_prev_x = 0.0
    hp_prev_y = 0.0
    for i in range(len(x)):
        a_lp = min(0.99, float(2.0 * np.pi * f_hi[i] / SR))
        lp = lp + a_lp * (x[i] - lp)
        rc = 1.0 / (2.0 * np.pi * max(20.0, float(f_lo[i])))
        a_hp = rc / (rc + 1.0 / SR)
        hp = a_hp * (hp_prev_y + lp - hp_prev_x)
        hp_prev_x = lp
        hp_prev_y = hp
        out[i] = hp
    return out


def gen_soft_whoosh(rng: np.random.Generator) -> np.ndarray:
    dur = 0.48
    n = int(SR * dur)
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)
    noise = rng.standard_normal(n).astype(np.float32)
    s_env = np.maximum(0.0, np.sin(np.pi * (t ** 0.85)))
    env = s_env ** 1.7
    s_fc = np.maximum(0.0, np.sin(np.pi * t))
    f_center = 240.0 + 1850.0 * (s_fc ** 1.3)
    sig = one_pole_bandpass(noise, f_center * 0.45, f_center * 1.9)
    return sig * env


def gen_subtle_pop() -> np.ndarray:
    dur = 0.11
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    freq = 680.0 * np.exp(-t * 22.0) + 180.0
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.sin(np.pi * np.minimum(1.0, t / 0.015)) * np.exp(-t * 36.0)
    return np.sin(phase) * env


def gen_ui_click(rng: np.random.Generator) -> np.ndarray:
    dur = 0.045
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    tone = np.sin(2.0 * np.pi * 1650.0 * t) * np.exp(-t * 140.0)
    tick = rng.standard_normal(n).astype(np.float32) * np.exp(-t * 260.0) * 0.35
    return tone + tick


def gen_clean_riser(rng: np.random.Generator) -> np.ndarray:
    dur = 1.25
    n = int(SR * dur)
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)
    noise = rng.standard_normal(n).astype(np.float32)
    f_center = 180.0 * (18.0 ** t)
    sig = one_pole_bandpass(noise, f_center * 0.55, np.minimum(9000.0, f_center * 1.7))
    env = (t ** 2.1) * np.where(t > 0.94, (1.0 - t) / 0.06, 1.0)
    return sig * env


def gen_sub_hit() -> np.ndarray:
    dur = 0.55
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    freq = 125.0 * np.exp(-t * 11.0) + 42.0
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    attack = np.minimum(1.0, t / 0.008)
    return np.sin(phase) * attack * np.exp(-t * 6.5)


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate MIT procedural creator SFX WAVs.")
    parser.add_argument("--out-dir", default=r"C:\Projects\X\assets\sfx")
    args = parser.parse_args()
    out_dir = Path(args.out_dir).resolve()
    rng = np.random.default_rng(42)

    files = {
        "soft_whoosh.wav": (gen_soft_whoosh(rng), 0.55),
        "subtle_pop.wav": (gen_subtle_pop(), 0.65),
        "ui_click.wav": (gen_ui_click(rng), 0.60),
        "clean_riser.wav": (gen_clean_riser(rng), 0.50),
        "sub_hit.wav": (gen_sub_hit(), 0.70),
    }
    generated = []
    for name, (sig, peak) in files.items():
        p = out_dir / name
        write_wav_stereo(p, sig, peak=peak)
        generated.append(str(p))
    print(json.dumps({"ok": True, "count": len(generated), "files": generated}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
