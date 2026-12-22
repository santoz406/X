import { useState } from "react";
import { Plus, Trash2, ZoomIn } from "lucide-react";
import { Button, Card, Select, SliderRow } from "../components/ui/primitives";
import { evalHost, fmtTime, type SequenceInfo } from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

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
      [...prev, { time: t, duration, zoomAmount, easeSec, x: targetX, y: targetY }].sort(
        (a, b) => a.time - b.time
      )
    );
  }

  function generateIntervals() {
    const start = seq?.inPoint && seq.outPoint && seq.outPoint > seq.inPoint ? seq.inPoint : 0;
    const end =
      seq?.inPoint && seq.outPoint && seq.outPoint > seq.inPoint
        ? seq.outPoint
        : seq?.duration || 60;
    const step = 18;
    const out: ZoomMoment[] = [];
    for (let t = start + 6; t < end - 6; t += step) {
      out.push({
        time: Math.round(t * 100) / 100,
        duration,
        zoomAmount,
        easeSec,
        x: targetX,
        y: targetY,
      });
    }
    setMoments(out);
  }

  async function applyZooms() {
    if (!moments.length) {
      setStatus("Add at least one zoom moment.");
      return;
    }
    const res = await evalHost("applyAutoZoom", { trackIndex, style, moments });
    setStatus(
      res.ok
        ? `Placed ${res.zoomsPlaced} zoom(s) on V${trackIndex + 1} (upper tracks locked)`
        : res.error || "Auto zoom failed"
    );
  }

  const videoTracks = Math.max(1, seq?.videoTrackCount || 3);

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">Target Track</label>
            <Select
              value={String(trackIndex)}
              onChange={(e) => setTrackIndex(parseInt(e.target.value, 10))}
            >
              {Array.from({ length: videoTracks }).map((_, idx) => (
                <option key={idx} value={idx}>
                  V{idx + 1} {idx === 0 ? "(base / keep PiP locked)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">Style</label>
            <Select value={style} onChange={(e) => setStyle(e.target.value as "ease" | "jump")}>
              <option value="ease">Smooth ease</option>
              <option value="jump">Jump cut</option>
            </Select>
          </div>
        </div>

        <SliderRow label="Scale" value={zoomAmount} min={105} max={180} suffix="%" onChange={setZoomAmount} />
        <SliderRow label="Hold duration" value={duration} min={1} max={15} step={0.5} suffix=" s" onChange={setDuration} />
        <SliderRow label="Ease speed" value={easeSec} min={0.1} max={1.2} step={0.05} suffix=" s" onChange={setEaseSec} />
        <div className="grid grid-cols-2 gap-2">
          <SliderRow label="Target X" value={targetX} min={0} max={100} suffix="%" onChange={setTargetX} />
          <SliderRow label="Target Y" value={targetY} min={0} max={100} suffix="%" onChange={setTargetY} />
        </div>
      </Card>

      <div className="flex gap-2">
        <Button onClick={addAtPlayhead} className="flex-1">
          <Plus className="h-3.5 w-3.5" />
          Playhead
        </Button>
        <Button onClick={generateIntervals} className="flex-1">
          Auto Pace
        </Button>
      </div>

      {moments.length > 0 && (
        <Card className="p-2 max-h-36 overflow-y-auto space-y-1">
          {moments.map((m, idx) => (
            <div key={idx} className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-ink">
                {fmtTime(m.time)} · {m.zoomAmount}% · {m.duration}s
              </span>
              <button
                type="button"
                onClick={() => setMoments((prev) => prev.filter((_, i) => i !== idx))}
                className="text-muted hover:text-ink"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </Card>
      )}

      <Button variant="primary" className="w-full" onClick={applyZooms} disabled={!moments.length}>
        <ZoomIn className="h-3.5 w-3.5" />
        {tr(lang, "apply")} ({moments.length})
      </Button>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
