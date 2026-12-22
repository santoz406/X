# X

Open-source, zero-credit, local-first toolkit for **Adobe Premiere Pro**.

Combines a minimal dark-mode CEP panel, local Python/FFmpeg media intelligence (`faster-whisper`, `loudnorm`, `silencedetect`), `.prfpset` + custom JSON preset management, and a standalone **MCP server** for Antigravity, Claude Code, and Codex.

## Features (v2.0 — 34 MCP Tools, 32 Native Host Methods)

- **Auto Cut & Smart Rough Cut** — Streaming WAV waveform analyzer with draggable threshold line, pacing presets, auto-backup, reverse-order ripple cutting, retake/filler/chatter detection, and Podcast Multicam switching.
- **Captions, Glossary, Chapters & Virals** — Local `faster-whisper` transcription (auto-detects EN/PT/ES), styled `.srt` + Premiere Caption Track import, custom Spelling/Glossary replacement, Auto Chapters, Smart Virals (20–55s hook scoring), and Smart Profanity (1kHz bleep/mute).
- **Presets, Effects & Smart Paste** — Built-in presets, custom JSON presets, `.prfpset` packs, all installed Premiere effects, Smart Paste Attributes, and Auto-Organize Bins.
- **Auto Zoom & Smart Ease** — Smooth keyframed Bezier punch-ins isolated to a chosen video track (leaving PiP/handcam untouched) + Pop/Fade/Slide/Rise/Zoom/Punch/Ease Existing.
- **Auto Color & Color Studio** — OpenCV + NumPy frame histogram analyzer calculating objective Lumetri Basic corrections + 0–100% color score, manual sliders, looks, and `.cube` LUTs.
- **Audio, Mix, Auto-Duck, Smart Beats, SFX & VoiceOver** — FFmpeg `-14 / -16 LUFS` loudness measurement, one-click normalization, keyframed music Auto-Ducking, BPM/beat marker detection, local SFX browser/preview + marker auto-placement, and offline Windows TTS VoiceOver.
- **Layout, Safe Zones & Graphics** — 1-click Smart Grid (PiP 4 corners, Split L/R & T/B, 2x2 Grid, 9:16), transparent PNG Safe Zone guides (TikTok/Reels/Shorts/16:9), and Lower Third cards.
- **Quality & Diagnostics Benchmark** — Premiere Pro live DOM/QE introspection + 5-axis 0–100% Output Quality Scoreboard (Audio, Pacing, Color, Captions, Hygiene) with actionable fixes.
- **AI & MCP** — Local HTTP bridge (`127.0.0.1:48910`) + 34-tool stdio MCP server + optional local Ollama or BYOK (Gemini/OpenAI/Anthropic).

## Install (Windows)

```powershell
git clone https://github.com/santoz406/X.git
cd X
powershell -NoProfile -ExecutionPolicy Bypass -File ./install.ps1
```

Restart Adobe Premiere Pro and open: **Window > Extensions > X**.

## Optional Python Engine Dependencies

```powershell
pip install -r engine/requirements.txt
```

Requires `ffmpeg` on `PATH`.

## MCP Server (Antigravity / Claude Code / Codex)

**Claude Code:**
```bash
claude mcp add x -- node "C:/Projects/X/mcp-server/dist/index.js"
```

**Antigravity / Codex (`mcp_config.json`):**
```json
{
  "mcpServers": {
    "x": {
      "command": "node",
      "args": ["C:/Projects/X/mcp-server/dist/index.js"]
    }
  }
}
```

## Build from Source

```powershell
npm --prefix ui install
npm --prefix mcp-server install
npm run build
```

## License

MIT
