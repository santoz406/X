import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AudioLines,
  Captions,
  Download,
  Layers,
  LayoutGrid,
  Scissors,
  Search,
  SlidersHorizontal,
  Spline,
  Terminal,
  ZoomIn,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { tr, type Lang } from "@/lib/i18n";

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
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const items: Array<{ id: ToolId; title: string; desc: string; icon: typeof Scissors; cat: Cat }> = [
    { id: "autocut", title: tr(lang, "autoCut"), desc: tr(lang, "autoCutDesc"), icon: Scissors, cat: "cut" },
    { id: "captions", title: tr(lang, "captions"), desc: tr(lang, "captionsDesc"), icon: Captions, cat: "text" },
    { id: "presets", title: tr(lang, "presets"), desc: tr(lang, "presetsDesc"), icon: Layers, cat: "motion" },
    { id: "autozoom", title: tr(lang, "autoZoom"), desc: tr(lang, "autoZoomDesc"), icon: ZoomIn, cat: "motion" },
    { id: "smartease", title: tr(lang, "smartEase"), desc: tr(lang, "smartEaseDesc"), icon: Spline, cat: "motion" },
    { id: "color", title: tr(lang, "color"), desc: tr(lang, "colorDesc"), icon: SlidersHorizontal, cat: "color" },
    { id: "audiosfx", title: tr(lang, "audioSfx"), desc: tr(lang, "audioSfxDesc"), icon: AudioLines, cat: "audio" },
    { id: "graphics", title: tr(lang, "layout"), desc: tr(lang, "layoutDesc"), icon: LayoutGrid, cat: "motion" },
    { id: "audit", title: tr(lang, "audit"), desc: tr(lang, "auditDesc"), icon: Activity, cat: "sys" },
    { id: "export", title: tr(lang, "export"), desc: tr(lang, "exportDesc"), icon: Download, cat: "sys" },
    { id: "assistant", title: tr(lang, "assistant"), desc: tr(lang, "assistantDesc"), icon: Terminal, cat: "sys" },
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
        <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground pointer-events-none" strokeWidth={1.6} />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr(lang, "searchPlaceholder")}
          className="h-8 pl-8 pr-12 text-[12px] bg-secondary/60 border-border shadow-none"
        />
        <kbd className="pointer-events-none absolute right-2 top-1.5 inline-flex h-5 select-none items-center rounded-[4px] border border-border bg-background px-1.5 text-[10px] font-medium text-muted-foreground">
          Ctrl K
        </kbd>
      </div>

      {q ? (
        <Command className="rounded-md border border-border bg-card">
          <CommandList>
            <CommandEmpty className="py-4 text-center text-[11px] text-muted-foreground">
              No matching tool
            </CommandEmpty>
            <CommandGroup>
              {filtered.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem
                    key={item.id}
                    value={`${item.title} ${item.desc}`}
                    onSelect={() => onSelect(item.id)}
                    className="flex items-center gap-2.5 px-2.5 py-2 cursor-pointer"
                  >
                    <Icon className="size-4 text-muted-foreground shrink-0" strokeWidth={1.6} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-foreground truncate">{item.title}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{item.desc}</div>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      ) : (
        <>
          <Tabs value={cat} onValueChange={(v) => setCat(v as Cat)}>
            <TabsList className="w-full justify-start h-7 bg-secondary/70 p-0.5 overflow-x-auto">
              {[
                { id: "all", label: "All" },
                { id: "cut", label: "Cut" },
                { id: "text", label: "Text" },
                { id: "motion", label: "Motion" },
                { id: "color", label: "Color" },
                { id: "audio", label: "Audio" },
                { id: "sys", label: "System" },
              ].map((c) => (
                <TabsTrigger key={c.id} value={c.id} className="h-6 px-2 text-[11px] font-medium shrink-0">
                  {c.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-2 gap-2">
            {filtered.map((item) => {
              const Icon = item.icon;
              return (
                <Card
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(item.id);
                    }
                  }}
                  className="group flex flex-col items-start gap-2 p-2.5 shadow-none cursor-pointer transition-colors hover:bg-accent hover:border-ring/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <Icon
                    className="size-4 text-muted-foreground group-hover:text-foreground transition-colors"
                    strokeWidth={1.6}
                  />
                  <div className="min-w-0 w-full space-y-0.5">
                    <div className="text-[12px] font-medium text-foreground truncate leading-tight">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate leading-tight">
                      {item.desc}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
