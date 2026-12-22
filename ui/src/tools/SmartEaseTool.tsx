import { useState } from "react";
import { Spline } from "lucide-react";
import { SliderField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { evalHost, type SequenceInfo } from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

const ANIMS = [
  { id: "pop", label: "Pop" },
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "rise", label: "Rise" },
  { id: "zoom", label: "Zoom" },
  { id: "punch", label: "Punch" },
  { id: "ease_existing", label: "Ease keys" },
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
      res.ok ? `Applied "${animation}" to ${res.appliedCount} clip(s)` : res.error || "Select video clip(s) first"
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        {ANIMS.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant={animation === a.id ? "default" : "secondary"}
            className="h-8 text-[12px] shadow-none"
            onClick={() => setAnimation(a.id)}
          >
            {a.label}
          </Button>
        ))}
      </div>

      <Tabs value={placement} onValueChange={(v) => setPlacement(v as typeof placement)}>
        <TabsList className="grid w-full grid-cols-3 h-7 p-0.5">
          <TabsTrigger value="in" className="h-6 text-[11px]">In</TabsTrigger>
          <TabsTrigger value="out" className="h-6 text-[11px]">Out</TabsTrigger>
          <TabsTrigger value="inout" className="h-6 text-[11px]">In + Out</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="p-3 space-y-3 shadow-none">
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">Curve</Label>
          <Select value={curve} onValueChange={setCurve}>
            <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ease">Smooth Bezier</SelectItem>
              <SelectItem value="linear">Linear</SelectItem>
              <SelectItem value="hold">Hold</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <SliderField label="Duration" value={duration} min={0.15} max={2} step={0.05} suffix=" s" onChange={setDuration} />
        <SliderField label="Intensity" value={intensity} min={0.3} max={2.5} step={0.1} suffix="x" onChange={setIntensity} />
      </Card>

      <Button className="w-full h-8 shadow-none" onClick={handleApply}>
        <Spline className="size-3.5" strokeWidth={1.6} />
        {tr(lang, "applySelected")}
      </Button>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
