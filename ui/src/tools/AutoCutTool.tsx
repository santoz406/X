import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, Wand2 } from "lucide-react";
import {
  Button,
  Card,
  SegmentedTabs,
  SliderRow,
  SwitchRow,
} from "../components/ui/primitives";
import {
  evalHost,
  findWavEprPreset,
  fmtTime,
  getTmpDir,
  nodeFs,
  nodePath,
  type SequenceInfo,
} from "../lib/cep";
import {
  autoThresholdDb,
  computeSilences,
  parseWavWaveform,
  type WaveformData,
} from "../lib/waveform";
import { tr, type Lang } from "../lib/i18n";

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
    ctx.fillStyle = "#121215";
    ctx.fillRect(0, 0, w, h);

    if (!waveform || waveform.dbBins.length === 0) {
      ctx.fillStyle = "#71717a";
      ctx.font = "11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(lang === "pt" ? "Analise o audio para ver a waveform" : "Analyze audio to inspect waveform", w / 2, h / 2 + 4);
      return;
    }

    const bins = waveform.dbBins;
    const dur = waveform.durationSec || 1;

    // Silence overlays
    ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
    for (const s of silences) {
      const x0 = ((s.start - offsetSec) / dur) * w;
      const x1 = ((s.end - offsetSec) / dur) * w;
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), h);
    }

    // Waveform bars
    ctx.fillStyle = "#a1a1aa";
    const step = Math.max(1, bins.length / w);
    for (let x = 0; x < w; x++) {
      const idx = Math.min(bins.length - 1, Math.floor(x * step));
      const db = bins[idx];
      const norm = Math.max(0.02, (db + 70) / 70);
      const barH = norm * (h - 8);
      ctx.fillRect(x, h - barH, 1, barH);
    }

    // Threshold line
    const ty = h - ((thresholdDb + 70) / 70) * (h - 8);
    ctx.strokeStyle = "#3b82f6";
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
    const db = Math.round(ratio * 70 - 70);
    setThresholdDb(Math.max(-65, Math.min(-5, db)));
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
    if (!silences.length) {
      setStatus(lang === "pt" ? "Nenhum silencio detectado." : "No silence ranges detected.");
      return;
    }
    setBusy(true);
    setStatus(lang === "pt" ? "A aplicar cortes na timeline..." : "Cutting & ripple-deleting...");
    try {
      const planPath = nodePath.join(getTmpDir(), "x_autocut_plan.json");
      nodeFs.writeFileSync(
        planPath,
        JSON.stringify({ ranges: silences, createBackup }),
        "utf8"
      );
      const res = await evalHost("cutAndRippleRemoveRanges", { planJsonPath: planPath });
      if (!res.ok) {
        setStatus(res.error || "Auto cut failed");
        return;
      }
      setStatus(
        `Done: ${res.rangesCount} cuts, ${res.removedClips} clips removed (new ${fmtTime(
          res.newDuration || 0
        )})`
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const audioTrackCount = Math.min(6, Math.max(2, seq?.audioTrackCount || 4));

  return (
    <div className="space-y-3">
      <SegmentedTabs
        value={scope}
        onChange={setScope}
        options={[
          { value: "sequence", label: tr(lang, "sequence") },
          { value: "in_out", label: tr(lang, "inOut") },
          { value: "selected", label: tr(lang, "selected") },
        ]}
      />

      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] text-muted mr-1">Tracks</span>
        {Array.from({ length: audioTrackCount }).map((_, idx) => {
          const active = tracks.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => toggleTrack(idx)}
              className={`h-6 px-2 rounded-[4px] border text-[11px] tabular-nums transition-colors ${
                active
                  ? "bg-accent/15 border-accent text-ink"
                  : "bg-card border-border text-muted hover:text-ink-2"
              }`}
            >
              A{idx + 1}
            </button>
          );
        })}
      </div>

      <Card className="p-2 space-y-2">
        <canvas
          ref={canvasRef}
          width={340}
          height={88}
          className="w-full h-[88px] rounded-[4px] cursor-ns-resize border border-border"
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
        <div className="flex items-center justify-between text-[11px] tabular-nums text-ink-2">
          <span>
            {silences.length} {lang === "pt" ? "pausas" : "cuts"}
          </span>
          <span className="text-ink">
            -{fmtTime(savedSec)} {lang === "pt" ? "removidos" : "trimmed"}
          </span>
        </div>
      </Card>

      <div className="grid grid-cols-4 gap-1">
        {PACING.map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={minSilenceMs === p.minSilence ? "primary" : "secondary"}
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

      <Card className="p-3 space-y-2.5">
        <SliderRow
          label={lang === "pt" ? "Limite de silencio" : "Threshold"}
          value={thresholdDb}
          min={-65}
          max={-5}
          suffix=" dB"
          onChange={setThresholdDb}
        />
        <SliderRow
          label={lang === "pt" ? "Silencio minimo" : "Min silence"}
          value={minSilenceMs}
          min={80}
          max={1500}
          step={20}
          suffix=" ms"
          onChange={setMinSilenceMs}
        />
        <SliderRow
          label={lang === "pt" ? "Margem antes" : "Pad before"}
          value={padBeforeMs}
          min={0}
          max={300}
          step={5}
          suffix=" ms"
          onChange={setPadBeforeMs}
        />
        <SliderRow
          label={lang === "pt" ? "Margem depois" : "Pad after"}
          value={padAfterMs}
          min={0}
          max={300}
          step={5}
          suffix=" ms"
          onChange={setPadAfterMs}
        />
        <SwitchRow
          label={tr(lang, "backupFirst")}
          checked={createBackup}
          onChange={setCreateBackup}
        />
      </Card>

      <div className="flex gap-2">
        <Button onClick={handleAnalyze} disabled={busy} className="flex-1">
          <Wand2 className="h-3.5 w-3.5" />
          {tr(lang, "analyze")}
        </Button>
        <Button
          variant="primary"
          onClick={handleCut}
          disabled={busy || silences.length === 0}
          className="flex-1"
        >
          <Scissors className="h-3.5 w-3.5" />
          {lang === "pt" ? "Cortar" : "Cut Silences"}
        </Button>
      </div>

      {status && <div className="text-[11px] text-ink-2 tabular-nums">{status}</div>}
    </div>
  );
}
