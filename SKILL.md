---
name: x-premiere-editor
description: Control Adobe Premiere Pro locally with zero credits using the open-source X CEP panel, local Python/FFmpeg engines, and X MCP server.
---

# X — Open-Source Premiere Pro Agent Skill

Use `x_*` MCP tools when the user has Adobe Premiere Pro open with `Window > Extensions > X` active.

## Recommended Workflow
1. Always call `x_status` first to confirm Premiere Pro and the local bridge (`127.0.0.1:48910`) are live.
2. Call `x_timeline_read` before applying any cut, color grade, zoom, or volume edit.
3. Use `x_timeline_see_frame` (0 credits) to visually inspect frames before and after color grading or zooming.
4. For Auto Cut: call `x_audio_analyze_mix` to detect silences -> inspect or filter ranges -> call `x_auto_cut` with `createBackup: true`.
5. For Captions: call `x_auto_captions` (runs local `faster-whisper` via FFmpeg PCM decode, zero credits).
6. For Presets: use `x_apply_preset` with `action: "save"` to author new reusable JSON presets into `%LOCALAPPDATA%\X\presets\`.
7. For Audio Mastering: call `x_audio_analyze_mix` with `targetLufs: -14` (YouTube) or `-16` (Podcast), then apply `applyGainDb`.
