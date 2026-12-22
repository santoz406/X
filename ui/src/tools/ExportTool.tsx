import { useState } from "react";
import { Copy, Download, Save } from "lucide-react";
import { Button, Card, Input, SegmentedTabs } from "../components/ui/primitives";
import { evalHost, nodePath, type SequenceInfo } from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

export function ExportTool({ lang, seq }: { lang: Lang; seq: SequenceInfo | null }) {
  const [scope, setScope] = useState<"in_out" | "sequence">("in_out");
  const [outPath, setOutPath] = useState("");
  const [eprPath, setEprPath] = useState("");
  const [chapters, setChapters] = useState("");
  const [status, setStatus] = useState("");

  async function backupSequence() {
    const res = await evalHost("duplicateSequence", {
      newName: `${seq?.name || "Sequence"} - Backup`,
      backupBinName: "X-Backups",
    });
    setStatus(res.ok ? `Backup created: "${res.name}" in X-Backups` : res.error || "Backup failed");
  }

  async function loadChapters() {
    const res = await evalHost<{ chaptersText?: string }>("manageMarkers", { action: "list" });
    if (!res.ok) {
      setStatus(res.error || "Could not read markers");
      return;
    }
    const text = res.chaptersText || "";
    setChapters(text);
    setStatus(text ? "Chapters loaded from markers." : "No markers found on sequence.");
  }

  function copyChapters() {
    navigator.clipboard?.writeText(chapters);
    setStatus("Chapters copied to clipboard.");
  }

  async function triggerExport(useAME: boolean) {
    if (!outPath.trim() || !eprPath.trim()) {
      setStatus("Enter both output file path (.mp4) and preset (.epr) path.");
      return;
    }
    const res = await evalHost("exportSequence", {
      outPath: outPath.trim(),
      eprPath: eprPath.trim(),
      scopeMode: scope,
      useAME,
    });
    setStatus(res.ok ? `Export started (${res.mode})` : res.error || "Export failed");
  }

  return (
    <div className="space-y-3">
      <Button className="w-full" onClick={backupSequence}>
        <Save className="h-3.5 w-3.5" />
        Duplicate Sequence Backup
      </Button>

      <Card className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-ink-2">YouTube Chapters</span>
          <div className="flex gap-1">
            <Button size="sm" onClick={loadChapters}>Refresh</Button>
            <Button size="sm" onClick={copyChapters} disabled={!chapters}>
              <Copy className="h-3 w-3" />
            </Button>
          </div>
        </div>
        {chapters && (
          <pre className="rounded-[4px] bg-input border border-border p-2 text-[11px] text-ink tabular-nums whitespace-pre-wrap max-h-32 overflow-y-auto">
            {chapters}
          </pre>
        )}
      </Card>

      <Card className="p-3 space-y-2.5">
        <SegmentedTabs
          value={scope}
          onChange={setScope}
          options={[
            { value: "in_out", label: tr(lang, "inOut") },
            { value: "sequence", label: tr(lang, "sequence") },
          ]}
        />
        <Input
          value={outPath}
          onChange={(e) => setOutPath(e.target.value)}
          placeholder={nodePath ? "C:\\Exports\\output.mp4" : "Output .mp4 path"}
          className="h-7 text-[11px]"
        />
        <Input
          value={eprPath}
          onChange={(e) => setEprPath(e.target.value)}
          placeholder="Export preset (.epr) path"
          className="h-7 text-[11px]"
        />
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" onClick={() => triggerExport(false)}>
            <Download className="h-3.5 w-3.5" />
            Direct
          </Button>
          <Button className="flex-1" onClick={() => triggerExport(true)}>
            Media Encoder
          </Button>
        </div>
      </Card>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
