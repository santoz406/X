import { useState } from "react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { SliderField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  evalHost,
  getEngineDir,
  getTmpDir,
  loadConfig,
  nodeFs,
  nodePath,
  runProcess,
  type SequenceInfo,
} from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

interface GradeState {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  saturation: number;
  vibrance: number;
  temperature: number;
  tint: number;
}

const LOOKS: Array<{ name: string; vals: GradeState }> = [
  { name: "Vibrant", vals: { exposure: 0, contrast: 12, highlights: 4, shadows: 4, whites: 6, blacks: -6, saturation: 112, vibrance: 24, temperature: 0, tint: 0 } },
  { name: "Gaming", vals: { exposure: 0.1, contrast: 18, highlights: 6, shadows: 8, whites: 8, blacks: -8, saturation: 118, vibrance: 28, temperature: 2, tint: 0 } },
  { name: "Clean", vals: { exposure: 0.15, contrast: 6, highlights: -4, shadows: 6, whites: 2, blacks: -2, saturation: 102, vibrance: 8, temperature: 0, tint: 0 } },
  { name: "Filmic", vals: { exposure: 0, contrast: 10, highlights: -14, shadows: 8, whites: -6, blacks: -4, saturation: 94, vibrance: 10, temperature: 4, tint: 0 } },
  { name: "Warm", vals: { exposure: 0.05, contrast: 8, highlights: 0, shadows: 4, whites: 2, blacks: -4, saturation: 106, vibrance: 14, temperature: 16, tint: 2 } },
  { name: "Moody", vals: { exposure: -0.25, contrast: 16, highlights: -10, shadows: -6, whites: -4, blacks: -10, saturation: 84, vibrance: 6, temperature: -8, tint: 0 } },
];

export function ColorTool({ lang, seq }: { lang: Lang; seq: SequenceInfo | null }) {
  const [scope, setScope] = useState<"selected" | "in_out">("selected");
  const [vals, setVals] = useState<GradeState>(LOOKS[0].vals);
  const [lutPath, setLutPath] = useState("");
  const [status, setStatus] = useState("");

  function update<K extends keyof GradeState>(key: K, value: number) {
    setVals((prev) => ({ ...prev, [key]: value }));
  }

  async function runAutoColor() {
    if (!nodePath || !nodeFs) {
      setStatus("Open inside Adobe Premiere Pro.");
      return;
    }
    setStatus("Analyzing frame with OpenCV...");
    const cfg = loadConfig();
    const info = await evalHost<SequenceInfo>("getActiveSequence");
    if (!info.ok || !info.active) {
      setStatus(info.error || "No active sequence");
      return;
    }
    const pngPath = nodePath.join(getTmpDir(), `x_autocolor_${Date.now()}.png`);
    const exp = await evalHost("exportFramePNG", { timeSec: info.playhead || 0, outPath: pngPath });
    if (!exp.ok || !exp.path) {
      setStatus(exp.error || "Frame export failed");
      return;
    }
    const run = await runProcess(cfg.pythonPath || "python", [
      nodePath.join(getEngineDir(), "analyze_color.py"),
      exp.path,
      "--style",
      "vibrant",
    ]);
    try {
      if (nodeFs.existsSync(exp.path)) nodeFs.unlinkSync(exp.path);
    } catch {
      // ignore
    }
    if (run.code !== 0) {
      setStatus(run.stderr || "Auto color failed");
      return;
    }
    const parsed = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
    if (parsed.ok && parsed.lumetriValues) {
      setVals((prev) => ({ ...prev, ...parsed.lumetriValues }));
      setStatus(`Auto color ready (score ${parsed.colorScore}%). Click Apply.`);
    } else {
      setStatus(parsed.error || "Analysis error");
    }
  }

  async function applyGrade() {
    const spec: Record<string, unknown> = {
      values: { ...vals, lutPath: lutPath.trim() || undefined },
    };
    if (scope === "selected") spec.selectedOnly = true;
    else {
      spec.inSec = seq?.inPoint || 0;
      spec.outSec = seq?.outPoint && seq.outPoint > (seq?.inPoint || 0) ? seq.outPoint : seq?.duration || 99999;
      spec.trackIndex = 0;
    }
    const res = await evalHost("applyColorGrade", spec);
    setStatus(res.ok ? `Graded ${res.appliedCount} clip(s)` : res.error || "No target video clips found");
  }

  return (
    <div className="space-y-3">
      <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
        <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
          <TabsTrigger value="selected" className="h-6 text-[11px]">{tr(lang, "selected")}</TabsTrigger>
          <TabsTrigger value="in_out" className="h-6 text-[11px]">{tr(lang, "inOut")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <Button variant="secondary" size="sm" className="w-full h-8 shadow-none" onClick={runAutoColor}>
        <Sparkles className="size-3.5" strokeWidth={1.6} />
        Auto color (OpenCV frame analysis)
      </Button>

      <div className="grid grid-cols-3 gap-1.5">
        {LOOKS.map((l) => (
          <Button key={l.name} size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => setVals(l.vals)}>
            {l.name}
          </Button>
        ))}
      </div>

      <Card className="shadow-none">
        <ScrollArea className="h-[260px] p-3">
          <div className="space-y-3 pr-1">
            <SliderField label="Exposure" value={vals.exposure} min={-2} max={2} step={0.05} onChange={(v) => update("exposure", v)} />
            <SliderField label="Contrast" value={vals.contrast} min={-100} max={100} onChange={(v) => update("contrast", v)} />
            <SliderField label="Highlights" value={vals.highlights} min={-100} max={100} onChange={(v) => update("highlights", v)} />
            <SliderField label="Shadows" value={vals.shadows} min={-100} max={100} onChange={(v) => update("shadows", v)} />
            <SliderField label="Whites" value={vals.whites} min={-100} max={100} onChange={(v) => update("whites", v)} />
            <SliderField label="Blacks" value={vals.blacks} min={-100} max={100} onChange={(v) => update("blacks", v)} />
            <SliderField label="Saturation" value={vals.saturation} min={0} max={200} onChange={(v) => update("saturation", v)} />
            <SliderField label="Vibrance" value={vals.vibrance} min={-100} max={100} onChange={(v) => update("vibrance", v)} />
            <SliderField label="Temperature" value={vals.temperature} min={-100} max={100} onChange={(v) => update("temperature", v)} />
            <SliderField label="Tint" value={vals.tint} min={-100} max={100} onChange={(v) => update("tint", v)} />
          </div>
        </ScrollArea>
      </Card>

      <Input
        value={lutPath}
        onChange={(e) => setLutPath(e.target.value)}
        placeholder="Optional .cube LUT path..."
        className="h-7 text-[11px] shadow-none"
      />

      <Button className="w-full h-8 shadow-none" onClick={applyGrade}>
        <SlidersHorizontal className="size-3.5" strokeWidth={1.6} />
        {tr(lang, "apply")}
      </Button>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
