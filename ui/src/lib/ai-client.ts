import type { XConfig } from "./cep";

export interface AiResponse {
  ok: boolean;
  text: string;
  error?: string;
}

export async function askAi(
  cfg: XConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<AiResponse> {
  try {
    if (cfg.aiProvider === "ollama") {
      const url = `${cfg.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: cfg.aiModel || "llama3.1",
          stream: false,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return { ok: false, text: "", error: `Ollama HTTP ${res.status}` };
      const data = await res.json();
      return { ok: true, text: data?.message?.content || "" };
    }

    if (!cfg.aiApiKey) {
      return { ok: false, text: "", error: "API key missing (configure in Settings)" };
    }

    if (cfg.aiProvider === "gemini") {
      const model = cfg.aiModel || "gemini-2.0-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        cfg.aiApiKey
      )}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        }),
      });
      if (!res.ok) return { ok: false, text: "", error: `Gemini HTTP ${res.status}` };
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return { ok: true, text };
    }

    if (cfg.aiProvider === "openai") {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.aiApiKey}`,
        },
        body: JSON.stringify({
          model: cfg.aiModel || "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return { ok: false, text: "", error: `OpenAI HTTP ${res.status}` };
      const data = await res.json();
      return { ok: true, text: data?.choices?.[0]?.message?.content || "" };
    }

    if (cfg.aiProvider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.aiApiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: cfg.aiModel || "claude-3-5-sonnet-20241022",
          max_tokens: 1024,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        }),
      });
      if (!res.ok) return { ok: false, text: "", error: `Anthropic HTTP ${res.status}` };
      const data = await res.json();
      return { ok: true, text: data?.content?.[0]?.text || "" };
    }

    return { ok: false, text: "", error: "Unsupported AI provider" };
  } catch (err) {
    return { ok: false, text: "", error: err instanceof Error ? err.message : String(err) };
  }
}
