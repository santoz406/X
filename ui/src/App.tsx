import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { startBridgeServer, stopBridgeServer } from "@/lib/bridge-server";
import { evalHost, fmtTime, loadConfig, type SequenceInfo } from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";
import { AiAssistTool } from "@/tools/AiAssistTool";
import { AudioSfxTool } from "@/tools/AudioSfxTool";
import { AutoCutTool } from "@/tools/AutoCutTool";
import { AutoZoomTool } from "@/tools/AutoZoomTool";
import { CaptionsTool } from "@/tools/CaptionsTool";
import { ColorTool } from "@/tools/ColorTool";
import { DiagnosticsTool } from "@/tools/DiagnosticsTool";
import { ExportTool } from "@/tools/ExportTool";
import { GraphicsLayoutTool } from "@/tools/GraphicsLayoutTool";
import { HomeGrid, type ToolId } from "@/tools/HomeGrid";
import { PresetsTool } from "@/tools/PresetsTool";
import { SettingsTool } from "@/tools/SettingsTool";
import { SmartEaseTool } from "@/tools/SmartEaseTool";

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setTool("home");
      } else if (e.key === "Escape" && tool !== "home") {
        setTool("home");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool]);

  const titles: Record<ToolId, string> = {
    home: "",
    autocut: tr(lang, "autoCut"),
    captions: tr(lang, "captions"),
    presets: tr(lang, "presets"),
    autozoom: tr(lang, "autoZoom"),
    smartease: tr(lang, "smartEase"),
    color: tr(lang, "color"),
    audiosfx: tr(lang, "audioSfx"),
    graphics: tr(lang, "layout"),
    audit: tr(lang, "audit"),
    export: tr(lang, "export"),
    assistant: tr(lang, "assistant"),
    settings: tr(lang, "settings"),
  };

  return (
    <div className="h-screen bg-background text-foreground flex flex-col overflow-hidden">
      {/* Unbranded Raycast/Premiere native header: zero logo, zero app name */}
      <header className="flex items-center justify-between h-10 px-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {tool !== "home" ? (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setTool("home")}
              aria-label={tr(lang, "back")}
            >
              <ArrowLeft className="size-3.5" strokeWidth={1.6} />
            </Button>
          ) : (
            <span
              className="h-2 w-2 rounded-full shrink-0 ml-1"
              style={{ backgroundColor: seq?.active ? "var(--status-ok)" : "hsl(var(--muted-foreground))" }}
              title={seq?.active ? tr(lang, "ready") : tr(lang, "noSequence")}
            />
          )}
          <span className="text-[12px] font-medium text-foreground truncate tabular-nums">
            {tool === "home"
              ? seq?.active
                ? `${seq.name} · ${fmtTime(seq.duration || 0)}`
                : tr(lang, "noSequence")
              : titles[tool]}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={refreshSequence} aria-label="Refresh">
                <RefreshCw className="size-3.5" strokeWidth={1.6} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Refresh sequence</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant={tool === "settings" ? "secondary" : "ghost"}
                className="h-7 w-7"
                onClick={() => setTool(tool === "settings" ? "home" : "settings")}
                aria-label={tr(lang, "settings")}
              >
                <Settings className="size-3.5" strokeWidth={1.6} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{tr(lang, "settings")}</TooltipContent>
          </Tooltip>
        </div>
      </header>
      <Separator />

      <ScrollArea className="flex-1">
        <main className="p-3">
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
      </ScrollArea>
    </div>
  );
}

export default App;
