import { getUserPresetsDir, nodeFs, nodeOs, nodePath } from "./cep";

export interface PresetEffectParam {
  name: string;
  aliases?: string[];
  value?: number | boolean | string | number[];
  keyframes?: Array<{ t: number; value: number | number[]; interp?: "linear" | "ease" | "hold" }>;
}

export interface PresetEffect {
  name: string;
  matchName?: string;
  isAudio?: boolean;
  params: PresetEffectParam[];
}

export interface XPreset {
  id: string;
  name: string;
  category: "color" | "motion" | "audio" | "custom" | "prfpset";
  source: "builtin" | "user" | "prfpset";
  description?: string;
  filePath?: string;
  effects: PresetEffect[];
}

export const BUILTIN_PRESETS: XPreset[] = [
  {
    id: "builtin-vibrant",
    name: "Vibrant Pop",
    category: "color",
    source: "builtin",
    description: "Balanced contrast & vibrance boost for gaming/tutorials",
    effects: [
      {
        name: "Lumetri Color",
        matchName: "lumetri",
        params: [
          { name: "Contrast", value: 12 },
          { name: "Highlights", value: 4 },
          { name: "Shadows", value: 4 },
          { name: "Whites", value: 6 },
          { name: "Blacks", value: -6 },
          { name: "Saturation", value: 112 },
          { name: "Vibrance", value: 24 },
        ],
      },
    ],
  },
  {
    id: "builtin-filmic",
    name: "Filmic Clean",
    category: "color",
    source: "builtin",
    description: "Soft highlights, slightly richer blacks",
    effects: [
      {
        name: "Lumetri Color",
        matchName: "lumetri",
        params: [
          { name: "Contrast", value: 10 },
          { name: "Highlights", value: -12 },
          { name: "Shadows", value: 8 },
          { name: "Whites", value: -6 },
          { name: "Blacks", value: -4 },
          { name: "Saturation", value: 94 },
        ],
      },
    ],
  },
  {
    id: "builtin-gaming-boost",
    name: "Gaming Crisp",
    category: "color",
    source: "builtin",
    description: "Punchy clarity for Fortnite/FPS captures",
    effects: [
      {
        name: "Lumetri Color",
        matchName: "lumetri",
        params: [
          { name: "Contrast", value: 18 },
          { name: "Saturation", value: 118 },
          { name: "Vibrance", value: 28 },
          { name: "Sharpen", value: 18 },
        ],
      },
    ],
  },
  {
    id: "builtin-pop-in",
    name: "Pop Entrance",
    category: "motion",
    source: "builtin",
    description: "Smooth overshoot scale pop at clip start",
    effects: [
      {
        name: "Motion",
        matchName: "ae.adbe motion",
        params: [
          {
            name: "Scale",
            keyframes: [
              { t: 0, value: 84, interp: "ease" },
              { t: 0.24, value: 104, interp: "ease" },
              { t: 0.36, value: 100, interp: "ease" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "builtin-smooth-zoom",
    name: "Slow Push-In",
    category: "motion",
    source: "builtin",
    description: "Subtle eased push-in over 3 seconds",
    effects: [
      {
        name: "Motion",
        matchName: "ae.adbe motion",
        params: [
          {
            name: "Scale",
            keyframes: [
              { t: 0, value: 100, interp: "ease" },
              { t: 3, value: 112, interp: "ease" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "builtin-voice-clarity",
    name: "Voice Clarity",
    category: "audio",
    source: "builtin",
    description: "High-pass rumble cut & subtle compression ready",
    effects: [
      {
        name: "Parametric Equalizer",
        isAudio: true,
        params: [],
      },
    ],
  },
];

export function discoverUserPrfpsets(): XPreset[] {
  if (!nodeFs || !nodePath || !nodeOs) return [];
  const found: XPreset[] = [];
  const docs = nodePath.join(nodeOs.homedir(), "Documents", "Adobe", "Premiere Pro");
  if (!nodeFs.existsSync(docs)) return found;

  const walk = (dir: string, depth: number) => {
    if (depth < 0) return;
    try {
      const entries: string[] = nodeFs.readdirSync(dir);
      for (const name of entries) {
        const full = nodePath.join(dir, name);
        const st = nodeFs.statSync(full);
        if (st.isDirectory()) {
          walk(full, depth - 1);
        } else if (/\.prfpset$/i.test(name)) {
          const parsed = parsePrfpsetFile(full);
          found.push(...parsed);
        }
      }
    } catch {
      // ignore
    }
  };
  walk(docs, 4);
  return found;
}

export function parsePrfpsetFile(filePath: string): XPreset[] {
  if (!nodeFs || !nodeFs.existsSync(filePath)) return [];
  try {
    const xml = nodeFs.readFileSync(filePath, "utf8");
    const out: XPreset[] = [];
    const nameRegex = /<Name>([^<]+)<\/Name>/g;
    const matchNames: string[] = [];
    const mnRegex = /<MatchName>([^<]+)<\/MatchName>/g;
    let mnMatch: RegExpExecArray | null;
    while ((mnMatch = mnRegex.exec(xml)) !== null) {
      matchNames.push(mnMatch[1]);
    }
    const names: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = nameRegex.exec(xml)) !== null) {
      const val = m[1].trim();
      if (val && val !== "Effect Presets" && !names.includes(val)) names.push(val);
    }
    const baseName = filePath.split(/[\\/]/).pop()?.replace(/\.prfpset$/i, "") || "Preset";
    if (names.length === 0) {
      out.push({
        id: `prfpset-${filePath}`,
        name: baseName,
        category: "prfpset",
        source: "prfpset",
        filePath,
        effects: matchNames.slice(0, 3).map((mn) => ({ name: mn, matchName: mn, params: [] })),
      });
    } else {
      names.slice(0, 20).forEach((nm, idx) => {
        out.push({
          id: `prfpset-${filePath}-${idx}`,
          name: nm,
          category: "prfpset",
          source: "prfpset",
          description: `${baseName}.prfpset`,
          filePath,
          effects: matchNames[0] ? [{ name: nm, matchName: matchNames[0], params: [] }] : [],
        });
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function loadUserJsonPresets(): XPreset[] {
  if (!nodeFs || !nodePath) return [];
  const dir = getUserPresetsDir();
  if (!dir || !nodeFs.existsSync(dir)) return [];
  const out: XPreset[] = [];
  try {
    const files: string[] = nodeFs.readdirSync(dir);
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const full = nodePath.join(dir, f);
      const raw = JSON.parse(nodeFs.readFileSync(full, "utf8"));
      if (raw && raw.name && Array.isArray(raw.effects)) {
        out.push({ ...raw, source: "user", filePath: full });
      }
    }
  } catch {
    // ignore
  }
  return out;
}

export function saveUserJsonPreset(preset: XPreset): string {
  if (!nodeFs || !nodePath) return "";
  const dir = getUserPresetsDir();
  const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, "_").toLowerCase() || "preset";
  const outPath = nodePath.join(dir, `${safe}.json`);
  nodeFs.writeFileSync(outPath, JSON.stringify({ ...preset, source: "user" }, null, 2), "utf8");
  return outPath;
}

export interface LibraryAsset {
  name: string;
  kind: "prfpset" | "mogrt" | "lut" | "sfx" | "cta_overlay" | "json_pack";
  path: string;
  source: string;
}

export function scanAssetLibraries(query = "", kindFilter = "all"): {
  total: number;
  counts: Record<string, number>;
  items: LibraryAsset[];
} {
  if (!nodeFs || !nodePath || !nodeOs) return { total: 0, counts: {}, items: [] };
  const home = nodeOs.homedir();
  const localAppData = process.env?.LOCALAPPDATA || nodePath.join(home, "AppData", "Local");
  const appData = process.env?.APPDATA || nodePath.join(home, "AppData", "Roaming");

  const roots: Array<{ dir: string; source: string; depth: number }> = [
    { dir: "C:\\Projects\\X\\assets", source: "x-mit-assets", depth: 3 },
    { dir: nodePath.join(localAppData, "X", "library"), source: "x-local-library", depth: 4 },
    { dir: nodePath.join(home, "Documents", "Adobe", "Premiere Pro"), source: "premiere-docs", depth: 4 },
    { dir: nodePath.join(appData, "Adobe", "Common", "Motion Graphics Templates"), source: "adobe-mogrts", depth: 3 },
    { dir: nodePath.join(home, "Downloads", "Finzar Presets"), source: "finzar-local", depth: 3 },
    { dir: nodePath.join(home, "Music", "freq sfx"), source: "local-sfx", depth: 3 },
  ];

  const seen = new Set<string>();
  const all: LibraryAsset[] = [];
  const q = query.trim().toLowerCase();

  const walk = (dir: string, source: string, depth: number) => {
    if (depth < 0 || !nodeFs.existsSync(dir)) return;
    try {
      const entries: string[] = nodeFs.readdirSync(dir);
      for (const name of entries) {
        if (name.startsWith("._") || name === "__MACOSX") continue;
        const full = nodePath.join(dir, name);
        const st = nodeFs.statSync(full);
        if (st.isDirectory()) {
          walk(full, source, depth - 1);
          continue;
        }
        const key = full.toLowerCase();
        if (seen.has(key)) continue;
        let kind: LibraryAsset["kind"] | null = null;
        if (/\.prfpset$/i.test(name)) kind = "prfpset";
        else if (/\.mogrt$/i.test(name)) kind = "mogrt";
        else if (/\.(cube|look)$/i.test(name)) kind = "lut";
        else if (/\.(wav|mp3)$/i.test(name)) kind = "sfx";
        else if (/\.mp4$/i.test(name) && source === "x-local-library") kind = "cta_overlay";
        else if (/\.json$/i.test(name) && source === "x-mit-assets") kind = "json_pack";
        if (!kind) continue;
        seen.add(key);
        all.push({ name, kind, path: full, source });
      }
    } catch {
      // ignore unreadable dirs
    }
  };

  for (const r of roots) walk(r.dir, r.source, r.depth);

  const counts: Record<string, number> = {};
  for (const it of all) counts[it.kind] = (counts[it.kind] || 0) + 1;

  const filtered = all.filter((it) => {
    if (kindFilter !== "all" && it.kind !== kindFilter) return false;
    if (q && !it.name.toLowerCase().includes(q) && !it.source.toLowerCase().includes(q)) return false;
    return true;
  });

  return { total: all.length, counts, items: filtered.slice(0, 120) };
}
