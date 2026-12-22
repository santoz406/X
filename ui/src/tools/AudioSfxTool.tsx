import { useMemo, useState } from "react";
import { AudioLines, FolderPlus, Play, Plus, Search } from "lucide-react";
import { Button, Card, Input, SegmentedTabs, SliderRow } from "../components/ui/primitives";
import {
  evalHost,
  findWavEprPreset,
  getEngineDir,
  getTmpDir,
  loadConfig,
  nodeFs,
  nodePath,
  runProcess,
  saveConfig,
  type SequenceInfo,
} from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

interface LoudnessReport {
  inputI: number | null;
  inputTp: number | null;
  inputLra: number | null;
  recommendedGainDb: number;
}

const AUDIO_EXT = new Set([".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".mp4", ".mov"]);

export function AudioSfxTool({ lang }: { lang: Lang; seq: SequenceInfo | null }) {
  const [tab, setTab] = useState<"mix" | "sfx">("mix");
  const [targetLufs, setTargetLufs] = useState(-14);
  const [report, setReport] = useState<LoudnessReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [folders, setFolders] = useState<string[]>(() => loadConfig().sfxFolders || []);
  const [sfxQuery, setSfxQuery] = useState("");

  const sfxFiles = useMemo(() => {
    if (!nodeFs || !nodePath) return [];
    const list: Array<{ name: string; path: string }> = [];
    const scan = (dir: string, depth: number) => {
      if (depth < 0 || !nodeFs.existsSync(dir)) return;
      try {
        const entries: string[] = nodeFs.readdirSync(dir);
        for (const name of entries) {
          const full = nodePath.join(dir, name);
          const st = nodeFs.statSync(full);
          if (st.isDirectory()) scan(full, depth - 1);
          else {
            const ext = nodePath.extname(name).toLowerCase();
            if (AUDIO_EXT.has(ext)) list.push({ name, path: full });
          }
        }
      } catch {
        // ignore
      }
    };
    folders.forEach((f) => scan(f, 2));
    const q = sfxQuery.trim().toLowerCase();
    return (q ? list.filter((i) => i.name.toLowerCase().includes(q)) : list).slice(0, 60);
  }, [folders, sfxQuery]);

  async function measureMix() {
    if (!nodePath) {
      setStatus("Open inside Adobe Premiere Pro.");
      return;
    }
    setBusy(true);
    setStatus("Measuring LUFS...");
    try {
      const cfg = loadConfig();
      const info = await evalHost<SequenceInfo>("getActiveSequence");
      if (!info.ok || !info.active) {
        setStatus(info.error || tr(lang, "noSequence"));
        return;
      }
      const epr = findWavEprPreset(info.appDir);
      const wavPath = nodePath.join(getTmpDir(), "x_lufs_input.wav");
      const exp = await evalHost("exportAudioWAV", {
        outWavPath: wavPath,
        eprPath: epr,
        scopeMode: info.outPoint && info.outPoint > (info.inPoint || 0) ? "in_out" : "sequence",
      });
      if (!exp.ok) {
        setStatus(exp.error || "Export failed");
        return;
      }
      const script = nodePath.join(getEngineDir(), "analyze_audio.py");
      const run = await runProcess(cfg.pythonPath || "python", [
        script,
        wavPath,
        "--target-lufs",
        String(targetLufs),
      ]);
      if (run.code !== 0) {
        setStatus(run.stderr || "Analysis failed");
        return;
      }
      const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
      if (data.loudness) {
        setReport(data.loudness);
        setStatus(`Measured ${data.loudness.inputI} LUFS (suggest ${data.loudness.recommendedGainDb > 0 ? "+" : ""}${data.loudness.recommendedGainDb} dB)`);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function applyGainToTrack(trackIndex: number, db: number, relative: boolean) {
    const res = await evalHost("setAudioVolume", { trackIndex, db, relative });
    setStatus(
      res.ok
        ? `Updated ${res.appliedCount} clip(s) on A${trackIndex + 1} (${relative ? (db > 0 ? "+" : "") : ""}${db} dB)`
        : res.error || "Volume update failed"
    );
  }

  function addFolder() {
    const clean = newFolder.trim().replace(/^"|"$/g, "");
    if (!clean || !nodeFs || !nodeFs.existsSync(clean)) {
      setStatus("Folder not found.");
      return;
    }
    const next = Array.from(new Set([...folders, clean]));
    setFolders(next);
    const cfg = loadConfig();
    saveConfig({ ...cfg, sfxFolders: next });
    setNewFolder("");
    setStatus(`Added folder (${next.length} total)`);
  }

  async function insertSfx(filePath: string) {
    const res = await evalHost("placeMediaAtTime", {
      filePath,
      trackType: "audio",
      trackIndex: 1,
      findFreeTrack: true,
    });
    setStatus(res.ok ? `Placed "${res.name}" on A${(res.trackIndex || 0) + 1}` : res.error || "Insert failed");
  }

  async function autoSfxOnMarkers() {
    if (!sfxFiles.length) {
      setStatus("Add an SFX folder first.");
      return;
    }
    const mk = await evalHost<{ markers?: Array<{ start: number; name: string }> }>("manageMarkers", { action: "list" });
    const list = mk.markers || [];
    if (!list.length) {
      setStatus("No markers found on active sequence.");
      return;
    }
    let placed = 0;
    const chosen = sfxFiles[0].path;
    for (const m of list) {
      const r = await evalHost("placeMediaAtTime", {
        filePath: chosen,
        trackType: "audio",
        trackIndex: 2,
        timeSec: m.start,
        findFreeTrack: true,
      });
      if (r.ok) placed++;
    }
    setStatus(`Placed "${sfxFiles[0].name}" on ${placed} marker(s)`);
  }

  function previewAudio(filePath: string) {
    try {
      const a = new Audio(`file:///${filePath.replace(/\\/g, "/")}`);
      a.volume = 0.6;
      a.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-3">
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "mix", label: "Mix & LUFS" },
          { value: "sfx", label: "SFX Library" },
        ]}
      />

      {tab === "mix" ? (
        <div className="space-y-3">
          <Card className="p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" variant={targetLufs === -14 ? "primary" : "secondary"} onClick={() => setTargetLufs(-14)}>
                YouTube -14 LUFS
              </Button>
              <Button size="sm" variant={targetLufs === -16 ? "primary" : "secondary"} onClick={() => setTargetLufs(-16)}>
                Podcast -16 LUFS
              </Button>
            </div>
            <SliderRow label="Target loudness" value={targetLufs} min={-24} max={-9} suffix=" LUFS" onChange={setTargetLufs} />
            <Button variant="primary" className="w-full" onClick={measureMix} disabled={busy}>
              <AudioLines className="h-3.5 w-3.5" />
              {busy ? tr(lang, "running") : "Measure Loudness"}
            </Button>
          </Card>

          {report && (
            <Card className="p-3 space-y-2">
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div>
                  <div className="text-[10px] text-muted">Integrated</div>
                  <div className="text-[13px] font-medium text-ink">{report.inputI}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted">True Peak</div>
                  <div className="text-[13px] font-medium text-ink">{report.inputTp}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted">Gain Delta</div>
                  <div className="text-[13px] font-medium text-ink">
                    {report.recommendedGainDb > 0 ? "+" : ""}
                    {report.recommendedGainDb} dB
                  </div>
                </div>
              </div>
              <Button
                className="w-full"
                onClick={() => applyGainToTrack(0, report.recommendedGainDb, true)}
              >
                Normalize A1 ({report.recommendedGainDb > 0 ? "+" : ""}
                {report.recommendedGainDb} dB)
              </Button>
            </Card>
          )}

          <Card className="p-3 space-y-2">
            <div className="text-[11px] text-ink-2">Quick Music Ducking (A2)</div>
            <div className="grid grid-cols-3 gap-1.5">
              <Button size="sm" onClick={() => applyGainToTrack(1, -24, false)}>-24 dB</Button>
              <Button size="sm" onClick={() => applyGainToTrack(1, -28, false)}>-28 dB</Button>
              <Button size="sm" onClick={() => applyGainToTrack(1, -34, false)}>-34 dB</Button>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!nodePath) return;
                setBusy(true);
                setStatus("Detecting beats...");
                try {
                  const cfg = loadConfig();
                  const info = await evalHost<SequenceInfo>("getActiveSequence");
                  const epr = findWavEprPreset(info.appDir);
                  const wavPath = nodePath.join(getTmpDir(), "x_beats.wav");
                  const exp = await evalHost("exportAudioWAV", { outWavPath: wavPath, eprPath: epr, scopeMode: "in_out" });
                  if (!exp.ok) { setStatus(exp.error || "WAV failed"); return; }
                  const run = await runProcess(cfg.pythonPath || "python", [
                    nodePath.join(getEngineDir(), "detect_beats.py"),
                    wavPath,
                    "--offset",
                    String(info.inPoint || 0),
                  ]);
                  const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
                  if (parsed.ok && parsed.beats?.length) {
                    await evalHost("addBatchMarkers", {
                      markers: parsed.beats.slice(0, 120).map((b: { time: number }, i: number) => ({
                        time: b.time,
                        name: `Beat ${i + 1}`,
                        colorIndex: 1,
                      })),
                    });
                    setStatus(`${parsed.beatCount} beats (${parsed.bpm} BPM) added as markers`);
                  } else setStatus(parsed.error || "No beats detected");
                } finally { setBusy(false); }
              }}
            >
              Smart Beats
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!nodePath) return;
                const txt = window.prompt("Offline Voice Over text:");
                if (!txt) return;
                setBusy(true);
                try {
                  const cfg = loadConfig();
                  const outWav = nodePath.join(getTmpDir(), `x_vo_${Date.now()}.wav`);
                  const run = await runProcess(cfg.pythonPath || "python", [
                    nodePath.join(getEngineDir(), "render_graphics.py"),
                    "voiceover",
                    "--text",
                    txt,
                    "--out",
                    outWav,
                  ]);
                  const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
                  if (parsed.ok) {
                    const pl = await evalHost("placeMediaAtTime", { filePath: parsed.path, trackType: "audio", trackIndex: 1, findFreeTrack: true });
                    setStatus(pl.ok ? "VoiceOver placed on timeline" : pl.error || "Place failed");
                  } else setStatus(parsed.error || "TTS failed");
                } finally { setBusy(false); }
              }}
            >
              Voice Over
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            <Input
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="Local SFX folder path..."
              className="h-7 text-[11px]"
            />
            <Button size="sm" onClick={addFolder}>
              <FolderPlus className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-muted pointer-events-none" />
            <Input
              value={sfxQuery}
              onChange={(e) => setSfxQuery(e.target.value)}
              placeholder="Search SFX..."
              className="h-7 pl-8 text-[11px]"
            />
          </div>
          <Button size="sm" className="w-full" onClick={autoSfxOnMarkers} disabled={!sfxFiles.length}>
            Auto-place first match on markers
          </Button>
          <div className="space-y-1 max-h-60 overflow-y-auto">
            {sfxFiles.map((f) => (
              <Card key={f.path} className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="text-[11px] text-ink truncate">{f.name}</span>
                <div className="flex gap-1 shrink-0">
                  <Button size="icon" variant="ghost" onClick={() => previewAudio(f.path)} title="Preview">
                    <Play className="h-3 w-3" />
                  </Button>
                  <Button size="icon" onClick={() => insertSfx(f.path)} title="Insert at playhead">
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {status && <div className="text-[11px] text-ink-2 tabular-nums">{status}</div>}
    </div>
  );
}
