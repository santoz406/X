import { useState } from "react";
import { Activity, Stethoscope } from "lucide-react";
import { Button, Card } from "../components/ui/primitives";
import {
  evalHost,
  findWavEprPreset,
  getEngineDir,
  getTmpDir,
  loadConfig,
  nodeFs,
  nodePath,
  runProcess,
  type SequenceInfo,
} from "../lib/cep";
import type { Lang } from "../lib/i18n";

interface IntrospectResult {
  appVersion?: string;
  videoTracks?: number;
  audioTracks?: number;
  gapsOnV1?: number;
  mutedAudioTracks?: number;
  capabilities?: {
    qeDom?: boolean;
    createCaptionTrack?: boolean;
    exportAsMediaDirect?: boolean;
    mediaEncoder?: boolean;
    videoEffectsInstalled?: number;
    audioEffectsInstalled?: number;
  };
  issues?: string[];
}

interface BenchmarkResult {
  qualityPercent: number;
  scores: { audio: number; pacing: number; color: number; captions: number; hygiene: number };
  recommendations: string[];
}

export function DiagnosticsTool({ lang }: { lang: Lang }) {
  const [intro, setIntro] = useState<IntrospectResult | null>(null);
  const [bench, setBench] = useState<BenchmarkResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function runIntrospect() {
    const res = await evalHost<IntrospectResult>("introspectPremiere");
    if (res.ok) {
      setIntro(res);
      setStatus(`Premiere ${res.appVersion || ""} · ${res.issues?.length || 0} issue(s)`);
    } else {
      setStatus(res.error || "Introspection failed");
    }
  }

  async function runBenchmark() {
    if (!nodePath || !nodeFs) {
      setStatus("Open inside Adobe Premiere Pro.");
      return;
    }
    setBusy(true);
    setStatus("Running 5-axis quality benchmark...");
    try {
      const cfg = loadConfig();
      const seq = await evalHost<SequenceInfo>("getActiveSequence");
      if (!seq.ok || !seq.active) {
        setStatus(seq.error || "No active sequence");
        return;
      }
      const epr = findWavEprPreset(seq.appDir);
      const wavPath = nodePath.join(getTmpDir(), "x_bench_audio.wav");
      const scope = seq.outPoint && seq.outPoint > (seq.inPoint || 0) ? "in_out" : "sequence";
      const exp = await evalHost("exportAudioWAV", { outWavPath: wavPath, eprPath: epr, scopeMode: scope });
      if (!exp.ok) {
        setStatus(exp.error || "WAV export failed");
        return;
      }
      const pngPath = nodePath.join(getTmpDir(), "x_bench_frame.png");
      const midT = scope === "in_out" ? ((seq.inPoint || 0) + (seq.outPoint || 0)) / 2 : (seq.duration || 0) / 2;
      const fr = await evalHost("exportFramePNG", { timeSec: midT, outPath: pngPath });

      const script = nodePath.join(getEngineDir(), "benchmark_quality.py");
      const args = [script, "--audio", wavPath, "--target-lufs", "-14", "--style", "vibrant"];
      if (fr.ok && fr.path) args.push("--frames", fr.path);
      const trJson = nodePath.join(getTmpDir(), "x_captions_last.json");
      if (nodeFs.existsSync(trJson)) args.push("--transcript", trJson);

      const run = await runProcess(cfg.pythonPath || "python", args, 180000);
      try {
        if (fr.path && nodeFs.existsSync(fr.path)) nodeFs.unlinkSync(fr.path);
      } catch {
        // ignore
      }
      if (run.code !== 0) {
        setStatus(run.stderr || "Benchmark failed");
        return;
      }
      const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
      if (parsed.ok) {
        setBench(parsed);
        setStatus(`Overall Quality: ${parsed.qualityPercent}%`);
      } else {
        setStatus(parsed.error || "Benchmark error");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button onClick={runIntrospect} className="flex-1">
          <Stethoscope className="h-3.5 w-3.5" />
          Introspect
        </Button>
        <Button variant="primary" onClick={runBenchmark} disabled={busy} className="flex-1">
          <Activity className="h-3.5 w-3.5" />
          {busy ? "Scoring..." : "Benchmark"}
        </Button>
      </div>

      {bench && (
        <Card className="p-3 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] text-ink-2">
              {lang === "pt" ? "Qualidade global" : "Overall Output Score"}
            </span>
            <span className="text-[18px] font-semibold text-ink tabular-nums">
              {bench.qualityPercent}%
            </span>
          </div>
          <div className="space-y-1.5">
            {Object.entries(bench.scores).map(([k, v]) => (
              <div key={k} className="space-y-0.5">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="capitalize text-ink-2">{k}</span>
                  <span className="text-ink">{v}%</span>
                </div>
                <div className="h-1.5 w-full rounded bg-input overflow-hidden">
                  <div className="h-full bg-accent" style={{ width: `${Math.max(4, Math.min(100, v))}%` }} />
                </div>
              </div>
            ))}
          </div>
          {bench.recommendations.length > 0 && (
            <div className="border-t border-border pt-2 space-y-1">
              {bench.recommendations.map((r, i) => (
                <div key={i} className="text-[11px] text-ink-2">
                  • {r}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {intro && (
        <Card className="p-3 space-y-1.5 text-[11px] tabular-nums">
          <div className="flex justify-between">
            <span className="text-muted">Premiere Pro</span>
            <span className="text-ink">{intro.appVersion}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">QE DOM / Captions</span>
            <span className="text-ink">
              {intro.capabilities?.qeDom ? "OK" : "NO"} / {intro.capabilities?.createCaptionTrack ? "OK" : "NO"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Installed FX (V/A)</span>
            <span className="text-ink">
              {intro.capabilities?.videoEffectsInstalled} / {intro.capabilities?.audioEffectsInstalled}
            </span>
          </div>
          {intro.issues && intro.issues.length > 0 && (
            <div className="border-t border-border pt-1.5 space-y-1 text-[#fca5a5]">
              {intro.issues.map((is, idx) => (
                <div key={idx}>• {is}</div>
              ))}
            </div>
          )}
        </Card>
      )}

      {status && <div className="text-[11px] text-ink-2 tabular-nums">{status}</div>}
    </div>
  );
}
