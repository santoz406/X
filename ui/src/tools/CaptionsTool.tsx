import { useState } from "react";
import { Captions } from "lucide-react";
import {
  Button,
  Card,
  SegmentedTabs,
  Select,
  SliderRow,
  SwitchRow,
} from "../components/ui/primitives";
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
} from "../lib/cep";
import { tr, type Lang } from "../lib/i18n";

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
      const exp = await evalHost("exportAudioWAV", {
        outWavPath: wavPath,
        eprPath: epr,
        scopeMode: scope,
      });
      if (!exp.ok) {
        setStatus(exp.error || "Audio export failed");
        return;
      }

      setStatus(`Transcribing locally (${model})...`);
      const scriptPath = nodePath.join(getEngineDir(), "transcribe.py");
      const args = [
        scriptPath,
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
        const imp = await evalHost("importSrtAsCaptionTrack", {
          srtPath: data.srtPath || outSrt,
          offsetSec: offset,
        });
        setStatus(
          imp.ok
            ? `${data.cueCount} captions added (${data.language})`
            : imp.error || "SRT import failed"
        );
      } else {
        setStatus(`${data.cueCount} cues ready (${data.language})`);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <SegmentedTabs
        value={scope}
        onChange={setScope}
        options={[
          { value: "in_out", label: tr(lang, "inOut") },
          { value: "sequence", label: tr(lang, "sequence") },
        ]}
      />

      <Card className="p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">Whisper Model</label>
            <Select value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="tiny">tiny (fastest)</option>
              <option value="base">base (balanced)</option>
              <option value="small">small (accurate)</option>
              <option value="medium">medium (pro)</option>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-ink-2">Language</label>
            <Select value={speechLang} onChange={(e) => setSpeechLang(e.target.value)}>
              <option value="auto">Auto</option>
              <option value="en">English</option>
              <option value="pt">Portugues</option>
              <option value="es">Espanol</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <Button
            size="sm"
            onClick={() => {
              setMaxWords(2);
              setMaxChars(16);
              setUppercase(true);
              setStripPunct(true);
            }}
          >
            Short
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setMaxWords(4);
              setMaxChars(28);
              setUppercase(false);
              setStripPunct(false);
            }}
          >
            Clean
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setMaxWords(8);
              setMaxChars(42);
              setUppercase(false);
              setStripPunct(false);
            }}
          >
            YouTube
          </Button>
        </div>

        <SliderRow
          label="Words per line"
          value={maxWords}
          min={1}
          max={10}
          onChange={setMaxWords}
        />
        <SliderRow
          label="Max characters"
          value={maxChars}
          min={12}
          max={54}
          onChange={setMaxChars}
        />
        <SwitchRow label="UPPERCASE" checked={uppercase} onChange={setUppercase} />
        <SwitchRow
          label="Strip punctuation"
          checked={stripPunct}
          onChange={setStripPunct}
        />
      </Card>

      <Button
        variant="primary"
        className="w-full"
        disabled={busy}
        onClick={() => handleGenerate(true)}
      >
        <Captions className="h-3.5 w-3.5" />
        {busy
          ? tr(lang, "running")
          : lang === "pt"
          ? "Gerar e importar legendas"
          : "Generate & Import Captions"}
      </Button>

      <div className="grid grid-cols-3 gap-1.5">
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            if (!nodePath) return;
            const cfg = loadConfig();
            const trPath = nodePath.join(getTmpDir(), "x_captions_last.json");
            const run = await runProcess(cfg.pythonPath || "python", [
              nodePath.join(getEngineDir(), "detect_retakes_profanity.py"),
              trPath,
            ]);
            const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
            if (!data.ok) { setStatus(data.error || "Generate captions first"); return; }
            if (data.chapters?.length) {
              await evalHost("addBatchMarkers", {
                markers: data.chapters.map((ch: { time: number; title: string }) => ({
                  time: ch.time,
                  name: ch.title,
                  colorIndex: 0,
                })),
              });
            }
            setStatus(`Added ${data.chapters?.length || 0} chapters · ${data.retakeCount} retakes · ${data.profanityCount} profanity`);
          }}
        >
          Chapters
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            if (!nodePath) return;
            const cfg = loadConfig();
            const trPath = nodePath.join(getTmpDir(), "x_captions_last.json");
            const run = await runProcess(cfg.pythonPath || "python", [
              nodePath.join(getEngineDir(), "detect_retakes_profanity.py"),
              trPath,
            ]);
            const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
            if (!data.ok || !data.profanity?.length) {
              setStatus(data.ok ? "No profanity detected." : data.error || "Generate captions first");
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
          }}
        >
          Bleep
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            if (!nodePath) return;
            const cfg = loadConfig();
            const trPath = nodePath.join(getTmpDir(), "x_captions_last.json");
            const run = await runProcess(cfg.pythonPath || "python", [
              nodePath.join(getEngineDir(), "detect_retakes_profanity.py"),
              trPath,
            ]);
            const data = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
            if (!data.ok || !data.virals?.length) {
              setStatus(data.ok ? "No viral hooks detected." : data.error || "Generate captions first");
              return;
            }
            const top = data.virals[0];
            const res = await evalHost("createSubSequenceFromRange", {
              startSec: top.start,
              endSec: top.end,
              title: `Viral ${Math.round(top.score)}pts`,
            });
            setStatus(res.ok ? `Created viral clip (${fmtTime(top.start)}-${fmtTime(top.end)}, ${top.score}pts)` : res.error || "Failed");
          }}
        >
          Virals
        </Button>
      </div>

      {status && <div className="text-[11px] text-ink-2 tabular-nums">{status}</div>}

      {cues.length > 0 && (
        <Card className="p-2 max-h-44 overflow-y-auto space-y-1">
          {cues.slice(0, 40).map((c, idx) => (
            <div key={idx} className="flex gap-2 text-[11px] border-b border-border/50 pb-1 last:border-0">
              <span className="text-muted tabular-nums shrink-0">{fmtTime(c.start)}</span>
              <span className="text-ink break-words">{c.text}</span>
            </div>
          ))}
        </Card>
      )}
      {srtPath && <div className="text-[10px] text-muted truncate">{srtPath}</div>}
    </div>
  );
}
