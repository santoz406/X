import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BRIDGE_URL = (process.env.X_BRIDGE_URL || "http://127.0.0.1:48910").replace(/\/+$/, "");

async function callBridge(path: string, method: "GET" | "POST" = "POST", body?: unknown): Promise<any> {
  const res = await fetch(`${BRIDGE_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: text || `HTTP ${res.status}` };
  }
}

async function jsx(method: string, arg?: unknown) {
  return callBridge("/jsx", "POST", { method, arg });
}

function jsonText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

const server = new McpServer({
  name: "x-premiere-mcp",
  version: "1.0.0",
});

// 1. x_status
server.tool("x_status", "Check live connection to the X Premiere Pro CEP panel and active sequence.", {}, async () => {
  return jsonText(await callBridge("/health", "GET"));
});

// 2. x_timeline_read
server.tool(
  "x_timeline_read",
  "Read tracks, clips, playhead, and markers from the active Premiere Pro sequence.",
  {
    fromSec: z.number().optional().describe("Optional start time window in seconds"),
    toSec: z.number().optional().describe("Optional end time window in seconds"),
  },
  async ({ fromSec, toSec }) => jsonText(await jsx("readTimeline", { fromSec, toSec }))
);

// 3. x_timeline_see_frame (returns actual image blocks!)
server.tool(
  "x_timeline_see_frame",
  "Capture frames from the active Premiere Pro timeline and return them as JPEG images (0 credits).",
  {
    times: z.array(z.number()).min(1).max(8).describe("Timeline positions in seconds (max 8)"),
  },
  async ({ times }) => {
    const res = await callBridge("/action/see-frame", "POST", { times });
    if (!res.ok) return jsonText(res);
    const content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }> = [];
    for (const f of res.frames || []) {
      content.push({ type: "text", text: `Frame at ${f.timeSec}s` });
      content.push({ type: "image", data: f.data, mimeType: f.mimeType || "image/jpeg" });
    }
    return { content };
  }
);

// 4. x_project_bins
server.tool(
  "x_project_bins",
  "List project bins and media items in the open Premiere Pro project.",
  {
    binPath: z.string().default("/").describe("Bin path starting with '/'"),
    recursive: z.boolean().default(false).describe("Include nested sub-bins"),
  },
  async (args) => jsonText(await jsx("listProjectBins", args))
);

// 5. x_sequence_duplicate
server.tool(
  "x_sequence_duplicate",
  "Create a backup copy of the active sequence in a backup bin.",
  {
    newName: z.string().optional(),
    backupBinName: z.string().default("X-Backups"),
  },
  async (args) => jsonText(await jsx("duplicateSequence", args))
);

// 6. x_sequence_open
server.tool(
  "x_sequence_open",
  "Open/activate a sequence by sequenceId or name.",
  {
    idOrName: z.string(),
  },
  async (args) => jsonText(await jsx("openSequence", args))
);

// 7. x_sequence_set_inout
server.tool(
  "x_sequence_set_inout",
  "Set In and Out marks on the active sequence.",
  {
    inSec: z.number().optional(),
    outSec: z.number().optional(),
  },
  async (args) => jsonText(await jsx("setInOut", args))
);

// 8. x_transcribe
server.tool(
  "x_transcribe",
  "Transcribe sequence or In/Out audio locally with faster-whisper (zero credits). Use verbatim=true for rough cuts to preserve um/uh fillers and stutters.",
  {
    scopeMode: z.enum(["in_out", "sequence", "selected"]).default("in_out"),
    model: z.enum(["tiny", "base", "small", "medium", "large-v3"]).default("base"),
    language: z.string().optional(),
    maxWords: z.number().default(4),
    maxChars: z.number().default(28),
    uppercase: z.boolean().default(false),
    stripPunct: z.boolean().default(false),
    verbatim: z.boolean().default(false).describe("Preserve um/uh fillers, stutters, and false starts verbatim"),
    chunkSec: z.number().optional().describe("Optional sliding chunk window (e.g. 14s) for ultra-sensitive um/uh/stutter detection"),
    initialPrompt: z.string().optional().describe("Optional Whisper initial_prompt bias"),
    beamSize: z.number().optional().describe("Optional beam size (default 5 in verbatim, 1 otherwise)"),
    tracksCsv: z.string().optional().describe("Optional 0-indexed audio tracks CSV e.g. '0' for solo voice"),
    applyOffset: z.boolean().optional().describe("Add sequence inPoint offset to word timestamps"),
    offset: z.number().optional().describe("Explicit timeline offset in seconds"),
  },
  async (args) => jsonText(await callBridge("/action/transcribe", "POST", args))
);

// 9. x_auto_cut
server.tool(
  "x_auto_cut",
  "Razor and ripple-remove silence/dead-air ranges on the active sequence with automatic backup.",
  {
    ranges: z.array(z.object({ start: z.number(), end: z.number() })),
    createBackup: z.boolean().default(true),
  },
  async (args) => jsonText(await jsx("cutAndRippleRemoveRanges", args))
);

// 10. x_auto_captions
server.tool(
  "x_auto_captions",
  "Generate local Whisper subtitles and import directly onto a Premiere caption track.",
  {
    scopeMode: z.enum(["in_out", "sequence"]).default("in_out"),
    model: z.enum(["tiny", "base", "small", "medium"]).default("base"),
    language: z.string().optional(),
    maxWords: z.number().default(4),
    maxChars: z.number().default(28),
    uppercase: z.boolean().default(false),
    stripPunct: z.boolean().default(false),
    offsetSec: z.number().optional(),
  },
  async (args) => {
    const trRes = await callBridge("/action/transcribe", "POST", args);
    if (!trRes.ok || !trRes.srtPath) return jsonText(trRes);
    const seq = await jsx("getActiveSequence");
    const offset = args.offsetSec ?? (args.scopeMode === "in_out" ? seq.inPoint || 0 : 0);
    const imp = await jsx("importSrtAsCaptionTrack", { srtPath: trRes.srtPath, offsetSec: offset });
    return jsonText({ ok: imp.ok, transcript: { language: trRes.language, cueCount: trRes.cueCount, srtPath: trRes.srtPath }, import: imp });
  }
);

// 11. x_color_grade
server.tool(
  "x_color_grade",
  "Apply or update Lumetri Color grade on selected clips or a time range.",
  {
    selectedOnly: z.boolean().optional(),
    trackIndex: z.number().optional(),
    inSec: z.number().optional(),
    outSec: z.number().optional(),
    values: z.object({
      temperature: z.number().optional(),
      tint: z.number().optional(),
      exposure: z.number().optional(),
      contrast: z.number().optional(),
      highlights: z.number().optional(),
      shadows: z.number().optional(),
      whites: z.number().optional(),
      blacks: z.number().optional(),
      saturation: z.number().optional(),
      vibrance: z.number().optional(),
      sharpen: z.number().optional(),
      lutPath: z.string().optional(),
    }),
  },
  async (args) => jsonText(await jsx("applyColorGrade", args))
);

// 12. x_auto_zoom
server.tool(
  "x_auto_zoom",
  "Add smooth eased keyframed zooms on an isolated video track (keeps upper PiP/handcam tracks locked).",
  {
    trackIndex: z.number().default(0),
    style: z.enum(["ease", "jump"]).default("ease"),
    moments: z.array(
      z.object({
        time: z.number(),
        duration: z.number().default(3.5),
        easeSec: z.number().default(0.45),
        zoomAmount: z.number().default(120),
        x: z.number().default(50),
        y: z.number().default(50),
      })
    ),
  },
  async (args) => jsonText(await jsx("applyAutoZoom", args))
);

// 13. x_smart_ease
server.tool(
  "x_smart_ease",
  "Apply eased keyframe entrance/exit animations to selected or targeted video clips.",
  {
    animation: z.enum(["pop", "fade", "slide", "rise", "zoom", "punch", "ease_existing"]).default("pop"),
    placement: z.enum(["in", "out", "inout"]).default("in"),
    duration: z.number().default(0.45),
    intensity: z.number().default(1),
    curve: z.enum(["ease", "linear", "hold"]).default("ease"),
    selectedOnly: z.boolean().default(true),
  },
  async (args) => jsonText(await jsx("applySmartEase", args))
);

// 14. x_apply_effect
server.tool(
  "x_apply_effect",
  "Apply or edit a Premiere Pro video/audio effect on target clips with optional keyframes.",
  {
    effectName: z.string(),
    trackType: z.enum(["video", "audio"]).default("video"),
    trackIndex: z.number().optional(),
    clipIndex: z.number().optional(),
    selectedOnly: z.boolean().default(true),
    params: z
      .array(
        z.object({
          name: z.string(),
          value: z.any().optional(),
          keyframes: z
            .array(
              z.object({
                t: z.number(),
                value: z.any(),
                interp: z.enum(["linear", "ease", "hold"]).optional(),
              })
            )
            .optional(),
        })
      )
      .optional(),
  },
  async (args) => jsonText(await jsx("applyEffect", args))
);

// 15. x_read_effects
server.tool(
  "x_read_effects",
  "Read applied effects, parameters, and keyframes from target or selected clips.",
  {
    trackType: z.enum(["video", "audio"]).default("video"),
    trackIndex: z.number().optional(),
    clipIndex: z.number().optional(),
    selectedOnly: z.boolean().default(true),
  },
  async (args) => jsonText(await jsx("readClipEffects", args))
);

// 16. x_apply_preset
server.tool(
  "x_apply_preset",
  "List, save, or apply built-in/custom X presets or .prfpset packs.",
  {
    action: z.enum(["list", "save", "apply"]).default("list"),
    name: z.string().optional(),
    preset: z.any().optional(),
  },
  async (args) => jsonText(await callBridge("/action/presets", "POST", args))
);

// 17. x_audio_analyze_mix
server.tool(
  "x_audio_analyze_mix",
  "Measure LUFS loudness, true peak, silences, and optionally adjust audio track gain in dB.",
  {
    scopeMode: z.enum(["in_out", "sequence", "selected"]).default("in_out"),
    targetLufs: z.number().default(-14),
    noiseDb: z.number().default(-35),
    minSilence: z.number().default(0.4),
    applyGainDb: z.number().optional(),
    trackIndex: z.number().default(0),
    relative: z.boolean().default(true),
  },
  async (args) => {
    if (typeof args.applyGainDb === "number") {
      const vol = await jsx("setAudioVolume", {
        trackIndex: args.trackIndex,
        db: args.applyGainDb,
        relative: args.relative,
      });
      return jsonText(vol);
    }
    return jsonText(await callBridge("/action/analyze-audio", "POST", args));
  }
);

// 18. x_place_media_sfx
server.tool(
  "x_place_media_sfx",
  "Import and place an audio SFX, music clip, or video overlay on a free track at timeSec.",
  {
    filePath: z.string(),
    trackType: z.enum(["audio", "video"]).default("audio"),
    trackIndex: z.number().default(1),
    timeSec: z.number().optional(),
    findFreeTrack: z.boolean().default(true),
  },
  async (args) => jsonText(await jsx("placeMediaAtTime", args))
);

// 19. x_markers
server.tool(
  "x_markers",
  "List, add, or delete sequence markers and generate YouTube chapter timestamps.",
  {
    action: z.enum(["list", "add", "delete"]).default("list"),
    timeSec: z.number().optional(),
    name: z.string().optional(),
    comments: z.string().optional(),
    guid: z.string().optional(),
  },
  async (args) => jsonText(await jsx("manageMarkers", args))
);

// 20. x_export
server.tool(
  "x_export",
  "Export the active sequence directly or via Adobe Media Encoder.",
  {
    outPath: z.string(),
    eprPath: z.string(),
    scopeMode: z.enum(["in_out", "sequence", "work_area"]).default("in_out"),
    useAME: z.boolean().default(false),
  },
  async (args) => jsonText(await jsx("exportSequence", args))
);

// 21. x_introspect_premiere
server.tool(
  "x_introspect_premiere",
  "Run Premiere Pro live capability diagnostics (version, QE DOM, installed effects, gaps, muted tracks).",
  {},
  async () => jsonText(await jsx("introspectPremiere"))
);

// 22. x_benchmark_quality
server.tool(
  "x_benchmark_quality",
  "Audit edit output quality 0-100% across Audio (LUFS/TP), Pacing, Color, Captions, and Hygiene with auto-fix suggestions.",
  {
    scopeMode: z.enum(["in_out", "sequence"]).default("in_out"),
    targetLufs: z.number().default(-14),
    style: z.enum(["natural", "vibrant", "gaming", "filmic"]).default("vibrant"),
  },
  async (args) => jsonText(await callBridge("/action/benchmark", "POST", args))
);

// 23. x_auto_color
server.tool(
  "x_auto_color",
  "Analyze timeline frame luminance/clipping/WB/saturation locally with OpenCV and apply Lumetri Auto Color.",
  {
    style: z.enum(["natural", "vibrant", "gaming", "filmic"]).default("vibrant"),
    timeSec: z.number().optional(),
    selectedOnly: z.boolean().optional(),
    trackIndex: z.number().optional(),
    inSec: z.number().optional(),
    outSec: z.number().optional(),
    apply: z.boolean().default(true),
  },
  async (args) => jsonText(await callBridge("/action/auto-color", "POST", args))
);

// 24. x_smart_roughcut
server.tool(
  "x_smart_roughcut",
  "Detect elongated fillers, 1/2/3-gram repeats & false starts, abandoned prefixes, acoustic breaths, dead air, profanity, chapters, and viral clips with 5ms RMS valley snapping.",
  {
    transcriptPath: z.string().optional(),
    audioPath: z.string().optional().describe("Solo voice WAV path for breath/dead-air detection and valley snapping"),
    offset: z.number().optional().describe("Timeline offset matching transcript timestamps"),
    detectBreaths: z.boolean().default(true).describe("Detect audible inhales/exhales in inter-word gaps"),
    minSilence: z.number().default(0.55).describe("Minimum inter-word dead-air silence gap in seconds"),
    glossary: z.record(z.string()).optional(),
    extraProfanity: z.string().optional(),
    outSrt: z.string().optional(),
  },
  async (args) => jsonText(await callBridge("/action/smart-roughcut", "POST", args))
);

// 25. x_smart_beats
server.tool(
  "x_smart_beats",
  "Detect audio beats and BPM locally via FFmpeg/NumPy and optionally add Premiere beat markers.",
  {
    scopeMode: z.enum(["in_out", "sequence"]).default("in_out"),
    sensitivity: z.number().default(1.45),
    addMarkers: z.boolean().default(true),
  },
  async (args) => jsonText(await callBridge("/action/detect-beats", "POST", args))
);

// 26. x_smart_profanity
server.tool(
  "x_smart_profanity",
  "Mute or bleep profanity hit timestamps on the voice track using a locally generated 1kHz bleep WAV.",
  {
    hits: z.array(z.object({ start: z.number(), end: z.number(), word: z.string().optional() })),
    mode: z.enum(["bleep", "mute"]).default("bleep"),
    voiceTrack: z.number().default(0),
  },
  async (args) => {
    let bleepWavPath = "";
    if (args.mode === "bleep") {
      const gen = await callBridge("/action/render-graphic", "POST", { kind: "bleep", duration: 0.45 });
      if (gen.ok && gen.path) bleepWavPath = gen.path;
    }
    return jsonText(await jsx("applyProfanityBleep", { ...args, bleepWavPath }));
  }
);

// 27. x_auto_ducking
server.tool(
  "x_auto_ducking",
  "Automatically keyframe music track volume ducking underneath speech ranges.",
  {
    musicTrack: z.number().default(1),
    normalDb: z.number().default(-14),
    duckDb: z.number().default(-28),
    rampSec: z.number().default(0.25),
    speechRanges: z.array(z.object({ start: z.number(), end: z.number() })),
  },
  async (args) => jsonText(await jsx("applyAutoDucking", args))
);

// 28. x_smart_grid
server.tool(
  "x_smart_grid",
  "Apply PiP, Split-Screen, 2x2 Grid, or 9:16 Vertical Reframe layout to selected/targeted clips.",
  {
    layout: z.enum(["pip_tl", "pip_tr", "pip_bl", "pip_br", "split_lr", "split_tb", "grid_2x2", "vertical_9_16", "reset"]),
    sizePercent: z.number().default(28),
    marginPercent: z.number().default(3),
    selectedOnly: z.boolean().default(true),
    trackIndex: z.number().optional(),
  },
  async (args) => jsonText(await jsx("applySmartGrid", args))
);

// 29. x_graphics_safezone
server.tool(
  "x_graphics_safezone",
  "Generate transparent Safe Zone overlays (TikTok/Reels/Shorts/16:9) or Lower Third PNG cards and place them on timeline.",
  {
    kind: z.enum(["safe-zone", "lower-third"]).default("safe-zone"),
    platform: z.enum(["tiktok", "reels", "shorts", "youtube_16_9"]).optional(),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    place: z.boolean().default(true),
  },
  async (args) => jsonText(await callBridge("/action/render-graphic", "POST", args))
);

// 30. x_voiceover
server.tool(
  "x_voiceover",
  "Generate free offline voice-over WAV (Windows TTS) and place at playhead.",
  {
    text: z.string().min(1),
    rate: z.number().min(-5).max(5).default(0),
    place: z.boolean().default(true),
  },
  async (args) => jsonText(await callBridge("/action/render-graphic", "POST", { kind: "voiceover", ...args }))
);

// 31. x_smart_paste
server.tool(
  "x_smart_paste",
  "Copy Motion, Opacity, and applied effects from the first selected clip onto other selected clips.",
  {},
  async () => jsonText(await jsx("smartPasteAttributes"))
);

// 32. x_auto_organize_bins
server.tool(
  "x_auto_organize_bins",
  "Auto-organize unbinned project items into numbered Video/Audio/Images/Sequences/Graphics bins.",
  {},
  async () => jsonText(await jsx("autoOrganizeBins"))
);

// 33. x_podcast_multicam
server.tool(
  "x_podcast_multicam",
  "Switch active speaker camera track across timeline segments for podcast/multicam edits.",
  {
    segments: z.array(z.object({ start: z.number(), end: z.number(), activeTrack: z.number() })),
  },
  async (args) => jsonText(await jsx("applyPodcastMulticam", args))
);

// 34. x_create_viral_clip
server.tool(
  "x_create_viral_clip",
  "Duplicate the active sequence into X-Virals bin with In/Out set to a viral segment range.",
  {
    startSec: z.number(),
    endSec: z.number(),
    title: z.string().default("Viral Clip"),
  },
  async (args) => jsonText(await jsx("createSubSequenceFromRange", args))
);

// 35. x_library_scan
server.tool(
  "x_library_scan",
  "Scan local X MIT assets, Finzar packs, Adobe MOGRTs, LUTs (.cube/.look), and SFX libraries without uploading or mutating files.",
  {
    query: z.string().default(""),
    kind: z.enum(["all", "prfpset", "mogrt", "lut", "sfx", "cta_overlay", "json_pack"]).default("all"),
  },
  async (args) => jsonText(await callBridge("/action/library-scan", "POST", args))
);

// 36. x_apply_mogrt
server.tool(
  "x_apply_mogrt",
  "Import a local .mogrt Motion Graphics Template onto the timeline with optional text overrides.",
  {
    filePath: z.string(),
    timeSec: z.number().optional(),
    videoTrackIndex: z.number().default(3),
    audioTrackIndex: z.number().default(2),
    textOverrides: z.record(z.string()).optional(),
  },
  async (args) => jsonText(await jsx("importMogrt", args))
);

// 37. x_apply_transition
server.tool(
  "x_apply_transition",
  "Apply a native Premiere Pro transition (Cross Dissolve, Dip to Black, Constant Power) via QE DOM at a clip edge.",
  {
    trackType: z.enum(["video", "audio"]).default("video"),
    trackIndex: z.number().default(0),
    timeSec: z.number(),
    edge: z.enum(["in", "out"]).default("in"),
    transitionName: z.string().optional(),
    durationSec: z.number().default(0.5),
  },
  async (args) => jsonText(await jsx("applyTransition", args))
);

const transport = new StdioServerTransport();
await server.connect(transport);
