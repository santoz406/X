import { useState } from "react";
import { Plus, Trash2, ZoomIn } from "lucide-react";
import { SliderField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { evalHost, fmtTime, type SequenceInfo } from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

interface ZoomMoment {
  time: number;
  duration: number;
  zoomAmount: number;
  easeSec: number;
  x: number;
  y: number;
}

export function AutoZoomTool({ lang, seq }: { lang: Lang; seq: SequenceInfo | null }) {
  const [trackIndex, setTrackIndex] = useState(0);
  const [zoomAmount, setZoomAmount] = useState(120);
  const [duration, setDuration] = useState(4);
  const [easeSec, setEaseSec] = useState(0.45);
  const [targetX, setTargetX] = useState(50);
  const [targetY, setTargetY] = useState(50);
  const [style, setStyle] = useState<"ease" | "jump">("ease");
  const [moments, setMoments] = useState<ZoomMoment[]>([]);
  const [status, setStatus] = useState("");

  async function addAtPlayhead() {
    const info = await evalHost<SequenceInfo>("getActiveSequence");
    const t = info.ok ? info.playhead || 0 : 0;
    setMoments((prev) =>
      [...prev, { time: t, duration, zoomAmount, easeSec, x: targetX, y: targetY }].sort((a, b) => a.time - b.time)
    );
  }

  function generateIntervals() {
    const start = seq?.inPoint && seq.outPoint && seq.outPoint > seq.inPoint ? seq.inPoint : 0;
    const end = seq?.inPoint && seq.outPoint && seq.outPoint > seq.inPoint ? seq.outPoint : seq?.duration || 60;
    const out: ZoomMoment[] = [];
    for (let t = start + 6; t < end - 6; t += 18) {
      out.push({ time: Math.round(t * 100) / 100, duration, zoomAmount, easeSec, x: targetX, y: targetY });
    }
    setMoments(out);
  }

  async function applyZooms() {
    if (!moments.length) return;
    const res = await evalHost("applyAutoZoom", { trackIndex, style, moments });
    setStatus(
      res.ok ? `Placed ${res.zoomsPlaced} zoom(s) on V${trackIndex + 1} (upper tracks locked)` : res.error || "Auto zoom failed"
    );
  }

  const videoTracks = Math.max(1, seq?.videoTrackCount || 3);

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-3 shadow-none">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">Target track</Label>
            <Select value={String(trackIndex)} onValueChange={(v) => setTrackIndex(parseInt(v, 10))}>
              <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: videoTracks }).map((_, idx) => (
                  <SelectItem key={idx} value={String(idx)}>
                    V{idx + 1} {idx === 0 ? "(base)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">Style</Label>
            <Select value={style} onValueChange={(v) => setStyle(v as "ease" | "jump")}>
              <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ease">Smooth ease</SelectItem>
                <SelectItem value="jump">Jump cut</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <SliderField label="Scale" value={zoomAmount} min={105} max={180} suffix="%" onChange={setZoomAmount} />
        <SliderField label="Hold duration" value={duration} min={1} max={15} step={0.5} suffix=" s" onChange={setDuration} />
        <SliderField label="Ease speed" value={easeSec} min={0.1} max={1.2} step={0.05} suffix=" s" onChange={setEaseSec} />
        <div className="grid grid-cols-2 gap-3">
          <SliderField label="Target X" value={targetX} min={0} max={100} suffix="%" onChange={setTargetX} />
          <SliderField label="Target Y" value={targetY} min={0} max={100} suffix="%" onChange={setTargetY} />
        </div>
      </Card>

      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={addAtPlayhead} className="flex-1 h-8 shadow-none">
          <Plus className="size-3.5" strokeWidth={1.6} />
          Playhead
        </Button>
        <Button variant="secondary" size="sm" onClick={generateIntervals} className="flex-1 h-8 shadow-none">
          Auto pace
        </Button>
      </div>

      {moments.length > 0 && (
        <Card className="shadow-none">
          <ScrollArea className="h-32 p-2">
            <div className="space-y-1">
              {moments.map((m, idx) => (
                <div key={idx} className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-foreground">
                    {fmtTime(m.time)} · {m.zoomAmount}% · {m.duration}s
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    onClick={() => setMoments((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3" strokeWidth={1.6} />
                  </Button>
                </div>
              ))}
            </div>
          </ScrollArea>
        </Card>
      )}

      <Button className="w-full h-8 shadow-none" onClick={applyZooms} disabled={!moments.length}>
        <ZoomIn className="size-3.5" strokeWidth={1.6} />
        {tr(lang, "apply")} ({moments.length})
      </Button>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
