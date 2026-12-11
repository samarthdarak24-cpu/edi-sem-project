// Gemini integration for the "Saathi" voice assistant.
//
// Uses Google's Generative Language API directly via fetch (no SDK dependency).
// Supports function-calling so the assistant can perform real CRUD operations
// against the Prisma/SQLite database (create/list/update/delete produce, orders,
// mandi prices, navigation).
//
// When GEMINI_API_KEY is not configured, the route falls back to a deterministic
// rule-based handler (see routes/voice-assistant.ts), so the assistant still works
// in demo mode without a key.

// Defaults to Google's Generative Language API. Override with GEMINI_BASE_URL
// (e.g. an AI-gateway / aihubmix Gemini-compatible endpoint) if your key is
// issued by a proxy rather than Google AI Studio.
const GEMINI_BASE =
  process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/models";

export interface GeminiFunction {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export function isGeminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0;
}

export function getGeminiModel(): string {
  // gemini-3.5-flash-lite has a separate free-tier bucket from the bigger
  // flash models, so a quota exhaustion on gemini-3.x-flash does not take the
  // assistant offline. Override with GEMINI_MODEL in server/.env.
  return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
}

/**
 * Models to try in order. Free-tier quotas are per model, so rotating models
 * keeps Saathi live when one model has exhausted its daily request allowance.
 */
export function getGeminiModels(): string[] {
  const configured = [
    getGeminiModel(),
    ...(process.env.GEMINI_MODEL_FALLBACKS || "")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
  ];
  // Safe defaults for keys that only have the free tier.
  const defaults = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
  ];
  return Array.from(new Set([...configured, ...defaults]));
}

export type GeminiPart =
  | { text: string }
  | { functionCall: { name: string; args: Record<string, unknown> } }
  | { functionResponse: { name: string; response: { result: string } } };

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

/**
 * Calls Gemini with a set of function declarations. If the model invokes a
 * function, `onFunctionCall` is executed (your DB CRUD logic) and the result is
 * fed back to the model so it can produce a final spoken reply. Loops up to
 * `maxFunctionRounds` times to allow chained actions.
 */
export async function generateWithFunctions(opts: {
  systemInstruction: string;
  contents: GeminiContent[];
  functions: GeminiFunction[];
  onFunctionCall: (name: string, args: Record<string, unknown>) => Promise<string> | string;
  model?: string;
  maxFunctionRounds?: number;
}): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY not configured");

  const model = opts.model || getGeminiModel();
  const url = `${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`;
  const maxRounds = opts.maxFunctionRounds ?? 4;

  const tools = opts.functions.length ? [{ functionDeclarations: opts.functions }] : [];

  let contents = opts.contents;

  for (let round = 0; round < maxRounds; round++) {
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: opts.systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 1024, topP: 1 },
    };
    if (tools.length) body.tools = tools;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`Gemini API ${resp.status}: ${errText.slice(0, 300)}`);
    }

    const data = await resp.json();
    const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts || [];
    const textParts = parts
      .filter((p) => "text" in p)
      .map((p) => (p as { text: string }).text)
      .join("");
    const fcPart = parts.find((p) => "functionCall" in p) as
      | { functionCall: { name: string; args: Record<string, unknown> } }
      | undefined;

    if (!fcPart) {
      return textParts.trim();
    }

    let result: string;
    try {
      result = await opts.onFunctionCall(fcPart.functionCall.name, fcPart.functionCall.args || {});
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "action failed";
      result = `Error: ${msg}`;
    }

    // Gemini 3 rejects a follow-up function call part that drops
    // `thoughtSignature` (and `id`) from the original response. Pass the whole
    // part back unchanged, otherwise the second round fails with HTTP 400.
    contents = [
      ...contents,
      { role: "model", parts: [fcPart as GeminiPart] },
      {
        role: "user",
        parts: [{ functionResponse: { name: fcPart.functionCall.name, response: { result } } }],
      },
    ];
  }

  return "I'm sorry, I couldn't finish that request. Please try again.";
}

/**
 * Single-shot text completion (used by the rule-based fallback to optionally
 * polish a reply when a key IS present but we don't want function-calling).
 */
export async function simpleGemini(
  systemInstruction: string,
  userMessage: string,
  modelOverride?: string
): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY not configured");

  const model = modelOverride || getGeminiModel();
  const url = `${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userMessage }] }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 512 },
      }),
      signal: controller.signal,
    });
  clearTimeout(timeoutId);
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Gemini API ${resp.status}: ${errText.slice(0, 200)}`);
  }
  const data = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  return text.trim();
}
