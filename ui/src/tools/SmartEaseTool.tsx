import { useState } from "react";
import { Spline } from "lucide-react";
import { Button, Card, SegmentedTabs, Select, SliderRow } from "../components/ui/primitives";
import { evalHost, type SequenceInfo } from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

const ANIMS = [
  { id: "pop", label: "Pop" },
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "rise", label: "Rise" },
  { id: "zoom", label: "Zoom" },
  { id: "punch", label: "Punch" },
  { id: "ease_existing", label: "Ease Keys" },
];

export function SmartEaseTool({ lang }: { lang: Lang; seq: SequenceInfo | null }) {
  const [animation, setAnimation] = useState("pop");
  const [placement, setPlacement] = useState<"in" | "out" | "inout">("in");
  const [curve, setCurve] = useState("ease");
  const [duration, setDuration] = useState(0.45);
  const [intensity, setIntensity] = useState(1);
  const [status, setStatus] = useState("");

  async function handleApply() {
    const res = await evalHost("applySmartEase", {
      animation,
      placement,
      curve,
      duration,
      intensity,
      selectedOnly: true,
    });
    setStatus(
      res.ok
        ? `Applied "${animation}" to ${res.appliedCount} clip(s)`
        : res.error || "Select video clip(s) first"
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        {ANIMS.map((a) => (
          <Button
            key={a.id}
            variant={animation === a.id ? "primary" : "secondary"}
            onClick={() => setAnimation(a.id)}
          >
            {a.label}
          </Button>
        ))}
      </div>

      <SegmentedTabs
        value={placement}
        onChange={setPlacement}
        options={[
          { value: "in", label: "In" },
          { value: "out", label: "Out" },
          { value: "inout", label: "In + Out" },
        ]}
      />

      <Card className="p-3 space-y-2.5">
        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">Curve</label>
          <Select value={curve} onChange={(e) => setCurve(e.target.value)}>
            <option value="ease">Smooth Bezier</option>
            <option value="linear">Linear</option>
            <option value="hold">Hold</option>
          </Select>
        </div>
        <SliderRow label="Duration" value={duration} min={0.15} max={2} step={0.05} suffix=" s" onChange={setDuration} />
        <SliderRow label="Intensity" value={intensity} min={0.3} max={2.5} step={0.1} suffix="x" onChange={setIntensity} />
      </Card>

      <Button variant="primary" className="w-full" onClick={handleApply}>
        <Spline className="h-3.5 w-3.5" />
        {tr(lang, "applySelected")}
      </Button>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
