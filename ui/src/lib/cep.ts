/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Lang } from "./i18n";

export interface XConfig {
  lang: Lang;
  bridgePort: number;
  pythonPath: string;
  ffmpegPath: string;
  sfxFolders: string[];
  aiProvider: "ollama" | "gemini" | "openai" | "anthropic";
  aiModel: string;
  aiApiKey: string;
  ollamaUrl: string;
}

export interface SequenceInfo {
  ok: boolean;
  active?: boolean;
  projectName?: string;
  projectPath?: string;
  appVersion?: string;
  appDir?: string;
  sequenceId?: string;
  name?: string;
  fps?: number;
  width?: number;
  height?: number;
  duration?: number;
  playhead?: number;
  inPoint?: number;
  outPoint?: number;
  videoTrackCount?: number;
  audioTrackCount?: number;
  error?: string;
}

declare global {
  interface Window {
    __adobe_cep__?: {
      evalScript: (script: string, cb: (result: string) => void) => void;
      getSystemPath?: (pathType: string) => string;
    };
    cep_node?: {
      require: (id: string) => any;
    };
    require?: (id: string) => any;
  }
}

export function getNodeRequire(): ((id: string) => any) | null {
  try {
    if (window.cep_node && typeof window.cep_node.require === "function") {
      return window.cep_node.require;
    }
    if (typeof window.require === "function") {
      return window.require;
    }
  } catch {
    // ignore
  }
  return null;
}

const req = getNodeRequire();
export const isCep = Boolean(window.__adobe_cep__);
export const hasNode = Boolean(req);

export const nodeFs = req ? req("fs") : null;
export const nodePath = req ? req("path") : null;
export const nodeOs = req ? req("os") : null;
export const nodeCp = req ? req("child_process") : null;
export const nodeHttp = req ? req("http") : null;

export function getExtensionRoot(): string {
  try {
    if (window.__adobe_cep__?.getSystemPath) {
      let p = window.__adobe_cep__.getSystemPath("extension") || "";
      p = decodeURI(p).replace(/^file:\/\/\//i, "").replace(/^file:\/\//i, "");
      if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
      if (nodePath && p) return nodePath.normalize(p);
      return p;
    }
  } catch {
    // ignore
  }
  return "";
}

export function getDataDir(): string {
  if (!nodeFs || !nodePath || !nodeOs) return "";
  const localAppData =
    (typeof process !== "undefined" && process.env?.LOCALAPPDATA) ||
    nodePath.join(nodeOs.homedir(), "AppData", "Local");
  const dir = nodePath.join(localAppData, "X");
  try {
    if (!nodeFs.existsSync(dir)) nodeFs.mkdirSync(dir, { recursive: true });
    const tmp = nodePath.join(dir, "tmp");
    if (!nodeFs.existsSync(tmp)) nodeFs.mkdirSync(tmp, { recursive: true });
    const presets = nodePath.join(dir, "presets");
    if (!nodeFs.existsSync(presets)) nodeFs.mkdirSync(presets, { recursive: true });
  } catch {
    // ignore
  }
  return dir;
}

export function getTmpDir(): string {
  if (!nodePath) return "";
  return nodePath.join(getDataDir(), "tmp");
}

export function getUserPresetsDir(): string {
  if (!nodePath) return "";
  return nodePath.join(getDataDir(), "presets");
}

export function getEngineDir(): string {
  if (!nodeFs || !nodePath) return "";
  const extRoot = getExtensionRoot();
  const candidates = [
    extRoot ? nodePath.resolve(extRoot, "..", "engine") : "",
    "C:\\Projects\\X\\engine",
  ];
  for (const c of candidates) {
    if (c && nodeFs.existsSync(c)) return c;
  }
  return "C:\\Projects\\X\\engine";
}

export function getDefaultPythonPath(): string {
  if (!nodeFs) return "python";
  const candidates = [
    "C:\\Projects\\X\\.venv\\Scripts\\python.exe",
    "C:\\Projects\\Feroz-Editing-Hub\\.venv\\Scripts\\python.exe",
  ];
  for (const c of candidates) {
    if (nodeFs.existsSync(c)) return c;
  }
  return "python";
}

export function getDefaultFfmpegPath(): string {
  if (!nodeFs) return "ffmpeg";
  const candidates = [
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe",
  ];
  for (const c of candidates) {
    if (nodeFs.existsSync(c)) return c;
  }
  return "ffmpeg";
}

export function loadConfig(): XConfig {
  const defaults: XConfig = {
    lang: "en",
    bridgePort: 48910,
    pythonPath: getDefaultPythonPath(),
    ffmpegPath: getDefaultFfmpegPath(),
    sfxFolders: [],
    aiProvider: "ollama",
    aiModel: "llama3.1",
    aiApiKey: "",
    ollamaUrl: "http://127.0.0.1:11434",
  };
  if (!nodeFs || !nodePath) return defaults;
  try {
    const cfgPath = nodePath.join(getDataDir(), "config.json");
    if (!nodeFs.existsSync(cfgPath)) return defaults;
    const raw = JSON.parse(nodeFs.readFileSync(cfgPath, "utf8"));
    return { ...defaults, ...raw };
  } catch {
    return defaults;
  }
}

export function saveConfig(cfg: XConfig): void {
  if (!nodeFs || !nodePath) return;
  try {
    const cfgPath = nodePath.join(getDataDir(), "config.json");
    nodeFs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), "utf8");
  } catch {
    // ignore
  }
}

