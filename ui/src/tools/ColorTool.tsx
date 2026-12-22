import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button, Card, Input, SegmentedTabs, SliderRow } from "../components/ui/primitives";
import { evalHost, type SequenceInfo } from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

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
  {
    name: "Vibrant",
    vals: { exposure: 0, contrast: 12, highlights: 4, shadows: 4, whites: 6, blacks: -6, saturation: 112, vibrance: 24, temperature: 0, tint: 0 },
  },
  {
    name: "Gaming Pop",
    vals: { exposure: 0.1, contrast: 18, highlights: 6, shadows: 8, whites: 8, blacks: -8, saturation: 118, vibrance: 28, temperature: 2, tint: 0 },
  },
  {
    name: "Clean",
    vals: { exposure: 0.15, contrast: 6, highlights: -4, shadows: 6, whites: 2, blacks: -2, saturation: 102, vibrance: 8, temperature: 0, tint: 0 },
  },
  {
    name: "Filmic",
    vals: { exposure: 0, contrast: 10, highlights: -14, shadows: 8, whites: -6, blacks: -4, saturation: 94, vibrance: 10, temperature: 4, tint: 0 },
  },
  {
    name: "Warm",
    vals: { exposure: 0.05, contrast: 8, highlights: 0, shadows: 4, whites: 2, blacks: -4, saturation: 106, vibrance: 14, temperature: 16, tint: 2 },
  },
  {
    name: "Moody",
    vals: { exposure: -0.25, contrast: 16, highlights: -10, shadows: -6, whites: -4, blacks: -10, saturation: 84, vibrance: 6, temperature: -8, tint: 0 },
  },
];

export function ColorTool({ lang, seq }: { lang: Lang; seq: SequenceInfo | null }) {
  const [scope, setScope] = useState<"selected" | "in_out">("selected");
  const [vals, setVals] = useState<GradeState>(LOOKS[0].vals);
  const [lutPath, setLutPath] = useState("");
  const [status, setStatus] = useState("");

  function update<K extends keyof GradeState>(key: K, value: number) {
    setVals((prev) => ({ ...prev, [key]: value }));
  }

  async function applyGrade() {
    const spec: Record<string, unknown> = {
      values: { ...vals, lutPath: lutPath.trim() || undefined },
    };
    if (scope === "selected") {
      spec.selectedOnly = true;
    } else {
      spec.inSec = seq?.inPoint || 0;
      spec.outSec = seq?.outPoint && seq.outPoint > (seq?.inPoint || 0) ? seq.outPoint : seq?.duration || 99999;
      spec.trackIndex = 0;
    }
    const res = await evalHost("applyColorGrade", spec);
    setStatus(
      res.ok
        ? `Graded ${res.appliedCount} clip(s)`
        : res.error || "No target video clips found"
    );
  }

  return (
    <div className="space-y-3">
      <SegmentedTabs
        value={scope}
        onChange={setScope}
        options={[
          { value: "selected", label: tr(lang, "selected") },
          { value: "in_out", label: tr(lang, "inOut") },
        ]}
      />

      <div className="grid grid-cols-3 gap-1.5">
        {LOOKS.map((l) => (
          <Button key={l.name} size="sm" onClick={() => setVals(l.vals)}>
            {l.name}
          </Button>
        ))}
      </div>

      <Card className="p-3 space-y-2 max-h-[290px] overflow-y-auto">
        <SliderRow label="Exposure" value={vals.exposure} min={-2} max={2} step={0.05} onChange={(v) => update("exposure", v)} />
        <SliderRow label="Contrast" value={vals.contrast} min={-100} max={100} onChange={(v) => update("contrast", v)} />
        <SliderRow label="Highlights" value={vals.highlights} min={-100} max={100} onChange={(v) => update("highlights", v)} />
        <SliderRow label="Shadows" value={vals.shadows} min={-100} max={100} onChange={(v) => update("shadows", v)} />
        <SliderRow label="Whites" value={vals.whites} min={-100} max={100} onChange={(v) => update("whites", v)} />
        <SliderRow label="Blacks" value={vals.blacks} min={-100} max={100} onChange={(v) => update("blacks", v)} />
        <SliderRow label="Saturation" value={vals.saturation} min={0} max={200} onChange={(v) => update("saturation", v)} />
        <SliderRow label="Vibrance" value={vals.vibrance} min={-100} max={100} onChange={(v) => update("vibrance", v)} />
        <SliderRow label="Temperature" value={vals.temperature} min={-100} max={100} onChange={(v) => update("temperature", v)} />
        <SliderRow label="Tint" value={vals.tint} min={-100} max={100} onChange={(v) => update("tint", v)} />
      </Card>

      <Input
        value={lutPath}
        onChange={(e) => setLutPath(e.target.value)}
        placeholder="Optional .cube LUT path..."
        className="h-7 text-[11px]"
      />

      <Button variant="primary" className="w-full" onClick={applyGrade}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {tr(lang, "apply")}
      </Button>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
