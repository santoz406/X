import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { evalHost, nodeFs, type SequenceInfo } from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";
import {
  BUILTIN_PRESETS,
  discoverUserPrfpsets,
  loadUserJsonPresets,
  parsePrfpsetFile,
  saveUserJsonPreset,
  type XPreset,
} from "@/lib/prfpset";

export function PresetsTool({ lang }: { lang: Lang; seq: SequenceInfo | null }) {
  const [tab, setTab] = useState<"presets" | "effects">("presets");
  const [query, setQuery] = useState("");
  const [presets, setPresets] = useState<XPreset[]>(BUILTIN_PRESETS);
  const [effects, setEffects] = useState<string[]>([]);
  const [importPath, setImportPath] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    setPresets([...BUILTIN_PRESETS, ...loadUserJsonPresets(), ...discoverUserPrfpsets()]);
    evalHost<{ videoEffects?: string[]; audioEffects?: string[] }>("getInstalledEffects").then((res) => {
      if (res.ok) setEffects([...(res.videoEffects || []), ...(res.audioEffects || [])]);
    });
  }, []);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? presets.filter((p) => p.name.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q))
      : presets;
  }, [presets, query]);

  const filteredEffects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? effects.filter((e) => e.toLowerCase().includes(q)) : effects).slice(0, 80);
  }, [effects, query]);

  async function applyPreset(preset: XPreset) {
    const res = await evalHost("applyParsedPreset", { preset });
    setStatus(res.ok ? `Applied "${preset.name}" (${res.effectsApplied} effect(s))` : res.error || "Select a clip first");
  }

  async function applyEffectName(name: string) {
    const res = await evalHost("applyEffect", { effectName: name, selectedOnly: true });
    setStatus(res.ok ? `Applied "${name}"` : res.error || "Select a clip first");
  }

  function handleImportFile() {
    const clean = importPath.trim().replace(/^"|"$/g, "");
    if (!clean || !nodeFs || !nodeFs.existsSync(clean)) {
      setStatus("File not found.");
      return;
    }
    if (clean.toLowerCase().endsWith(".prfpset")) {
      const parsed = parsePrfpsetFile(clean);
      setPresets((prev) => [...prev, ...parsed]);
      setStatus(`Imported ${parsed.length} preset(s) from .prfpset`);
    } else if (clean.toLowerCase().endsWith(".json")) {
      const raw = JSON.parse(nodeFs.readFileSync(clean, "utf8"));
      saveUserJsonPreset(raw);
      setPresets((prev) => [...prev, raw]);
      setStatus(`Imported "${raw.name}"`);
    }
    setImportPath("");
  }

  return (
    <div className="space-y-3">
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
          <TabsTrigger value="presets" className="h-6 text-[11px] tabular-nums">Presets ({presets.length})</TabsTrigger>
          <TabsTrigger value="effects" className="h-6 text-[11px] tabular-nums">Effects ({effects.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="relative">
        <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground pointer-events-none" strokeWidth={1.6} />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === "presets" ? "Search presets..." : "Search installed effects..."}
          className="h-8 pl-8 text-[12px] shadow-none"
        />
      </div>

      <div className="flex gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          className="flex-1 h-7 text-[11px] shadow-none"
          onClick={async () => {
            const res = await evalHost("smartPasteAttributes");
            setStatus(res.ok ? `Copied FX to ${res.targetCount} clip(s)` : res.error || "Select 2+ clips");
          }}
        >
          Smart paste
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="flex-1 h-7 text-[11px] shadow-none"
          onClick={async () => {
            const res = await evalHost("autoOrganizeBins");
            setStatus(res.ok ? `Organized ${res.movedItems} item(s)` : res.error || "Organize failed");
          }}
        >
          Organize bins
        </Button>
      </div>

      {tab === "presets" && (
        <div className="flex gap-1.5">
          <Input
            value={importPath}
            onChange={(e) => setImportPath(e.target.value)}
            placeholder="Path to .prfpset or .json..."
            className="h-7 text-[11px] shadow-none"
          />
          <Button size="icon" variant="secondary" className="h-7 w-7 shrink-0 shadow-none" onClick={handleImportFile}>
            <Plus className="size-3.5" strokeWidth={1.6} />
          </Button>
        </div>
      )}

      <ScrollArea className="h-[310px] pr-1">
        <div className="space-y-1.5">
          {tab === "presets"
            ? filteredPresets.map((p) => (
                <Card key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-2 shadow-none">
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-foreground truncate">{p.name}</div>
                    {p.description && <div className="text-[11px] text-muted-foreground truncate">{p.description}</div>}
                  </div>
                  <Button size="sm" variant="secondary" className="h-7 text-[11px] shrink-0 shadow-none" onClick={() => applyPreset(p)}>
                    {tr(lang, "apply")}
                  </Button>
                </Card>
              ))
            : filteredEffects.map((name) => (
                <Card key={name} className="flex items-center justify-between gap-2 px-2.5 py-1.5 shadow-none">
                  <span className="text-[12px] text-foreground truncate">{name}</span>
                  <Button size="sm" variant="secondary" className="h-6 px-2 text-[11px] shrink-0 shadow-none" onClick={() => applyEffectName(name)}>
                    {tr(lang, "apply")}
                  </Button>
                </Card>
              ))}
        </div>
      </ScrollArea>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
