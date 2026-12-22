import { useState } from "react";
import { Copy, Download, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { evalHost, nodePath, type SequenceInfo } from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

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
    setChapters(res.chaptersText || "");
    setStatus(res.chaptersText ? "Chapters loaded." : "No markers found.");
  }

  async function triggerExport(useAME: boolean) {
    if (!outPath.trim() || !eprPath.trim()) {
      setStatus("Enter both output (.mp4) and preset (.epr) paths.");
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
      <Button variant="secondary" size="sm" className="w-full h-8 shadow-none" onClick={backupSequence}>
        <Save className="size-3.5" strokeWidth={1.6} />
        Duplicate sequence backup
      </Button>

      <Card className="p-3 space-y-2 shadow-none">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">YouTube chapters</span>
          <div className="flex gap-1">
            <Button size="sm" variant="secondary" className="h-6 px-2 text-[11px] shadow-none" onClick={loadChapters}>Refresh</Button>
            <Button
              size="icon"
              variant="secondary"
              className="h-6 w-6 shadow-none"
              disabled={!chapters}
              onClick={() => {
                navigator.clipboard?.writeText(chapters);
                setStatus("Copied chapters.");
              }}
            >
              <Copy className="size-3" strokeWidth={1.6} />
            </Button>
          </div>
        </div>
        {chapters && (
          <ScrollArea className="h-28 rounded-sm bg-background border border-border p-2">
            <pre className="text-[11px] text-foreground tabular-nums whitespace-pre-wrap">{chapters}</pre>
          </ScrollArea>
        )}
      </Card>

      <Card className="p-3 space-y-2.5 shadow-none">
        <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
          <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
            <TabsTrigger value="in_out" className="h-6 text-[11px]">{tr(lang, "inOut")}</TabsTrigger>
            <TabsTrigger value="sequence" className="h-6 text-[11px]">{tr(lang, "sequence")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input value={outPath} onChange={(e) => setOutPath(e.target.value)} placeholder={nodePath ? "C:\\Exports\\output.mp4" : "Output .mp4 path"} className="h-7 text-[11px] shadow-none" />
        <Input value={eprPath} onChange={(e) => setEprPath(e.target.value)} placeholder="Export preset (.epr) path" className="h-7 text-[11px] shadow-none" />
        <div className="flex gap-2">
          <Button size="sm" className="flex-1 h-8 shadow-none" onClick={() => triggerExport(false)}>
            <Download className="size-3.5" strokeWidth={1.6} />
            Direct
          </Button>
          <Button size="sm" variant="secondary" className="flex-1 h-8 shadow-none" onClick={() => triggerExport(true)}>
            Media Encoder
          </Button>
        </div>
      </Card>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
