import { useMemo, useState } from "react";
import { AudioLines, FolderPlus, Play, Plus, Search } from "lucide-react";
import { SliderField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
} from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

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
        for (const name of nodeFs.readdirSync(dir)) {
          const full = nodePath.join(dir, name);
          const st = nodeFs.statSync(full);
          if (st.isDirectory()) scan(full, depth - 1);
          else if (AUDIO_EXT.has(nodePath.extname(name).toLowerCase())) list.push({ name, path: full });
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
      const run = await runProcess(cfg.pythonPath || "python", [
        nodePath.join(getEngineDir(), "analyze_audio.py"),
        wavPath,
        "--target-lufs",
        String(targetLufs),
      ]);
      const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
      if (data.loudness) {
        setReport(data.loudness);
        setStatus(`${data.loudness.inputI} LUFS (delta ${data.loudness.recommendedGainDb > 0 ? "+" : ""}${data.loudness.recommendedGainDb} dB)`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function applyGainToTrack(trackIndex: number, db: number, relative: boolean) {
    const res = await evalHost("setAudioVolume", { trackIndex, db, relative });
    setStatus(res.ok ? `Updated ${res.appliedCount} clip(s) on A${trackIndex + 1} (${db} dB)` : res.error || "Volume update failed");
  }

  function addFolder() {
    const clean = newFolder.trim().replace(/^"|"$/g, "");
    if (!clean || !nodeFs || !nodeFs.existsSync(clean)) {
      setStatus("Folder not found.");
      return;
    }
    const next = Array.from(new Set([...folders, clean]));
    setFolders(next);
    saveConfig({ ...loadConfig(), sfxFolders: next });
    setNewFolder("");
    setStatus(`Added folder (${next.length})`);
  }

  async function insertSfx(filePath: string) {
    const res = await evalHost("placeMediaAtTime", { filePath, trackType: "audio", trackIndex: 1, findFreeTrack: true });
    setStatus(res.ok ? `Placed "${res.name}" on A${(res.trackIndex || 0) + 1}` : res.error || "Insert failed");
  }

  async function autoSfxOnMarkers() {
    if (!sfxFiles.length) return;
    const mk = await evalHost<{ markers?: Array<{ start: number; name: string }> }>("manageMarkers", { action: "list" });
    const list = mk.markers || [];
    if (!list.length) {
      setStatus("No markers found.");
      return;
    }
    let placed = 0;
    for (const m of list) {
      const r = await evalHost("placeMediaAtTime", {
        filePath: sfxFiles[0].path,
        trackType: "audio",
        trackIndex: 2,
        timeSec: m.start,
        findFreeTrack: true,
      });
      if (r.ok) placed++;
    }
    setStatus(`Placed on ${placed} marker(s)`);
  }

  return (
    <div className="space-y-3">
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
          <TabsTrigger value="mix" className="h-6 text-[11px]">Mix & LUFS</TabsTrigger>
          <TabsTrigger value="sfx" className="h-6 text-[11px]">SFX library</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "mix" ? (
        <div className="space-y-3">
          <Card className="p-3 space-y-3 shadow-none">
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" variant={targetLufs === -14 ? "default" : "secondary"} className="h-7 text-[11px] shadow-none" onClick={() => setTargetLufs(-14)}>YouTube -14 LUFS</Button>
              <Button size="sm" variant={targetLufs === -16 ? "default" : "secondary"} className="h-7 text-[11px] shadow-none" onClick={() => setTargetLufs(-16)}>Podcast -16 LUFS</Button>
            </div>
            <SliderField label="Target loudness" value={targetLufs} min={-24} max={-9} suffix=" LUFS" onChange={setTargetLufs} />
            <Button className="w-full h-8 shadow-none" onClick={measureMix} disabled={busy}>
              <AudioLines className="size-3.5" strokeWidth={1.6} />
              {busy ? tr(lang, "running") : "Measure loudness"}
            </Button>
          </Card>

          {report && (
            <Card className="p-3 space-y-2.5 shadow-none">
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div>
                  <div className="text-[10px] text-muted-foreground">Integrated</div>
                  <div className="text-[13px] font-medium text-foreground">{report.inputI}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground">True peak</div>
                  <div className="text-[13px] font-medium text-foreground">{report.inputTp}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground">Delta</div>
                  <div className="text-[13px] font-medium text-foreground">
                    {report.recommendedGainDb > 0 ? "+" : ""}{report.recommendedGainDb} dB
                  </div>
                </div>
              </div>
              <Button variant="secondary" size="sm" className="w-full h-8 shadow-none" onClick={() => applyGainToTrack(0, report.recommendedGainDb, true)}>
                Normalize A1 ({report.recommendedGainDb > 0 ? "+" : ""}{report.recommendedGainDb} dB)
              </Button>
            </Card>
          )}

          <Card className="p-3 space-y-2 shadow-none">
            <div className="text-[11px] text-muted-foreground">Quick music ducking (A2)</div>
            <div className="grid grid-cols-3 gap-1.5">
              <Button size="sm" variant="secondary" className="h-7 text-[11px] tabular-nums shadow-none" onClick={() => applyGainToTrack(1, -24, false)}>-24 dB</Button>
              <Button size="sm" variant="secondary" className="h-7 text-[11px] tabular-nums shadow-none" onClick={() => applyGainToTrack(1, -28, false)}>-28 dB</Button>
              <Button size="sm" variant="secondary" className="h-7 text-[11px] tabular-nums shadow-none" onClick={() => applyGainToTrack(1, -34, false)}>-34 dB</Button>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              className="h-8 text-[11px] shadow-none"
              disabled={busy}
              onClick={async () => {
                if (!nodePath) return;
                setBusy(true);
                try {
                  const cfg = loadConfig();
                  const info = await evalHost<SequenceInfo>("getActiveSequence");
                  const wavPath = nodePath.join(getTmpDir(), "x_beats.wav");
                  const exp = await evalHost("exportAudioWAV", { outWavPath: wavPath, eprPath: findWavEprPreset(info.appDir), scopeMode: "in_out" });
                  if (!exp.ok) { setStatus(exp.error || "WAV failed"); return; }
                  const run = await runProcess(cfg.pythonPath || "python", [
                    nodePath.join(getEngineDir(), "detect_beats.py"), wavPath, "--offset", String(info.inPoint || 0),
                  ]);
                  const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
                  if (parsed.ok && parsed.beats?.length) {
                    await evalHost("addBatchMarkers", {
                      markers: parsed.beats.slice(0, 120).map((b: { time: number }, i: number) => ({ time: b.time, name: `Beat ${i + 1}`, colorIndex: 1 })),
                    });
                    setStatus(`${parsed.beatCount} beats (${parsed.bpm} BPM)`);
                  } else setStatus(parsed.error || "No beats detected");
                } finally { setBusy(false); }
              }}
            >
              Smart beats
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 text-[11px] shadow-none"
              disabled={busy}
              onClick={async () => {
                if (!nodePath) return;
                const txt = window.prompt("Offline voice-over text:");
                if (!txt) return;
                setBusy(true);
                try {
                  const cfg = loadConfig();
                  const outWav = nodePath.join(getTmpDir(), `x_vo_${Date.now()}.wav`);
                  const run = await runProcess(cfg.pythonPath || "python", [
                    nodePath.join(getEngineDir(), "render_graphics.py"), "voiceover", "--text", txt, "--out", outWav,
                  ]);
                  const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
                  if (parsed.ok) {
                    const pl = await evalHost("placeMediaAtTime", { filePath: parsed.path, trackType: "audio", trackIndex: 1, findFreeTrack: true });
                    setStatus(pl.ok ? "Voice-over placed" : pl.error || "Place failed");
                  } else setStatus(parsed.error || "TTS failed");
                } finally { setBusy(false); }
              }}
            >
              Voice over
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            <Input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Local SFX folder path..." className="h-7 text-[11px] shadow-none" />
            <Button size="icon" variant="secondary" className="h-7 w-7 shrink-0 shadow-none" onClick={addFolder}>
              <FolderPlus className="size-3.5" strokeWidth={1.6} />
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1.5 size-3.5 text-muted-foreground pointer-events-none" strokeWidth={1.6} />
            <Input value={sfxQuery} onChange={(e) => setSfxQuery(e.target.value)} placeholder="Search SFX..." className="h-7 pl-8 text-[11px] shadow-none" />
          </div>
          <Button size="sm" variant="secondary" className="w-full h-7 text-[11px] shadow-none" onClick={autoSfxOnMarkers} disabled={!sfxFiles.length}>
            Auto-place first match on markers
          </Button>
          <ScrollArea className="h-56 pr-1">
            <div className="space-y-1">
              {sfxFiles.map((f) => (
                <Card key={f.path} className="flex items-center justify-between gap-2 px-2 py-1.5 shadow-none">
                  <span className="text-[11px] text-foreground truncate">{f.name}</span>
                  <div className="flex gap-1 shrink-0">
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => new Audio(`file:///${f.path.replace(/\\/g, "/")}`).play().catch(() => {})}>
                      <Play className="size-3" strokeWidth={1.6} />
                    </Button>
                    <Button size="icon" variant="secondary" className="h-6 w-6 shadow-none" onClick={() => insertSfx(f.path)}>
                      <Plus className="size-3" strokeWidth={1.6} />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}

      {status && <p className="text-[11px] text-muted-foreground tabular-nums">{status}</p>}
    </div>
  );
}
