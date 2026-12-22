# X

Open-source, zero-credit, local-first toolkit for **Adobe Premiere Pro**.

Combines a minimal dark-mode CEP panel, local Python/FFmpeg media intelligence (`faster-whisper`, `loudnorm`, `silencedetect`), `.prfpset` + custom JSON preset management, and a standalone **MCP server** for Antigravity, Claude Code, and Codex.

## Features

- **Auto Cut** — Streaming WAV waveform analyzer with draggable threshold line, pacing presets, auto-backup, and reverse-order ripple cutting.
- **Captions** — Local `faster-whisper` transcription (auto-detects EN/PT/ES) with styled `.srt` generation and direct Premiere Caption Track import.
- **Presets & Effects** — Loads built-in presets, custom JSON presets, local `.prfpset` files, and all installed native/third-party Premiere effects.
- **Auto Zoom** — Smooth keyframed Bezier punch-ins isolated to a chosen video track (e.g. `V1`), keeping upper handcam/facecam PiP tracks untouched.
- **Smart Ease** — Pop, Fade, Slide, Rise, Zoom, Punch, and Ease Existing Keyframes.
- **Color** — Lumetri Color looks, sliders, and optional `.cube` LUT support.
- **Audio & SFX** — FFmpeg LUFS loudness measurement (`-14` YouTube / `-16` Podcast), one-click track normalization, music ducking, local SFX browser/preview, and auto-SFX placement on markers.
- **Export & Chapters** — Sequence backup, YouTube chapter generator from markers, and Direct / Media Encoder export.
- **AI & MCP** — Local HTTP bridge (`127.0.0.1:48910`) + 20-tool stdio MCP server + optional local Ollama or BYOK (Gemini/OpenAI/Anthropic).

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
