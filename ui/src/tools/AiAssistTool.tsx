import { useState } from "react";
import { Copy, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { askAi } from "@/lib/ai-client";
import { evalHost, loadConfig } from "@/lib/cep";
import type { Lang } from "@/lib/i18n";

export function AiAssistTool({
  bridgeOnline,
  bridgeMsg,
}: {
  lang: Lang;
  bridgeOnline: boolean;
  bridgeMsg: string;
}) {
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const mcpServerPath = "C:/Projects/X/mcp-server/dist/index.js";
  const claudeCmd = `claude mcp add x -- node "${mcpServerPath}"`;
  const jsonSnippet = JSON.stringify({ mcpServers: { x: { command: "node", args: [mcpServerPath] } } }, null, 2);

  function copy(text: string, label: string) {
    navigator.clipboard?.writeText(text);
    setStatus(`Copied ${label}`);
  }

  async function runPrompt() {
    if (!prompt.trim()) return;
    setBusy(true);
    setReply("");
    try {
      const cfg = loadConfig();
      const seq = await evalHost("getActiveSequence");
      const res = await askAi(
        cfg,
        "You are a concise Adobe Premiere Pro assistant. Given the active sequence metadata, return practical edit advice or exact JSON actions.",
        `Sequence: ${JSON.stringify(seq)}\n\nRequest: ${prompt}`
      );
      setReply(res.ok ? res.text : res.error || "AI request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-2.5 shadow-none">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-foreground">Local MCP bridge</span>
          <Badge variant="secondary" className="gap-1.5 text-[10px] font-medium tabular-nums">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: bridgeOnline ? "var(--status-ok)" : "hsl(var(--muted-foreground))" }}
            />
            {bridgeMsg || (bridgeOnline ? "Live" : "Offline")}
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => copy(claudeCmd, "Claude Code CLI")}>
            <Copy className="size-3" strokeWidth={1.6} />
            Claude Code
          </Button>
          <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => copy(jsonSnippet, "MCP JSON")}>
            <Copy className="size-3" strokeWidth={1.6} />
            Antigravity / Codex
          </Button>
        </div>
      </Card>

      <Card className="p-3 space-y-2 shadow-none">
        <Label className="text-[11px] text-muted-foreground font-normal">Local / BYOK prompt</Label>
        <div className="flex gap-1.5">
          <Input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about your edit..."
            className="h-8 text-[12px] shadow-none"
            onKeyDown={(e) => e.key === "Enter" && runPrompt()}
          />
          <Button size="icon" className="h-8 w-8 shrink-0 shadow-none" onClick={runPrompt} disabled={busy}>
            <Send className="size-3.5" strokeWidth={1.6} />
          </Button>
        </div>
        {reply && (
          <ScrollArea className="h-44 rounded-sm bg-background border border-border p-2">
            <p className="text-[11px] text-foreground whitespace-pre-wrap leading-relaxed">{reply}</p>
          </ScrollArea>
        )}
      </Card>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