export function evalHost<T = any>(method: string, arg?: any): Promise<T & { ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!window.__adobe_cep__) {
      resolve({ ok: false, error: "CEP host unavailable (open inside Premiere Pro)" } as any);
      return;
    }
    const argLiteral = arg === undefined ? "" : JSON.stringify(JSON.stringify(arg));
    const script = `XHost.${method}(${argLiteral})`;
    window.__adobe_cep__.evalScript(script, (res: string) => {
      try {
        resolve(JSON.parse(res));
      } catch {
        resolve({ ok: false, error: res || "Invalid host response" } as any);
      }
    });
  });
}

export function findWavEprPreset(appDir?: string): string {
  if (!nodeFs || !nodePath) return "";
  const extRoot = getExtensionRoot();
  const bundled = extRoot ? nodePath.join(extRoot, "assets", "wav_48k_16bit.epr") : "";
  if (bundled && nodeFs.existsSync(bundled)) return bundled;

  const searchDir = (dir: string, depth: number): string => {
    if (depth < 0 || !nodeFs.existsSync(dir)) return "";
    try {
      const entries: string[] = nodeFs.readdirSync(dir);
      for (const name of entries) {
        const full = nodePath.join(dir, name);
        const st = nodeFs.statSync(full);
        if (st.isDirectory()) {
          const hit = searchDir(full, depth - 1);
          if (hit) return hit;
        } else if (/wav|waveform/i.test(name) && /\.epr$/i.test(name)) {
          return full;
        }
      }
    } catch {
      // ignore
    }
    return "";
  };

  if (appDir) {
    const found = searchDir(nodePath.join(appDir, "MediaIO", "systempresets"), 3);
    if (found) return found;
  }
  return "";
}

export function runProcess(
  cmd: string,
  args: string[],
  timeoutMs = 180000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    if (!nodeCp) {
      resolve({ code: 1, stdout: "", stderr: "Node child_process unavailable" });
      return;
    }
    const child = nodeCp.spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        try {
          child.kill();
        } catch {
          // ignore
        }
        resolve({ code: -1, stdout, stderr: "Process timed out" });
      }
    }, timeoutMs);

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err: Error) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve({ code: 1, stdout, stderr: err.message });
      }
    });
    child.on("close", (code: number) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve({ code: code ?? 0, stdout, stderr });
      }
    });
  });
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hh > 0 ? `${p(hh)}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
}
