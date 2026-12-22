import { useState } from "react";
import { Button, Card, Input, SegmentedTabs, Select } from "../components/ui/primitives";
import { loadConfig, saveConfig, type XConfig } from "../lib/cep";
import type { Lang } from "../lib/i18n";

export function SettingsTool({
  lang,
  onLangChange,
  onRestartBridge,
}: {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onRestartBridge: (port: number) => void;
}) {
  const [cfg, setCfg] = useState<XConfig>(() => loadConfig());
  const [status, setStatus] = useState("");

  function update<K extends keyof XConfig>(k: K, v: XConfig[K]) {
    setCfg((prev) => ({ ...prev, [k]: v }));
  }

  function handleSave() {
    saveConfig(cfg);
    onLangChange(cfg.lang);
    onRestartBridge(cfg.bridgePort);
    setStatus(cfg.lang === "pt" ? "Definicoes guardadas." : "Settings saved.");
  }

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-2.5">
        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">Language</label>
          <SegmentedTabs
            value={cfg.lang}
            onChange={(v) => update("lang", v)}
            options={[
              { value: "en", label: "English" },
              { value: "pt", label: "Portugues" },
            ]}
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">MCP Bridge Port</label>
          <Input
            type="number"
            value={cfg.bridgePort}
            onChange={(e) => update("bridgePort", parseInt(e.target.value, 10) || 48910)}
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">Python Path</label>
          <Input value={cfg.pythonPath} onChange={(e) => update("pythonPath", e.target.value)} />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">FFmpeg Path</label>
          <Input value={cfg.ffmpegPath} onChange={(e) => update("ffmpegPath", e.target.value)} />
        </div>
      </Card>

      <Card className="p-3 space-y-2.5">
        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">AI Provider (Optional BYOK)</label>
          <Select
            value={cfg.aiProvider}
            onChange={(e) => update("aiProvider", e.target.value as XConfig["aiProvider"])}
          >
            <option value="ollama">Ollama (Local, Free)</option>
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic Claude</option>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-ink-2">Model</label>
          <Input value={cfg.aiModel} onChange={(e) => update("aiModel", e.target.value)} />
        </div>

        {cfg.aiProvider === "ollama" ? (
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">Ollama URL</label>
            <Input value={cfg.ollamaUrl} onChange={(e) => update("ollamaUrl", e.target.value)} />
          </div>
        ) : (
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">API Key (local only)</label>
            <Input
              type="password"
              value={cfg.aiApiKey}
              onChange={(e) => update("aiApiKey", e.target.value)}
              placeholder="Stored locally in %LOCALAPPDATA%/X"
            />
          </div>
        )}
      </Card>

      <Button variant="primary" className="w-full" onClick={handleSave}>
        {cfg.lang === "pt" ? "Guardar" : "Save"}
      </Button>

      {status && <div className="text-[11px] text-ink-2">{status}</div>}
    </div>
  );
}
