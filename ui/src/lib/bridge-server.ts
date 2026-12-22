/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  evalHost,
  findWavEprPreset,
  getEngineDir,
  getTmpDir,
  loadConfig,
  nodeFs,
  nodeHttp,
  nodePath,
  runProcess,
} from "./cep";
import { BUILTIN_PRESETS, discoverUserPrfpsets, loadUserJsonPresets, saveUserJsonPreset, scanAssetLibraries } from "./prfpset";

let activeServer: any = null;

function readJsonBody(req: any): Promise<any> {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c: Buffer) => {
      raw += c.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res: any, status: number, payload: any) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

export function startBridgeServer(port: number, onStatus?: (ok: boolean, msg: string) => void): void {
  if (!nodeHttp || !nodeFs || !nodePath) {
    onStatus?.(false, "Node HTTP unavailable");
    return;
  }
  if (activeServer) {
    try {
      activeServer.close();
    } catch {
      // ignore
    }
    activeServer = null;
  }

  const server = nodeHttp.createServer(async (req: any, res: any) => {
    if (req.method === "OPTIONS") {
      sendJson(res, 200, { ok: true });
      return;
    }

    const urlPath = String(req.url || "/").split("?")[0];

    try {
      if (urlPath === "/health" && req.method === "GET") {
        const seq = await evalHost("getActiveSequence");
        sendJson(res, 200, { ok: true, bridge: "x-local", port, premiere: seq });
        return;
      }

      if (urlPath === "/jsx" && req.method === "POST") {
        const body = await readJsonBody(req);
        if (!body.method) {
          sendJson(res, 400, { ok: false, error: "Missing method" });
          return;
        }
        const out = await evalHost(body.method, body.arg);
        sendJson(res, 200, out);
        return;
      }

      if (urlPath === "/action/see-frame" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const tmp = getTmpDir();
        const times: number[] = Array.isArray(body.times)
          ? body.times
          : typeof body.timeSec === "number"
          ? [body.timeSec]
          : [0];
        const frames: Array<{ timeSec: number; mimeType: string; data: string }> = [];

        for (const t of times.slice(0, 8)) {
          const pngPath = nodePath.join(tmp, `x_frame_${Date.now()}_${Math.floor(Math.random() * 999)}.png`);
          const jpgPath = pngPath.replace(/\.png$/, ".jpg");
          const exp = await evalHost("exportFramePNG", { timeSec: t, outPath: pngPath });
          if (!exp.ok || !exp.path) continue;
          const actualPng = exp.path;
          await runProcess(cfg.ffmpegPath || "ffmpeg", [
            "-y",
            "-i",
            actualPng,
            "-vf",
            "scale=768:-1",
            "-q:v",
            "5",
            jpgPath,
          ]);
          const readTarget = nodeFs.existsSync(jpgPath) ? jpgPath : actualPng;
          const b64 = nodeFs.readFileSync(readTarget).toString("base64");
          frames.push({
            timeSec: t,
            mimeType: readTarget.endsWith(".jpg") ? "image/jpeg" : "image/png",
            data: b64,
          });
          try {
            if (nodeFs.existsSync(actualPng)) nodeFs.unlinkSync(actualPng);
            if (nodeFs.existsSync(jpgPath)) nodeFs.unlinkSync(jpgPath);
          } catch {
            // ignore
          }
        }
        sendJson(res, 200, { ok: true, count: frames.length, frames });
        return;
      }

      if (urlPath === "/action/transcribe" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const seq = await evalHost("getActiveSequence");
        if (!seq.ok || !seq.active) {
          sendJson(res, 400, { ok: false, error: "No active sequence" });
          return;
        }
        const epr = findWavEprPreset(seq.appDir);
        const wavPath = nodePath.join(getTmpDir(), "x_transcribe_input.wav");
        const exp = await evalHost("exportAudioWAV", {
          outWavPath: wavPath,
          eprPath: epr,
          scopeMode: body.scopeMode || "in_out",
          tracksCsv: body.tracksCsv || "",
        });
        if (!exp.ok) {
          sendJson(res, 500, exp);
          return;
        }
        const srtOut = body.outSrt || nodePath.join(getTmpDir(), "x_captions.srt");
        const jsonOut = nodePath.join(getTmpDir(), "x_transcript.json");
        const pyScript = nodePath.join(getEngineDir(), "transcribe.py");
        const args = [
          pyScript,
          wavPath,
          "--model",
          body.model || "base",
          "--max-words",
          String(body.maxWords || 4),
          "--max-chars",
          String(body.maxChars || 28),
          "--out-srt",
          srtOut,
          "--out-json",
          jsonOut,
        ];
        if (body.language) args.push("--language", body.language);
        if (body.uppercase) args.push("--uppercase");
        if (body.stripPunct) args.push("--strip-punct");
        if (body.verbatim) args.push("--verbatim");
        if (body.initialPrompt) args.push("--initial-prompt", String(body.initialPrompt));
        if (typeof body.beamSize === "number" && body.beamSize > 0) {
          args.push("--beam-size", String(body.beamSize));
        }
        if (typeof body.chunkSec === "number" && body.chunkSec >= 4) {
          args.push("--chunk-sec", String(body.chunkSec));
        }
        const offsetVal =
          typeof body.offset === "number"
            ? body.offset
            : body.applyOffset && (body.scopeMode || "in_out") === "in_out"
            ? seq.inPoint || 0
            : 0;
        if (offsetVal) args.push("--offset", String(offsetVal));
        const run = await runProcess(cfg.pythonPath || "python", args, 300000);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout || "Transcription failed" });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        sendJson(res, 200, { ...parsed, wavPath });
        return;
      }

      if (urlPath === "/action/analyze-audio" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const seq = await evalHost("getActiveSequence");
        if (!seq.ok || !seq.active) {
          sendJson(res, 400, { ok: false, error: "No active sequence" });
          return;
        }
        const epr = findWavEprPreset(seq.appDir);
        const wavPath = nodePath.join(getTmpDir(), "x_analyze_input.wav");
        const exp = await evalHost("exportAudioWAV", {
          outWavPath: wavPath,
          eprPath: epr,
          scopeMode: body.scopeMode || "in_out",
          tracksCsv: body.tracksCsv || "",
        });
        if (!exp.ok) {
          sendJson(res, 500, exp);
          return;
        }
        const pyScript = nodePath.join(getEngineDir(), "analyze_audio.py");
        const args = [
          pyScript,
          wavPath,
          "--target-lufs",
          String(body.targetLufs ?? -14),
          "--noise-db",
          String(body.noiseDb ?? -35),
          "--min-silence",
          String(body.minSilence ?? 0.4),
        ];
        const run = await runProcess(cfg.pythonPath || "python", args, 180000);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout || "Audio analysis failed" });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        sendJson(res, 200, parsed);
        return;
      }

      if (urlPath === "/action/presets" && req.method === "POST") {
        const body = await readJsonBody(req);
        if (body.action === "save" && body.preset) {
          const savedPath = saveUserJsonPreset(body.preset);
          sendJson(res, 200, { ok: true, savedPath });
          return;
        }
        const all = [...BUILTIN_PRESETS, ...loadUserJsonPresets(), ...discoverUserPrfpsets()];
        if (body.action === "apply" && body.name) {
          const hit = all.find((p) => p.name.toLowerCase() === String(body.name).toLowerCase());
          if (!hit) {
            sendJson(res, 404, { ok: false, error: `Preset not found: ${body.name}` });
            return;
          }
          const applied = await evalHost("applyParsedPreset", { preset: hit });
          sendJson(res, 200, applied);
          return;
        }
        sendJson(res, 200, { ok: true, presets: all });
        return;
      }

      if (urlPath === "/action/auto-color" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const seq = await evalHost("getActiveSequence");
        if (!seq.ok || !seq.active) {
          sendJson(res, 400, { ok: false, error: "No active sequence" });
          return;
        }
        const t = typeof body.timeSec === "number" ? body.timeSec : seq.playhead || 0;
        const pngPath = nodePath.join(getTmpDir(), `x_color_${Date.now()}.png`);
        const exp = await evalHost("exportFramePNG", { timeSec: t, outPath: pngPath });
        if (!exp.ok || !exp.path) {
          sendJson(res, 500, exp);
          return;
        }
        const pyScript = nodePath.join(getEngineDir(), "analyze_color.py");
        const run = await runProcess(cfg.pythonPath || "python", [
          pyScript,
          exp.path,
          "--style",
          body.style || "vibrant",
        ]);
        try {
          if (nodeFs.existsSync(exp.path)) nodeFs.unlinkSync(exp.path);
        } catch {
          // ignore
        }
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        const analysis = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        if (body.apply !== false && analysis.ok && analysis.lumetriValues) {
          const applied = await evalHost("applyColorGrade", {
            selectedOnly: body.selectedOnly ?? true,
            trackIndex: body.trackIndex,
            inSec: body.inSec,
            outSec: body.outSec,
            values: analysis.lumetriValues,
          });
          sendJson(res, 200, { ...analysis, applied });
          return;
        }
        sendJson(res, 200, analysis);
        return;
      }

      if (urlPath === "/action/detect-beats" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const seq = await evalHost("getActiveSequence");
        if (!seq.ok || !seq.active) {
          sendJson(res, 400, { ok: false, error: "No active sequence" });
          return;
        }
        const epr = findWavEprPreset(seq.appDir);
        const wavPath = nodePath.join(getTmpDir(), "x_beats_input.wav");
        const exp = await evalHost("exportAudioWAV", {
          outWavPath: wavPath,
          eprPath: epr,
          scopeMode: body.scopeMode || "in_out",
          tracksCsv: body.tracksCsv || "",
        });
        if (!exp.ok) {
          sendJson(res, 500, exp);
          return;
        }
        const pyScript = nodePath.join(getEngineDir(), "detect_beats.py");
        const offset = body.scopeMode === "in_out" ? seq.inPoint || 0 : 0;
        const run = await runProcess(cfg.pythonPath || "python", [
          pyScript,
          wavPath,
          "--sensitivity",
          String(body.sensitivity ?? 1.45),
          "--offset",
          String(offset),
        ]);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        if (body.addMarkers && parsed.ok && Array.isArray(parsed.beats)) {
          const mk = await evalHost("addBatchMarkers", {
            markers: parsed.beats.slice(0, 120).map((b: any, i: number) => ({
              time: b.time,
              name: `Beat ${i + 1}`,
              colorIndex: 1,
            })),
          });
          sendJson(res, 200, { ...parsed, markersAdded: mk });
          return;
        }
        sendJson(res, 200, parsed);
        return;
      }

      if (urlPath === "/action/smart-roughcut" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const jsonPath = body.transcriptPath || nodePath.join(getTmpDir(), "x_transcript.json");
        const pyScript = nodePath.join(getEngineDir(), "detect_retakes_profanity.py");
        const args = [pyScript, jsonPath];
        const defaultWav = nodePath.join(getTmpDir(), "x_transcribe_input.wav");
        const audioPath = body.audioPath || (body.detectBreaths !== false && nodeFs.existsSync(defaultWav) ? defaultWav : "");
        if (audioPath && nodeFs.existsSync(audioPath)) {
          args.push("--audio", audioPath);
          if (typeof body.offset === "number") args.push("--offset", String(body.offset));
          if (body.detectBreaths !== false) args.push("--detect-breaths");
          if (typeof body.minSilence === "number") args.push("--min-silence", String(body.minSilence));
        }
        if (body.glossary) args.push("--glossary", JSON.stringify(body.glossary));
        if (body.extraProfanity) args.push("--extra-profanity", body.extraProfanity);
        if (body.outSrt) args.push("--out-srt", body.outSrt);
        const run = await runProcess(cfg.pythonPath || "python", args);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        sendJson(res, 200, parsed);
        return;
      }

      if (urlPath === "/action/render-graphic" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const pyScript = nodePath.join(getEngineDir(), "render_graphics.py");
        const kind = body.kind || "safe-zone";
        const outPath =
          body.outPath ||
          nodePath.join(
            getTmpDir(),
            `x_${kind}_${Date.now()}.${kind === "bleep" || kind === "voiceover" ? "wav" : "png"}`
          );
        const args = [pyScript, kind, "--out", outPath];
        if (kind === "safe-zone") args.push("--platform", body.platform || "tiktok");
        else if (kind === "lower-third") {
          args.push("--title", body.title || "Title", "--subtitle", body.subtitle || "");
        } else if (kind === "bleep") {
          args.push("--duration", String(body.duration || 0.5));
        } else if (kind === "voiceover") {
          args.push("--text", body.text || "", "--rate", String(body.rate || 0));
        }
        const run = await runProcess(cfg.pythonPath || "python", args);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        if (body.place && parsed.ok && parsed.path) {
          const placed = await evalHost(
            kind === "voiceover" || kind === "bleep" ? "placeMediaAtTime" : "placeImageOrGraphic",
            kind === "voiceover" || kind === "bleep"
              ? { filePath: parsed.path, trackType: "audio", trackIndex: 1, findFreeTrack: true }
              : { filePath: parsed.path }
          );
          sendJson(res, 200, { ...parsed, placed });
          return;
        }
        sendJson(res, 200, parsed);
        return;
      }

      if (urlPath === "/action/library-scan" && req.method === "POST") {
        const body = await readJsonBody(req);
        const resScan = scanAssetLibraries(String(body.query || ""), String(body.kind || "all"));
        sendJson(res, 200, { ok: true, ...resScan });
        return;
      }

      if (urlPath === "/action/render-step-pill" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const pyScript = nodePath.join(getEngineDir(), "render_graphics.py");
        const outPath =
          body.outPath || nodePath.join(getTmpDir(), `x_step_pill_${Date.now()}.mov`);
        const args = [
          pyScript,
          "step-pill",
          "--index",
          String(body.index || "01"),
          "--title",
          String(body.title || "STEP"),
          "--duration",
          String(body.duration || 3.8),
          "--accent",
          String(body.accent || "#E11D48"),
          "--out",
          outPath,
        ];
        const run = await runProcess(cfg.pythonPath || "python", args, 120000);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        if (body.place && parsed.ok && parsed.path) {
          const placed = await evalHost("placeMediaAtTime", {
            filePath: parsed.path,
            trackType: "video",
            trackIndex: typeof body.trackIndex === "number" ? body.trackIndex : 3,
            timeSec: body.timeSec,
            findFreeTrack: false,
          });
          sendJson(res, 200, { ...parsed, placed });
          return;
        }
        sendJson(res, 200, parsed);
        return;
      }

      if (urlPath === "/action/benchmark" && req.method === "POST") {
        const body = await readJsonBody(req);
        const cfg = loadConfig();
        const seq = await evalHost("getActiveSequence");
        if (!seq.ok || !seq.active) {
          sendJson(res, 400, { ok: false, error: "No active sequence" });
          return;
        }
        const epr = findWavEprPreset(seq.appDir);
        const wavPath = nodePath.join(getTmpDir(), "x_bench_audio.wav");
        await evalHost("exportAudioWAV", {
          outWavPath: wavPath,
          eprPath: epr,
          scopeMode: body.scopeMode || "in_out",
        });
        const pngPath = nodePath.join(getTmpDir(), "x_bench_frame.png");
        const midT = seq.inPoint && seq.outPoint > seq.inPoint ? (seq.inPoint + seq.outPoint) / 2 : (seq.duration || 0) / 2;
        const fr = await evalHost("exportFramePNG", { timeSec: midT, outPath: pngPath });
        const pyScript = nodePath.join(getEngineDir(), "benchmark_quality.py");
        const args = [pyScript, "--audio", wavPath, "--target-lufs", String(body.targetLufs ?? -14), "--style", body.style || "vibrant"];
        if (fr.ok && fr.path) args.push("--frames", fr.path);
        const trJson = nodePath.join(getTmpDir(), "x_transcript.json");
        if (nodeFs.existsSync(trJson)) args.push("--transcript", trJson);
        const run = await runProcess(cfg.pythonPath || "python", args, 180000);
        try {
          if (fr.path && nodeFs.existsSync(fr.path)) nodeFs.unlinkSync(fr.path);
        } catch {
          // ignore
        }
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout });
          return;
        }
        sendJson(res, 200, JSON.parse(run.stdout.trim().split("\n").pop() || "{}"));
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  server.on("error", (err: Error) => {
    onStatus?.(false, err.message);
  });

  server.listen(port, "127.0.0.1", () => {
    activeServer = server;
    onStatus?.(true, `127.0.0.1:${port}`);
  });
}

export function stopBridgeServer(): void {
  if (activeServer) {
    try {
      activeServer.close();
    } catch {
      // ignore
    }
    activeServer = null;
  }
}
