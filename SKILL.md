---
name: x-premiere-editor
description: Control Adobe Premiere Pro locally with zero credits using the open-source X v2.0 CEP panel, local Python/OpenCV/FFmpeg intelligence engines, quality benchmark engine, and 34-tool X MCP server.
---

# X v2.0 — Open-Source Premiere Pro Agent Skill

Use `x_*` MCP tools when Adobe Premiere Pro is open with `Window > Extensions > X` active (bridge on `127.0.0.1:48910`).

## Recommended Workflow
1. **Live Check & Introspect**: Call `x_status` and `x_introspect_premiere` to inspect Premiere version, QE DOM support, tracks, and timeline health.
2. **Read & See**: Call `x_timeline_read` and `x_timeline_see_frame` (0 credits, returns real JPEGs).
3. **Smart Rough Cut & Auto Cut**: Run `x_transcribe` -> `x_smart_roughcut` (detects retakes, false starts, fillers) -> `x_auto_cut` with `createBackup: true`.
4. **Captions + Glossary + Profanity**: Run `x_auto_captions` (with glossary fixes like `Chrome Zen -> Cronus Zen`), then `x_smart_profanity` if bleep/mute is needed.
5. **Auto Color**: Run `x_auto_color` (OpenCV luminance/clipping/WB/saturation analysis) or `x_color_grade` for custom Lumetri looks.
6. **Smart Beats & Audio Mix**: Run `x_smart_beats` for BPM markers, `x_audio_analyze_mix` for `-14 LUFS` YouTube normalization, and `x_auto_ducking` for music beds under speech.
7. **Layout & Graphics**: Use `x_smart_grid` (PiP, Split, 2x2, 9:16), `x_graphics_safezone` (transparent safe zones / lower thirds / kinetic titles), and `x_voiceover` (offline local WAV).
8. **Quality Benchmark Gate**: Always run `x_benchmark_quality` before final export to verify 0-100% score across Audio, Pacing, Color, Captions, and Hygiene.
