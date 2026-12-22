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
import { BUILTIN_PRESETS, discoverUserPrfpsets, loadUserJsonPresets, saveUserJsonPreset } from "./prfpset";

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
        const run = await runProcess(cfg.pythonPath || "python", args, 300000);
        if (run.code !== 0) {
          sendJson(res, 500, { ok: false, error: run.stderr || run.stdout || "Transcription failed" });
          return;
        }
        const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
        sendJson(res, 200, parsed);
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
