import {
  Scissors,
  Captions,
  Layers,
  ZoomIn,
  Spline,
  SlidersHorizontal,
  AudioLines,
  Download,
  Terminal,
  Search,
  LayoutGrid,
  Activity,
} from "lucide-react";
import { useState } from "react";
import { Input } from "../components/ui/primitives";
import { tr, type Lang } from "../lib/i18n";

export type ToolId =
  | "home"
  | "autocut"
  | "captions"
  | "presets"
  | "autozoom"
  | "smartease"
  | "color"
  | "audiosfx"
  | "graphics"
  | "audit"
  | "export"
  | "assistant"
  | "settings";

type Cat = "all" | "cut" | "text" | "motion" | "color" | "audio" | "sys";

export function HomeGrid({
  lang,
  onSelect,
}: {
  lang: Lang;
  onSelect: (id: ToolId) => void;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<Cat>("all");

  const items: Array<{ id: ToolId; title: string; desc: string; icon: typeof Scissors; cat: Cat }> = [
    { id: "autocut", title: tr(lang, "autoCut"), desc: tr(lang, "autoCutDesc"), icon: Scissors, cat: "cut" },
    { id: "captions", title: tr(lang, "captions"), desc: tr(lang, "captionsDesc"), icon: Captions, cat: "text" },
    { id: "presets", title: tr(lang, "presets"), desc: tr(lang, "presetsDesc"), icon: Layers, cat: "motion" },
    { id: "autozoom", title: tr(lang, "autoZoom"), desc: tr(lang, "autoZoomDesc"), icon: ZoomIn, cat: "motion" },
    { id: "smartease", title: tr(lang, "smartEase"), desc: tr(lang, "smartEaseDesc"), icon: Spline, cat: "motion" },
    { id: "color", title: tr(lang, "color"), desc: tr(lang, "colorDesc"), icon: SlidersHorizontal, cat: "color" },
    { id: "audiosfx", title: tr(lang, "audioSfx"), desc: tr(lang, "audioSfxDesc"), icon: AudioLines, cat: "audio" },
    {
      id: "graphics",
      title: lang === "pt" ? "Layout & Safe Zones" : "Layout & Graphics",
      desc: lang === "pt" ? "PiP, grids, overlays, titles" : "PiP, grid, safe zones, titles",
      icon: LayoutGrid,
      cat: "motion",
    },
    {
      id: "audit",
      title: lang === "pt" ? "Auditoria & Score" : "Quality & Audit",
      desc: lang === "pt" ? "Benchmark 0-100% e diagnostico" : "0-100% benchmark & diagnostics",
      icon: Activity,
      cat: "sys",
    },
    { id: "export", title: tr(lang, "export"), desc: tr(lang, "exportDesc"), icon: Download, cat: "sys" },
    { id: "assistant", title: tr(lang, "assistant"), desc: tr(lang, "assistantDesc"), icon: Terminal, cat: "sys" },
  ];

  const cats: Array<{ id: Cat; label: string }> = [
    { id: "all", label: "All" },
    { id: "cut", label: "Cut" },
    { id: "text", label: "Text" },
    { id: "motion", label: "Motion" },
    { id: "color", label: "Color" },
    { id: "audio", label: "Audio" },
    { id: "sys", label: "System" },
  ];

  const q = query.trim().toLowerCase();
  const filtered = items.filter((it) => {
    const matchCat = cat === "all" || it.cat === cat;
    const matchQ = !q || it.title.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr(lang, "searchPlaceholder")}
          className="pl-8"
        />
      </div>

      <div className="flex gap-1 overflow-x-auto pb-0.5">
        {cats.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`h-6 px-2 rounded-[4px] border text-[11px] shrink-0 transition-colors ${
              cat === c.id
                ? "bg-hover border-border-strong text-ink"
                : "bg-input border-border text-muted hover:text-ink-2"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {filtered.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="group flex flex-col items-start gap-1.5 rounded-[6px] bg-card border border-border p-3 text-left transition-colors hover:bg-hover hover:border-border-strong focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent active:scale-[0.98]"
            >
              <Icon className="h-4 w-4 text-ink-2 group-hover:text-ink transition-colors" strokeWidth={1.75} />
              <div className="min-w-0 w-full">
                <div className="text-[12px] font-medium text-ink truncate">{item.title}</div>
                <div className="text-[11px] text-muted truncate">{item.desc}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
