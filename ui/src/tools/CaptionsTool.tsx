import { useState } from "react";
import { Captions } from "lucide-react";
import { SliderField, SwitchField } from "@/components/control-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  evalHost,
  findWavEprPreset,
  fmtTime,
  getEngineDir,
  getTmpDir,
  loadConfig,
  nodePath,
  runProcess,
  type SequenceInfo,
} from "@/lib/cep";
import { tr, type Lang } from "@/lib/i18n";

interface Cue {
  start: number;
  end: number;
  text: string;
}

export function CaptionsTool({ lang }: { lang: Lang; seq: SequenceInfo | null }) {
  const [scope, setScope] = useState<"in_out" | "sequence">("in_out");
  const [model, setModel] = useState("base");
  const [speechLang, setSpeechLang] = useState("auto");
  const [maxWords, setMaxWords] = useState(4);
  const [maxChars, setMaxChars] = useState(28);
  const [uppercase, setUppercase] = useState(false);
  const [stripPunct, setStripPunct] = useState(false);
  const [cues, setCues] = useState<Cue[]>([]);
  const [srtPath, setSrtPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function handleGenerate(importNow: boolean) {
    if (!nodePath) {
      setStatus("Open inside Adobe Premiere Pro.");
      return;
    }
    setBusy(true);
    setStatus(lang === "pt" ? "A exportar audio..." : "Exporting audio...");
    try {
      const cfg = loadConfig();
      const info = await evalHost<SequenceInfo>("getActiveSequence");
      if (!info.ok || !info.active) {
        setStatus(info.error || tr(lang, "noSequence"));
        return;
      }
      const epr = findWavEprPreset(info.appDir);
      if (!epr) {
        setStatus("WAV preset not found.");
        return;
      }
      const wavPath = nodePath.join(getTmpDir(), "x_captions_audio.wav");
      const outSrt = nodePath.join(getTmpDir(), `x_captions_${Date.now()}.srt`);
      const outJson = nodePath.join(getTmpDir(), "x_captions_last.json");
      const exp = await evalHost("exportAudioWAV", { outWavPath: wavPath, eprPath: epr, scopeMode: scope });
      if (!exp.ok) {
        setStatus(exp.error || "Audio export failed");
        return;
      }

      setStatus(`Transcribing locally (${model})...`);
      const args = [
        nodePath.join(getEngineDir(), "transcribe.py"),
        wavPath,
        "--model",
        model,
        "--max-words",
        String(maxWords),
        "--max-chars",
        String(maxChars),
        "--out-srt",
        outSrt,
        "--out-json",
        outJson,
      ];
      if (speechLang !== "auto") args.push("--language", speechLang);
      if (uppercase) args.push("--uppercase");
      if (stripPunct) args.push("--strip-punct");

      const res = await runProcess(cfg.pythonPath || "python", args, 300000);
      if (res.code !== 0) {
        setStatus(res.stderr || res.stdout || "Transcription failed");
        return;
      }
      const data = JSON.parse(res.stdout.trim().split("\n").pop() || "{}");
      if (!data.ok) {
        setStatus(data.error || "Transcription error");
        return;
      }
      setCues(data.cues || []);
      setSrtPath(data.srtPath || outSrt);
      if (importNow) {
        const offset = scope === "in_out" ? info.inPoint || 0 : 0;
        const imp = await evalHost("importSrtAsCaptionTrack", { srtPath: data.srtPath || outSrt, offsetSec: offset });
        setStatus(imp.ok ? `${data.cueCount} captions added (${data.language})` : imp.error || "SRT import failed");
      }
    } finally {
      setBusy(false);
    }
  }

  async function runSmartAction(kind: "chapters" | "bleep" | "virals") {
    if (!nodePath) return;
    const cfg = loadConfig();
    const trPath = nodePath.join(getTmpDir(), "x_captions_last.json");
    const run = await runProcess(cfg.pythonPath || "python", [
      nodePath.join(getEngineDir(), "detect_retakes_profanity.py"),
      trPath,
    ]);
    const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
    if (!data.ok) {
      setStatus(data.error || "Generate captions first");
      return;
    }
    if (kind === "chapters") {
      if (data.chapters?.length) {
        await evalHost("addBatchMarkers", {
          markers: data.chapters.map((ch: { time: number; title: string }) => ({
            time: ch.time,
            name: ch.title,
            colorIndex: 0,
          })),
        });
      }
      setStatus(`${data.chapters?.length || 0} chapters · ${data.retakeCount} retakes · ${data.profanityCount} profanity`);
    } else if (kind === "bleep") {
      if (!data.profanity?.length) {
        setStatus("No profanity detected.");
        return;
      }
      const bleepPath = nodePath.join(getTmpDir(), "x_bleep.wav");
      await runProcess(cfg.pythonPath || "python", [
        nodePath.join(getEngineDir(), "render_graphics.py"),
        "bleep",
        "--duration",
        "0.45",
        "--out",
        bleepPath,
      ]);
      const res = await evalHost("applyProfanityBleep", {
        hits: data.profanity,
        mode: "bleep",
        bleepWavPath: bleepPath,
        voiceTrack: 0,
      });
      setStatus(res.ok ? `Bleeped ${res.bleepedHits} hit(s)` : res.error || "Bleep failed");
    } else {
      if (!data.virals?.length) {
        setStatus("No viral hooks detected.");
        return;
      }
      const top = data.virals[0];
      const res = await evalHost("createSubSequenceFromRange", {
        startSec: top.start,
        endSec: top.end,
        title: `Viral ${Math.round(top.score)}pts`,
      });
      setStatus(res.ok ? `Created viral (${fmtTime(top.start)}-${fmtTime(top.end)}, ${top.score}pts)` : res.error || "Failed");
    }
  }

  return (
    <div className="space-y-3">
      <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
        <TabsList className="grid w-full grid-cols-2 h-7 p-0.5">
          <TabsTrigger value="in_out" className="h-6 text-[11px]">{tr(lang, "inOut")}</TabsTrigger>
          <TabsTrigger value="sequence" className="h-6 text-[11px]">{tr(lang, "sequence")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="p-3 space-y-3 shadow-none">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">Whisper model</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tiny">tiny</SelectItem>
                <SelectItem value="base">base</SelectItem>
                <SelectItem value="small">small</SelectItem>
                <SelectItem value="medium">medium</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground font-normal">Language</Label>
            <Select value={speechLang} onValueChange={setSpeechLang}>
              <SelectTrigger className="h-8 text-[12px] shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="pt">Portugues</SelectItem>
                <SelectItem value="es">Espanol</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => { setMaxWords(2); setMaxChars(16); setUppercase(true); setStripPunct(true); }}>Short</Button>
          <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => { setMaxWords(4); setMaxChars(28); setUppercase(false); setStripPunct(false); }}>Clean</Button>
          <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" onClick={() => { setMaxWords(8); setMaxChars(42); setUppercase(false); setStripPunct(false); }}>YouTube</Button>
        </div>

        <SliderField label="Words per line" value={maxWords} min={1} max={10} onChange={setMaxWords} />
        <SliderField label="Max characters" value={maxChars} min={12} max={54} onChange={setMaxChars} />
        <SwitchField label="Uppercase" checked={uppercase} onChange={setUppercase} />
        <SwitchField label="Strip punctuation" checked={stripPunct} onChange={setStripPunct} />
      </Card>

      <Button className="w-full h-8 shadow-none" disabled={busy} onClick={() => handleGenerate(true)}>
        <Captions className="size-3.5" strokeWidth={1.6} />
        {busy ? tr(lang, "running") : lang === "pt" ? "Gerar e importar legendas" : "Generate & import captions"}
      </Button>

      <div className="grid grid-cols-3 gap-1.5">
        <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" disabled={busy} onClick={() => runSmartAction("chapters")}>Chapters</Button>
        <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" disabled={busy} onClick={() => runSmartAction("bleep")}>Bleep</Button>
        <Button size="sm" variant="secondary" className="h-7 text-[11px] shadow-none" disabled={busy} onClick={() => runSmartAction("virals")}>Virals</Button>
      </div>

      {status && <p className="text-[11px] text-muted-foreground tabular-nums">{status}</p>}

      {cues.length > 0 && (
        <Card className="shadow-none">
          <ScrollArea className="h-40 p-2">
            <div className="space-y-1">
              {cues.slice(0, 40).map((c, idx) => (
                <div key={idx} className="flex gap-2 text-[11px] border-b border-border/50 pb-1 last:border-0">
                  <span className="text-muted-foreground tabular-nums shrink-0">{fmtTime(c.start)}</span>
                  <span className="text-foreground break-words">{c.text}</span>
                </div>
              ))}
            </div>
          </ScrollArea>
        </Card>
      )}
      {srtPath && <p className="text-[10px] text-muted-foreground truncate">{srtPath}</p>}
    </div>
  );
}
