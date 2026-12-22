import { useState } from "react";
import { Copy, Send } from "lucide-react";
import { Button, Card, Input } from "../components/ui/primitives";
import { askAi } from "../lib/ai-client";
import { evalHost, loadConfig } from "../lib/cep";
import type { Lang } from "../lib/i18n";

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
  const jsonSnippet = JSON.stringify(
    {
      mcpServers: {
        x: { command: "node", args: [mcpServerPath] },
      },
    },
    null,
    2
  );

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
        "You are a concise Adobe Premiere Pro assistant. Given the active sequence metadata, return practical edit advice or exact JSON actions. Keep responses brief and direct.",
        `Sequence: ${JSON.stringify(seq)}\n\nRequest: ${prompt}`
      );
      setReply(res.ok ? res.text : res.error || "AI request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-ink">Local MCP Bridge</span>
          <span className="flex items-center gap-1.5 text-[11px] text-ink-2 tabular-nums">
            <span className={`h-2 w-2 rounded-full ${bridgeOnline ? "bg-ok" : "bg-muted"}`} />
            {bridgeMsg || (bridgeOnline ? "Live" : "Offline")}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" onClick={() => copy(claudeCmd, "Claude Code CLI")}>
            <Copy className="h-3 w-3" />
            Claude Code
          </Button>
          <Button size="sm" onClick={() => copy(jsonSnippet, "MCP JSON")}>
            <Copy className="h-3 w-3" />
            Antigravity / Codex
          </Button>
        </div>
      </Card>

      <Card className="p-3 space-y-2">
        <div className="text-[11px] text-ink-2">Local / BYOK Prompt</div>
        <div className="flex gap-1.5">
          <Input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about your edit..."
            onKeyDown={(e) => e.key === "Enter" && runPrompt()}
          />
          <Button variant="primary" size="icon" onClick={runPrompt} disabled={busy}>
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
        {reply && (
          <div className="rounded-[4px] bg-input border border-border p-2 text-[11px] text-ink whitespace-pre-wrap max-h-48 overflow-y-auto">
            {reply}
          </div>
        )}
      </Card>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
