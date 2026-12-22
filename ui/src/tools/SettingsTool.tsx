import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadConfig, saveConfig, type XConfig } from "@/lib/cep";
import type { Lang } from "@/lib/i18n";

export function SettingsTool({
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
      <Card className="p-3 space-y-2.5 shadow-none">
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">Language</Label>
          <Tabs value={cfg.lang} onValueChange={(v) => update("lang", v as Lang)}>
            <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
              <TabsTrigger value="en" className="h-6 text-[11px]">English</TabsTrigger>
              <TabsTrigger value="pt" className="h-6 text-[11px]">Portugues</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">MCP bridge port</Label>
          <Input
            type="number"
            className="h-8 text-[12px] tabular-nums shadow-none"
            value={cfg.bridgePort}
            onChange={(e) => update("bridgePort", parseInt(e.target.value, 10) || 48910)}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">Python path</Label>
          <Input className="h-8 text-[11px] shadow-none" value={cfg.pythonPath} onChange={(e) => update("pythonPath", e.target.value)} />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">FFmpeg path</Label>
          <Input className="h-8 text-[11px] shadow-none" value={cfg.ffmpegPath} onChange={(e) => update("ffmpegPath", e.target.value)} />
        </div>
      </Card>

      <Card className="p-3 space-y-2.5 shadow-none">
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">AI provider (optional BYOK)</Label>
          <Select value={cfg.aiProvider} onValueChange={(v) => update("aiProvider", v as XConfig["aiProvider"])}>
            <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ollama">Ollama (local, free)</SelectItem>
              <SelectItem value="gemini">Google Gemini</SelectItem>
              <SelectItem value="openai">OpenAI</SelectItem>
              <SelectItem value="anthropic">Anthropic Claude</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground font-normal">Model</Label>
          <Input className="h-8 text-[12px] shadow-none" value={cfg.aiModel} onChange={(e) => update("aiModel", e.target.value)} />
        </div>

        {cfg.aiProvider === "ollama" ? (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">Ollama URL</Label>
            <Input className="h-8 text-[11px] shadow-none" value={cfg.ollamaUrl} onChange={(e) => update("ollamaUrl", e.target.value)} />
          </div>
        ) : (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">API key (local only)</Label>
            <Input
              type="password"
              className="h-8 text-[11px] shadow-none"
              value={cfg.aiApiKey}
              onChange={(e) => update("aiApiKey", e.target.value)}
              placeholder="Stored locally in %LOCALAPPDATA%/X"
            />
          </div>
        )}
      </Card>

      <Button className="w-full h-8 shadow-none" onClick={handleSave}>
        {cfg.lang === "pt" ? "Guardar" : "Save"}
      </Button>

      {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
