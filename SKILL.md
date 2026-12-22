---
name: x-premiere-editor
description: Control Adobe Premiere Pro locally with zero credits using the open-source X v2.3 CEP panel, local Python/OpenCV/FFmpeg intelligence engines, verbatim disfluency + acoustic breath rough-cut engine, MIT creator preset/SFX library, local MOGRT/prfpset scanner, quality benchmark engine, and 37-tool X MCP server.
---

# X v2.3 — Open-Source Premiere Pro Agent Skill

Use `x_*` MCP tools when Adobe Premiere Pro is open with `Window > Extensions > X` active (bridge on `127.0.0.1:48910`).

## Recommended Workflow
1. **Live Check & Introspect**: Call `x_status` and `x_introspect_premiere` to inspect Premiere version, QE DOM support, tracks, and timeline health.
2. **Read & See**: Call `x_timeline_read` and `x_timeline_see_frame` (0 credits, returns real JPEGs).
3. **2-Pass Verbatim Smart Rough Cut + Breath Removal**:
   - **Critical Solo-Track Rule**: Always backup the sequence (`x_sequence_duplicate`) and remove/mute full-span caption overlays (`V3+`) and music beds (`A2+`) before exporting solo voice or running `x_auto_cut` so ripple cuts keep `V1`/`V2`/`A1` locked with zero desync.
   - **Pass 1 (Verbatim Disfluency Transcription)**: Run `x_transcribe` with `model: "small"`, `verbatim: true`, `chunkSec: 14`, `tracksCsv: "0"`, `applyOffset: true` (chunked sliding windows prevent Whisper from swallowing `ummmm`/`uh` into adjacent word timestamps; disables VAD and primes Whisper with `"Umm, uh, uhm, ah, er, hmm..."` + `beam_size=5` + `condition_on_previous_text=false`).
   - **Pass 2 (Multi-Layer Acoustic Intelligence)**: Run `x_smart_roughcut` with `audioPath`, `offset`, `detectBreaths: true`, `minSilence: 0.55`. Detects elongated fillers (`um`/`uh`/`ummmm`), `"and yeah"` transitional fillers, 1-gram stutters (`to to`, `the the`), 2/3-gram false starts & retakes (last-take-wins), abandoned pronoun prefixes before pauses, acoustic inhales/exhales (RMS + ZCR + 1.8–7.5 kHz spectral ratio), and residual dead air — snapping cut edges to 5ms RMS valleys.
   - Review `cutRanges`, apply via `x_auto_cut`, verify zero timeline gaps, then re-sync In/Out marks.
4. **Captions + Glossary + Profanity**: Re-transcribe on the tightened range, run `x_auto_captions` (with glossary fixes like `Chrome Zen -> Cronus Zen`), then `x_smart_profanity` if bleep/mute is needed.
5. **Auto Color & Dual-Cam Zooms**: Run `x_auto_color` (OpenCV luminance/clipping/WB/saturation analysis) or `x_color_grade` for custom Lumetri looks. For `3840x1080` side-by-side dual-cam footage, reset shifted keyframes after cuts and apply `x_auto_zoom` on `V0` (auto-centered via `Position.x = 0.5 * (1 + scaleRatio)`).
6. **Smart Beats & Audio Mix**: Run `x_smart_beats` for BPM markers, `x_audio_analyze_mix` for `-14 LUFS` YouTube normalization (`True Peak <= -1.0 dBTP`), and re-place/duck music beds on `A2` with a clean fade-out.
7. **Asset Libraries, MOGRTs & Transitions**: Use `x_library_scan` to discover local `.prfpset` (incl. Finzar packs in `%LOCALAPPDATA%\X\library\`), `.mogrt`, `.cube` LUTs, and MIT SFX (`C:\Projects\X\assets\sfx\`). Place `.mogrt` titles with `x_apply_mogrt`, native transitions with `x_apply_transition`, and top-right step pills via `render_graphics.py step-pill`.
8. **Quality Benchmark & Visual QA Gate**: Inspect rendered frames via `x_timeline_see_frame` and run `x_benchmark_quality` before final export to verify 0-100% score across Audio, Pacing, Color, Captions, and Hygiene.
