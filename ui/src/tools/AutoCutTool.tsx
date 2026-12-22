import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, Wand2 } from "lucide-react";
import { SliderField, SwitchField } from "@/components/control-rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  evalHost,
  findWavEprPreset,
  fmtTime,
  getTmpDir,
  nodeFs,
  nodePath,
  type SequenceInfo,
} from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";
import {
  autoThresholdDb,
  computeSilences,
  parseWavWaveform,
  type WaveformData,
} from "@/lib/waveform";

const PACING = [
  { id: "calm", label: "Calm", minSilence: 550, padBefore: 90, padAfter: 140 },
  { id: "balanced", label: "Balanced", minSilence: 350, padBefore: 60, padAfter: 100 },
  { id: "tight", label: "Tight", minSilence: 220, padBefore: 40, padAfter: 70 },
  { id: "fast", label: "Fast", minSilence: 140, padBefore: 25, padAfter: 45 },
];

export function AutoCutTool({ lang, seq }: { lang: Lang; seq: SequenceInfo | null }) {
  const [scope, setScope] = useState<"sequence" | "in_out" | "selected">("sequence");
  const [tracks, setTracks] = useState<number[]>([0]);
  const [thresholdDb, setThresholdDb] = useState(-35);
  const [minSilenceMs, setMinSilenceMs] = useState(350);
  const [padBeforeMs, setPadBeforeMs] = useState(60);
  const [padAfterMs, setPadAfterMs] = useState(100);
  const [createBackup, setCreateBackup] = useState(true);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [offsetSec, setOffsetSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const silences = useMemo(() => {
    if (!waveform) return [];
    return computeSilences(waveform, thresholdDb, minSilenceMs, padBeforeMs, padAfterMs, offsetSec);
  }, [waveform, thresholdDb, minSilenceMs, padBeforeMs, padAfterMs, offsetSec]);

  const savedSec = useMemo(
    () => silences.reduce((acc, s) => acc + s.duration, 0),
    [silences]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#121214";
    ctx.fillRect(0, 0, w, h);

    if (!waveform || waveform.dbBins.length === 0) {
      ctx.fillStyle = "#9c9c9d";
      ctx.font = "11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        lang === "pt" ? "Analise o audio para ver a waveform" : "Analyze audio to inspect waveform",
        w / 2,
        h / 2 + 4
      );
      return;
    }

    const bins = waveform.dbBins;
    const dur = waveform.durationSec || 1;

    ctx.fillStyle = "rgba(255, 97, 97, 0.22)";
    for (const s of silences) {
      const x0 = ((s.start - offsetSec) / dur) * w;
      const x1 = ((s.end - offsetSec) / dur) * w;
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), h);
    }

    ctx.fillStyle = "#9c9c9d";
    const step = Math.max(1, bins.length / w);
    for (let x = 0; x < w; x++) {
      const idx = Math.min(bins.length - 1, Math.floor(x * step));
      const norm = Math.max(0.02, (bins[idx] + 70) / 70);
      const barH = norm * (h - 8);
      ctx.fillRect(x, h - barH, 1, barH);
    }

    const ty = h - ((thresholdDb + 70) / 70) * (h - 8);
    ctx.strokeStyle = "#57c1ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(w, ty);
    ctx.stroke();
  }, [waveform, silences, thresholdDb, offsetSec, lang]);

  function toggleTrack(idx: number) {
    setTracks((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort()
    );
  }

  function updateThresholdFromPointer(clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setThresholdDb(Math.max(-65, Math.min(-5, Math.round(ratio * 70 - 70))));
  }

  async function handleAnalyze() {
    if (!nodePath || !nodeFs) {
      setStatus("Open inside Adobe Premiere Pro to analyze audio.");
      return;
    }
    setBusy(true);
    setStatus(lang === "pt" ? "A exportar audio da timeline..." : "Exporting timeline audio...");
    try {
      const info = await evalHost<SequenceInfo>("getActiveSequence");
      if (!info.ok || !info.active) {
        setStatus(info.error || tr(lang, "noSequence"));
        return;
      }
      const epr = findWavEprPreset(info.appDir);
      if (!epr) {
        setStatus("WAV export preset (.epr) not found.");
        return;
      }
      const wavPath = nodePath.join(getTmpDir(), "x_autocut.wav");
      const exp = await evalHost("exportAudioWAV", {
        outWavPath: wavPath,
        eprPath: epr,
        scopeMode: scope,
        tracksCsv: tracks.join(","),
      });
      if (!exp.ok) {
        setStatus(exp.error || "WAV export failed");
        return;
      }
      setStatus(lang === "pt" ? "A processar waveform..." : "Reading waveform...");
      const wf = parseWavWaveform(wavPath, 20);
      setOffsetSec(scope === "in_out" ? info.inPoint || 0 : 0);
      setWaveform(wf);
      const suggested = autoThresholdDb(wf);
      setThresholdDb(suggested);
      setStatus(`${fmtTime(wf.durationSec)} analyzed (auto ${suggested} dB)`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCut() {
    if (!silences.length) return;
    setBusy(true);
    setStatus(lang === "pt" ? "A aplicar cortes..." : "Cutting & ripple-deleting...");
    try {
      const planPath = nodePath.join(getTmpDir(), "x_autocut_plan.json");
      nodeFs.writeFileSync(planPath, JSON.stringify({ ranges: silences, createBackup }), "utf8");
      const res = await evalHost("cutAndRippleRemoveRanges", { planJsonPath: planPath });
      setStatus(
        res.ok
          ? `${res.rangesCount} cuts, ${res.removedClips} clips removed (new ${fmtTime(res.newDuration || 0)})`
          : res.error || "Auto cut failed"
      );
    } finally {
      setBusy(false);
    }
  }

  const audioTrackCount = Math.min(6, Math.max(2, seq?.audioTrackCount || 4));

  return (
    <div className="space-y-3">
      <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
        <TabsList className="grid w-full grid-cols-3 h-7 p-0.5">
          <TabsTrigger value="sequence" className="h-6 text-[11px]">{tr(lang, "sequence")}</TabsTrigger>
          <TabsTrigger value="in_out" className="h-6 text-[11px]">{tr(lang, "inOut")}</TabsTrigger>
          <TabsTrigger value="selected" className="h-6 text-[11px]">{tr(lang, "selected")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] text-muted-foreground mr-0.5">Tracks</span>
        {Array.from({ length: audioTrackCount }).map((_, idx) => {
          const active = tracks.includes(idx);
          return (
            <Button
              key={idx}
              size="sm"
              variant={active ? "default" : "outline"}
              className="h-6 px-2 text-[11px] tabular-nums shadow-none"
              onClick={() => toggleTrack(idx)}
            >
              A{idx + 1}
            </Button>
          );
        })}
      </div>

      <Card className="p-2 space-y-2 shadow-none">
        <canvas
          ref={canvasRef}
          width={340}
          height={86}
          className="w-full h-[86px] rounded-sm cursor-ns-resize border border-border"
          onMouseDown={(e) => {
            draggingRef.current = true;
            updateThresholdFromPointer(e.clientY);
          }}
          onMouseMove={(e) => {
            if (draggingRef.current) updateThresholdFromPointer(e.clientY);
          }}
          onMouseUp={() => {
            draggingRef.current = false;
          }}
          onMouseLeave={() => {
            draggingRef.current = false;
          }}
        />
        <div className="flex items-center justify-between">
          <Badge variant="secondary" className="text-[10px] font-medium tabular-nums">
            {silences.length} {lang === "pt" ? "pausas" : "cuts"}
          </Badge>
          <span className="text-[11px] font-medium text-foreground tabular-nums">
            -{fmtTime(savedSec)} {lang === "pt" ? "removidos" : "trimmed"}
          </span>
        </div>
      </Card>

      <div className="grid grid-cols-4 gap-1">
        {PACING.map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={minSilenceMs === p.minSilence ? "default" : "secondary"}
            className="h-7 text-[11px] shadow-none"
            onClick={() => {
              setMinSilenceMs(p.minSilence);
              setPadBeforeMs(p.padBefore);
              setPadAfterMs(p.padAfter);
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>

      <Card className="p-3 space-y-3 shadow-none">
        <SliderField label={lang === "pt" ? "Limite de silencio" : "Threshold"} value={thresholdDb} min={-65} max={-5} suffix=" dB" onChange={setThresholdDb} />
        <SliderField label={lang === "pt" ? "Silencio minimo" : "Min silence"} value={minSilenceMs} min={80} max={1500} step={20} suffix=" ms" onChange={setMinSilenceMs} />
        <SliderField label={lang === "pt" ? "Margem antes" : "Pad before"} value={padBeforeMs} min={0} max={300} step={5} suffix=" ms" onChange={setPadBeforeMs} />
        <SliderField label={lang === "pt" ? "Margem depois" : "Pad after"} value={padAfterMs} min={0} max={300} step={5} suffix=" ms" onChange={setPadAfterMs} />
        <SwitchField label={tr(lang, "backupFirst")} checked={createBackup} onChange={setCreateBackup} />
      </Card>

      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={handleAnalyze} disabled={busy} className="flex-1 h-8 shadow-none">
          <Wand2 className="size-3.5" strokeWidth={1.6} />
          {tr(lang, "analyze")}
        </Button>
        <Button size="sm" onClick={handleCut} disabled={busy || silences.length === 0} className="flex-1 h-8 shadow-none">
          <Scissors className="size-3.5" strokeWidth={1.6} />
          {lang === "pt" ? "Cortar" : "Cut silences"}
        </Button>
      </div>

      {status && <p className="text-[11px] text-muted-foreground tabular-nums">{status}</p>}
    </div>
  );
}
