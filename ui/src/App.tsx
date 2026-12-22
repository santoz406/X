import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw, Settings } from "lucide-react";
import { Button } from "./components/ui/primitives";
import { startBridgeServer, stopBridgeServer } from "./lib/bridge-server";
import { evalHost, fmtTime, loadConfig, type SequenceInfo } from "./lib/cep";
import { tr, type Lang } from "./lib/i18n";
import { AiAssistTool } from "./tools/AiAssistTool";
import { AudioSfxTool } from "./tools/AudioSfxTool";
import { AutoCutTool } from "./tools/AutoCutTool";
import { AutoZoomTool } from "./tools/AutoZoomTool";
import { CaptionsTool } from "./tools/CaptionsTool";
import { ColorTool } from "./tools/ColorTool";
import { DiagnosticsTool } from "./tools/DiagnosticsTool";
import { ExportTool } from "./tools/ExportTool";
import { GraphicsLayoutTool } from "./tools/GraphicsLayoutTool";
import { HomeGrid, type ToolId } from "./tools/HomeGrid";
import { PresetsTool } from "./tools/PresetsTool";
import { SettingsTool } from "./tools/SettingsTool";
import { SmartEaseTool } from "./tools/SmartEaseTool";

export function App() {
  const [tool, setTool] = useState<ToolId>("home");
  const [lang, setLang] = useState<Lang>(() => loadConfig().lang);
  const [seq, setSeq] = useState<SequenceInfo | null>(null);
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [bridgeMsg, setBridgeMsg] = useState("");

  const refreshSequence = useCallback(async () => {
    const info = await evalHost<SequenceInfo>("getActiveSequence");
    if (info.ok) setSeq(info);
    else setSeq(null);
  }, []);

  const bootBridge = useCallback((port: number) => {
    startBridgeServer(port, (ok, msg) => {
      setBridgeOnline(ok);
      setBridgeMsg(msg);
    });
  }, []);

  useEffect(() => {
    const cfg = loadConfig();
    bootBridge(cfg.bridgePort);
    refreshSequence();
    const id = setInterval(refreshSequence, 5000);
    return () => {
      clearInterval(id);
      stopBridgeServer();
    };
  }, [bootBridge, refreshSequence]);

  const titles: Record<ToolId, string> = {
    home: "",
    autocut: tr(lang, "autoCut"),
    captions: tr(lang, "captions"),
    presets: tr(lang, "presets"),
    autozoom: tr(lang, "autoZoom"),
    smartease: tr(lang, "smartEase"),
    color: tr(lang, "color"),
    audiosfx: tr(lang, "audioSfx"),
    graphics: lang === "pt" ? "Layout & Safe Zones" : "Layout & Graphics",
    audit: lang === "pt" ? "Auditoria & Score" : "Quality & Audit",
    export: tr(lang, "export"),
    assistant: tr(lang, "assistant"),
    settings: tr(lang, "settings"),
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col">
      {/* Minimal unbranded header bar — no logo, no brand title */}
      <header className="sticky top-0 z-10 flex items-center justify-between h-10 px-3 bg-bg border-b border-border shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {tool !== "home" ? (
            <Button size="icon" variant="ghost" onClick={() => setTool("home")} aria-label={tr(lang, "back")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          ) : (
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${seq?.active ? "bg-ok" : "bg-muted"}`}
              title={seq?.active ? tr(lang, "ready") : tr(lang, "noSequence")}
            />
          )}
          <span className="text-[12px] font-medium text-ink truncate">
            {tool === "home"
              ? seq?.active
                ? `${seq.name} · ${fmtTime(seq.duration || 0)}`
                : tr(lang, "noSequence")
              : titles[tool]}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button size="icon" variant="ghost" onClick={refreshSequence} title="Refresh">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant={tool === "settings" ? "secondary" : "ghost"}
            onClick={() => setTool(tool === "settings" ? "home" : "settings")}
            title={tr(lang, "settings")}
          >
            <Settings className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      <main className="flex-1 p-3 overflow-y-auto">
        {tool === "home" && <HomeGrid lang={lang} onSelect={setTool} />}
        {tool === "autocut" && <AutoCutTool lang={lang} seq={seq} />}
        {tool === "captions" && <CaptionsTool lang={lang} seq={seq} />}
        {tool === "presets" && <PresetsTool lang={lang} seq={seq} />}
        {tool === "autozoom" && <AutoZoomTool lang={lang} seq={seq} />}
        {tool === "smartease" && <SmartEaseTool lang={lang} seq={seq} />}
        {tool === "color" && <ColorTool lang={lang} seq={seq} />}
        {tool === "audiosfx" && <AudioSfxTool lang={lang} seq={seq} />}
        {tool === "graphics" && <GraphicsLayoutTool lang={lang} />}
        {tool === "audit" && <DiagnosticsTool lang={lang} />}
        {tool === "export" && <ExportTool lang={lang} seq={seq} />}
        {tool === "assistant" && (
          <AiAssistTool lang={lang} bridgeOnline={bridgeOnline} bridgeMsg={bridgeMsg} />
        )}
        {tool === "settings" && (
          <SettingsTool lang={lang} onLangChange={setLang} onRestartBridge={bootBridge} />
        )}
      </main>
    </div>
  );
}
export default App;
