import { useState } from "react";
import { Layers, LayoutGrid } from "lucide-react";
import { SliderField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { evalHost, getEngineDir, getTmpDir, loadConfig, nodePath, runProcess } from "@/lib/cep";
import type { Lang } from "@/lib/i18n";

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
  const [title, setTitle] = useState("Key point");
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
      const args = [nodePath.join(getEngineDir(), "render_graphics.py"), kind, "--out", outPath];
      if (kind === "safe-zone") args.push("--platform", platform);
      else args.push("--title", title, "--subtitle", subtitle);
      const run = await runProcess(cfg.pythonPath || "python", args);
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
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
          <TabsTrigger value="grid" className="h-6 text-[11px]">Smart grid</TabsTrigger>
          <TabsTrigger value="graphics" className="h-6 text-[11px]">Safe zones & cards</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "grid" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {LAYOUTS.map((l) => (
              <Button key={l.id} size="sm" variant="secondary" className="h-8 text-[11px] shadow-none" onClick={() => applyLayout(l.id)}>
                <LayoutGrid className="size-3" strokeWidth={1.6} />
                {l.label}
              </Button>
            ))}
          </div>
          <Card className="p-3 space-y-3 shadow-none">
            <SliderField label="PiP size" value={sizePct} min={12} max={50} suffix="%" onChange={setSizePct} />
            <SliderField label="Margin" value={marginPct} min={0} max={12} suffix="%" onChange={setMarginPct} />
          </Card>
        </div>
      ) : (
        <div className="space-y-3">
          <Card className="p-3 space-y-2.5 shadow-none">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-normal">Safe zone platform</Label>
              <Select value={platform} onValueChange={setPlatform}>
                <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="tiktok">TikTok (9:16)</SelectItem>
                  <SelectItem value="reels">Instagram Reels (9:16)</SelectItem>
                  <SelectItem value="shorts">YouTube Shorts (9:16)</SelectItem>
                  <SelectItem value="youtube_16_9">YouTube (16:9)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button variant="secondary" size="sm" className="w-full h-8 shadow-none" disabled={busy} onClick={() => genGraphic("safe-zone")}>
              <Layers className="size-3.5" strokeWidth={1.6} />
              {lang === "pt" ? "Colocar guia safe zone" : "Place safe zone overlay"}
            </Button>
          </Card>

          <Card className="p-3 space-y-2 shadow-none">
            <Label className="text-[11px] text-muted-foreground font-normal">Lower third card</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title..." className="h-8 text-[12px] shadow-none" />
            <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Subtitle..." className="h-8 text-[12px] shadow-none" />
            <Button className="w-full h-8 shadow-none" disabled={busy} onClick={() => genGraphic("lower-third")}>
              {lang === "pt" ? "Gerar e colocar card" : "Generate & place card"}
            </Button>
          </Card>
        </div>
      )}

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
