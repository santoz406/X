import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button, Card, Input, SegmentedTabs } from "../components/ui/primitives";
import { evalHost, nodeFs, type SequenceInfo } from "../lib/cep";
import {
  BUILTIN_PRESETS,
  discoverUserPrfpsets,
  loadUserJsonPresets,
  parsePrfpsetFile,
  saveUserJsonPreset,
  type XPreset,
} from "../lib/prfpset";
import { tr, type Lang } from "../lib/i18n";

export function PresetsTool({ lang }: { lang: Lang; seq: SequenceInfo | null }) {
  const [tab, setTab] = useState<"presets" | "effects">("presets");
  const [query, setQuery] = useState("");
  const [presets, setPresets] = useState<XPreset[]>(BUILTIN_PRESETS);
  const [effects, setEffects] = useState<string[]>([]);
  const [importPath, setImportPath] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    const user = loadUserJsonPresets();
    const prf = discoverUserPrfpsets();
    setPresets([...BUILTIN_PRESETS, ...user, ...prf]);
    evalHost<{ videoEffects?: string[]; audioEffects?: string[] }>("getInstalledEffects").then(
      (res) => {
        if (res.ok) {
          setEffects([...(res.videoEffects || []), ...(res.audioEffects || [])]);
        }
      }
    );
  }, []);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? presets.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description || "").toLowerCase().includes(q)
        )
      : presets;
  }, [presets, query]);

  const filteredEffects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? effects.filter((e) => e.toLowerCase().includes(q)) : effects;
    return list.slice(0, 80);
  }, [effects, query]);

  async function applyPreset(preset: XPreset) {
    const res = await evalHost("applyParsedPreset", { preset });
    setStatus(
      res.ok
        ? `Applied "${preset.name}" (${res.effectsApplied} effect(s))`
        : res.error || "Select a clip first"
    );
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
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "presets", label: `Presets (${presets.length})` },
          { value: "effects", label: `Effects (${effects.length})` },
        ]}
      />

      <div className="relative">
        <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === "presets" ? "Search presets..." : "Search installed effects..."}
          className="pl-8"
        />
      </div>

      <div className="flex gap-1.5">
        <Button
          size="sm"
          className="flex-1"
          onClick={async () => {
            const res = await evalHost("smartPasteAttributes");
            setStatus(res.ok ? `Copied FX to ${res.targetCount} clip(s)` : res.error || "Select 2+ clips");
          }}
        >
          Smart Paste
        </Button>
        <Button
          size="sm"
          className="flex-1"
          onClick={async () => {
            const res = await evalHost("autoOrganizeBins");
            setStatus(res.ok ? `Organized ${res.movedItems} item(s)` : res.error || "Organize failed");
          }}
        >
          Organize Bins
        </Button>
      </div>

      {tab === "presets" && (
        <div className="flex gap-1.5">
          <Input
            value={importPath}
            onChange={(e) => setImportPath(e.target.value)}
            placeholder="Path to .prfpset or .json..."
            className="h-7 text-[11px]"
          />
          <Button size="sm" onClick={handleImportFile}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
        {tab === "presets"
          ? filteredPresets.map((p) => (
              <Card
                key={p.id}
                className="flex items-center justify-between gap-2 px-2.5 py-2 hover:border-border-strong transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-ink truncate">{p.name}</div>
                  {p.description && (
                    <div className="text-[11px] text-muted truncate">{p.description}</div>
                  )}
                </div>
                <Button size="sm" onClick={() => applyPreset(p)}>
                  {tr(lang, "apply")}
                </Button>
              </Card>
            ))
          : filteredEffects.map((name) => (
              <Card
                key={name}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:border-border-strong transition-colors"
              >
                <span className="text-[12px] text-ink truncate">{name}</span>
                <Button size="sm" onClick={() => applyEffectName(name)}>
                  {tr(lang, "apply")}
                </Button>
              </Card>
            ))}
      </div>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
