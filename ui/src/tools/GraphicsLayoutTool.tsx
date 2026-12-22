import { useState } from "react";
import { LayoutGrid, Layers } from "lucide-react";
import { Button, Card, Input, SegmentedTabs, Select, SliderRow } from "../components/ui/primitives";
import { evalHost, getEngineDir, getTmpDir, loadConfig, nodePath, runProcess } from "../lib/cep";
import type { Lang } from "../lib/i18n";

const LAYOUTS = [
  { id: "pip_tl", label: "PiP TL" },
  { id: "pip_tr", label: "PiP TR" },
  { id: "pip_bl", label: "PiP BL" },
  { id: "pip_br", label: "PiP BR" },
  { id: "split_lr", label: "Split L/R" },
  { id: "split_tb", label: "Split T/B" },
  { id: "grid_2x2", label: "Grid 2x2" },
  { id: "vertical_9_16", label: "9:16" },
  { id: "reset", label: "Reset" },
];

export function GraphicsLayoutTool({ lang }: { lang: Lang }) {
  const [tab, setTab] = useState<"grid" | "graphics">("grid");
  const [sizePct, setSizePct] = useState(28);
  const [marginPct, setMarginPct] = useState(3);
  const [platform, setPlatform] = useState("tiktok");
  const [title, setTitle] = useState("Key Point");
  const [subtitle, setSubtitle] = useState("Subscribe for more tutorials");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function applyLayout(layout: string) {
    const res = await evalHost("applySmartGrid", {
      layout,
      sizePercent: sizePct,
      marginPercent: marginPct,
      selectedOnly: true,
    });
    setStatus(res.ok ? `Applied "${layout}" to ${res.appliedCount} clip(s)` : res.error || "Select clip(s) first");
  }

  async function genGraphic(kind: "safe-zone" | "lower-third") {
    if (!nodePath) {
      setStatus("Open inside Adobe Premiere Pro.");
      return;
    }
    setBusy(true);
    try {
      const cfg = loadConfig();
      const outPath = nodePath.join(getTmpDir(), `x_${kind}_${Date.now()}.png`);
      const script = nodePath.join(getEngineDir(), "render_graphics.py");
      const args = [script, kind, "--out", outPath];
      if (kind === "safe-zone") args.push("--platform", platform);
      else args.push("--title", title, "--subtitle", subtitle);
      const run = await runProcess(cfg.pythonPath || "python", args);
      if (run.code !== 0) {
        setStatus(run.stderr || "Graphic render failed");
        return;
      }
      const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
      if (!data.ok || !data.path) {
        setStatus(data.error || "Render error");
        return;
      }
      const imp = await evalHost("placeImageOrGraphic", { filePath: data.path });
      setStatus(imp.ok ? `Placed ${kind} on V${(imp.trackIndex || 0) + 1}` : imp.error || "Place failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "grid", label: "Smart Grid" },
          { value: "graphics", label: "Safe Zones & Cards" },
        ]}
      />

      {tab === "grid" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {LAYOUTS.map((l) => (
              <Button key={l.id} size="sm" onClick={() => applyLayout(l.id)}>
                <LayoutGrid className="h-3 w-3" />
                {l.label}
              </Button>
            ))}
          </div>
          <Card className="p-3 space-y-2.5">
            <SliderRow label="PiP size" value={sizePct} min={12} max={50} suffix="%" onChange={setSizePct} />
            <SliderRow label="Margin" value={marginPct} min={0} max={12} suffix="%" onChange={setMarginPct} />
          </Card>
        </div>
      ) : (
        <div className="space-y-3">
          <Card className="p-3 space-y-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-ink-2">Safe Zone Platform</label>
              <Select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                <option value="tiktok">TikTok (9:16)</option>
                <option value="reels">Instagram Reels (9:16)</option>
                <option value="shorts">YouTube Shorts (9:16)</option>
                <option value="youtube_16_9">YouTube (16:9 Action/Title)</option>
              </Select>
            </div>
            <Button className="w-full" disabled={busy} onClick={() => genGraphic("safe-zone")}>
              <Layers className="h-3.5 w-3.5" />
              {lang === "pt" ? "Colocar guia Safe Zone" : "Place Safe Zone Overlay"}
            </Button>
          </Card>

          <Card className="p-3 space-y-2">
            <div className="text-[11px] text-ink-2">Lower Third Card (Transparent PNG)</div>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title..." className="h-7 text-[11px]" />
            <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Subtitle..." className="h-7 text-[11px]" />
            <Button variant="primary" className="w-full" disabled={busy} onClick={() => genGraphic("lower-third")}>
              {lang === "pt" ? "Gerar e colocar Lower Third" : "Generate & Place Lower Third"}
            </Button>
          </Card>
        </div>
      )}

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
