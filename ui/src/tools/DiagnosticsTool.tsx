import { useState } from "react";
import { Activity, Stethoscope } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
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
} from "@/lib/cep";
import type { Lang } from "@/lib/i18n";

interface IntrospectResult {
  appVersion?: string;
  capabilities?: {
    qeDom?: boolean;
    createCaptionTrack?: boolean;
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
    } else setStatus(res.error || "Introspection failed");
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
      const wavPath = nodePath.join(getTmpDir(), "x_bench_audio.wav");
      const scope = seq.outPoint && seq.outPoint > (seq.inPoint || 0) ? "in_out" : "sequence";
      const exp = await evalHost("exportAudioWAV", { outWavPath: wavPath, eprPath: findWavEprPreset(seq.appDir), scopeMode: scope });
      if (!exp.ok) {
        setStatus(exp.error || "WAV export failed");
        return;
      }
      const pngPath = nodePath.join(getTmpDir(), "x_bench_frame.png");
      const midT = scope === "in_out" ? ((seq.inPoint || 0) + (seq.outPoint || 0)) / 2 : (seq.duration || 0) / 2;
      const fr = await evalHost("exportFramePNG", { timeSec: midT, outPath: pngPath });
      const args = [nodePath.join(getEngineDir(), "benchmark_quality.py"), "--audio", wavPath, "--target-lufs", "-14", "--style", "vibrant"];
      if (fr.ok && fr.path) args.push("--frames", fr.path);
      const trJson = nodePath.join(getTmpDir(), "x_captions_last.json");
      if (nodeFs.existsSync(trJson)) args.push("--transcript", trJson);
      const run = await runProcess(cfg.pythonPath || "python", args, 180000);
      try {
        if (fr.path && nodeFs.existsSync(fr.path)) nodeFs.unlinkSync(fr.path);
      } catch {
        // ignore
      }
      const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
      if (parsed.ok) {
        setBench(parsed);
        setStatus(`Overall score: ${parsed.qualityPercent}%`);
      } else setStatus(parsed.error || "Benchmark error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={runIntrospect} className="flex-1 h-8 shadow-none">
          <Stethoscope className="size-3.5" strokeWidth={1.6} />
          Introspect
        </Button>
        <Button size="sm" onClick={runBenchmark} disabled={busy} className="flex-1 h-8 shadow-none">
          <Activity className="size-3.5" strokeWidth={1.6} />
          {busy ? "Scoring..." : "Benchmark"}
        </Button>
      </div>

      {bench && (
        <Card className="p-3 space-y-3 shadow-none">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] text-muted-foreground">
              {lang === "pt" ? "Qualidade global" : "Overall score"}
            </span>
            <span className="text-[20px] font-semibold text-foreground tabular-nums leading-none">
              {bench.qualityPercent}%
            </span>
          </div>
          <div className="space-y-2">
            {Object.entries(bench.scores).map(([k, v]) => (
              <div key={k} className="space-y-1">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="capitalize text-muted-foreground">{k}</span>
                  <span className="text-foreground font-medium">{v}%</span>
                </div>
                <Progress value={Math.max(2, Math.min(100, v))} className="h-1.5" />
              </div>
            ))}
          </div>
          {bench.recommendations.length > 0 && (
            <>
              <Separator />
              <div className="space-y-1">
                {bench.recommendations.map((r, i) => (
                  <p key={i} className="text-[11px] text-muted-foreground leading-snug">
                    · {r}
                  </p>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {intro && (
        <Card className="p-3 space-y-2 text-[11px] tabular-nums shadow-none">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">Premiere Pro</span>
            <Badge variant="secondary" className="text-[10px]">{intro.appVersion}</Badge>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">QE DOM / captions</span>
            <span className="text-foreground">
              {intro.capabilities?.qeDom ? "OK" : "No"} / {intro.capabilities?.createCaptionTrack ? "OK" : "No"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Installed effects (V/A)</span>
            <span className="text-foreground">
              {intro.capabilities?.videoEffectsInstalled} / {intro.capabilities?.audioEffectsInstalled}
            </span>
          </div>
          {intro.issues && intro.issues.length > 0 && (
            <>
              <Separator />
              <div className="space-y-1" style={{ color: "var(--status-danger)" }}>
                {intro.issues.map((is, idx) => (
                  <p key={idx}>· {is}</p>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {status && <p className="text-[11px] text-muted-foreground tabular-nums">{status}</p>}
    </div>
  );
}
