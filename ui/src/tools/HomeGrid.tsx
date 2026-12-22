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
  | "export"
  | "assistant"
  | "settings";

export function HomeGrid({
  lang,
  onSelect,
}: {
  lang: Lang;
  onSelect: (id: ToolId) => void;
}) {
  const [query, setQuery] = useState("");

  const items: Array<{ id: ToolId; title: string; desc: string; icon: typeof Scissors }> = [
    { id: "autocut", title: tr(lang, "autoCut"), desc: tr(lang, "autoCutDesc"), icon: Scissors },
    { id: "captions", title: tr(lang, "captions"), desc: tr(lang, "captionsDesc"), icon: Captions },
    { id: "presets", title: tr(lang, "presets"), desc: tr(lang, "presetsDesc"), icon: Layers },
    { id: "autozoom", title: tr(lang, "autoZoom"), desc: tr(lang, "autoZoomDesc"), icon: ZoomIn },
    { id: "smartease", title: tr(lang, "smartEase"), desc: tr(lang, "smartEaseDesc"), icon: Spline },
    { id: "color", title: tr(lang, "color"), desc: tr(lang, "colorDesc"), icon: SlidersHorizontal },
    { id: "audiosfx", title: tr(lang, "audioSfx"), desc: tr(lang, "audioSfxDesc"), icon: AudioLines },
    { id: "export", title: tr(lang, "export"), desc: tr(lang, "exportDesc"), icon: Download },
    { id: "assistant", title: tr(lang, "assistant"), desc: tr(lang, "assistantDesc"), icon: Terminal },
  ];

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (it) => it.title.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q)
      )
    : items;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr(lang, "searchPlaceholder")}
          className="pl-8"
        />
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
