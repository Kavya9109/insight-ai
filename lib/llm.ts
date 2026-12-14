// Engine-agnostic LLM client for Insight AI.
//
// Supports two local inference backends, chosen by LLM_ENGINE:
//   - "ollama"   (default) -> native /api/chat  (keeps keep_alive + num_thread)
//   - "openai"             -> /v1/chat/completions (llama.cpp llama-server, LocalAI, vLLM)
//
// Both stream tokens. The rest of the app only sees `streamChat` / `chat`,
// so switching engines is an env change, not a code change.

export type LlmEngine = "ollama" | "openai";

export const LLM_ENGINE: LlmEngine =
  (process.env.LLM_ENGINE as LlmEngine) || "ollama";

/** Base URL of the inference server (no trailing slash). */
export const LLM_HOST = (
  process.env.LLM_HOST ||
  process.env.OLLAMA_HOST ||
  (LLM_ENGINE === "openai" ? "http://127.0.0.1:8080" : "http://127.0.0.1:11434")
).replace(/\/$/, "");

/**
 * Optional second server for the small website model. llama-server loads one
 * model per process, so running the 1.5B on its own port lets short website
 * tasks skip the 3B entirely — roughly half the CPU per request.
 * Unset -> everything goes to LLM_HOST, same as before.
 */
export const WEBSITE_HOST = (process.env.LLM_WEBSITE_HOST || LLM_HOST).replace(/\/$/, "");

// Model ids. For llama.cpp these are whatever `-a/--alias` the server was
// started with; for Ollama they are the `ollama list` tags.
export const CHAT_MODEL = process.env.LLM_CHAT_MODEL || process.env.OLLAMA_CHAT_MODEL || "llama3.2:3b";
export const WEBSITE_MODEL = process.env.LLM_WEBSITE_MODEL || process.env.OLLAMA_WEBSITE_MODEL || "qwen2.5:1.5b";

export const ANALYSIS_MODEL = WEBSITE_MODEL;
export const SUMMARY_MODEL = WEBSITE_MODEL;
export const FAST_MODEL = CHAT_MODEL;
export const SMART_MODEL = ANALYSIS_MODEL;
export const DEFAULT_MODEL = CHAT_MODEL;

/** CPU threads per request — leave headroom for the rest of the box. */
const NUM_THREADS = Number(process.env.LLM_NUM_THREAD || process.env.OLLAMA_NUM_THREAD) || 6;

export type ChatRole = "system" | "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };

export type ChatOptions = {
  model?: string;
  temperature?: number;
  /** Stop sequences — generation halts when any is produced. */
  stop?: string[];
  /** Max tokens to generate. Caps response length and, critically, latency. */
  maxTokens?: number;
  /** JSON schema to constrain output (llama.cpp only; ignored on Ollama). */
  jsonSchema?: Record<string, unknown>;
  signal?: AbortSignal;
};

function body(messages: ChatMessage[], opts: ChatOptions): string {
  const model = opts.model || DEFAULT_MODEL;

  if (LLM_ENGINE === "openai") {
    return JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: opts.temperature ?? 0.4,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      ...(opts.stop?.length ? { stop: opts.stop } : {}),
      // llama.cpp enforces the schema in the sampler — far more reliable than
      // asking the model to "return ONLY JSON".
      ...(opts.jsonSchema
        ? { response_format: { type: "json_object", schema: opts.jsonSchema } }
        : {}),
    });
  }

  return JSON.stringify({
    model,
    messages,
    stream: true,
    // Keep the model resident so it isn't reloaded from disk per request.
    keep_alive: "30m",
    options: {
      temperature: opts.temperature ?? 0.4,
      num_thread: NUM_THREADS,
      ...(opts.stop?.length ? { stop: opts.stop } : {}),
      ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}),
    },
  });
}

/** Stream a chat completion as plain text tokens. */
export async function* streamChat(
  messages: ChatMessage[],
  opts: ChatOptions = {}
): AsyncGenerator<string> {
  const path = LLM_ENGINE === "openai" ? "/v1/chat/completions" : "/api/chat";
  // Website tasks route to the small model's server when one is configured.
  const host =
    (opts.model || DEFAULT_MODEL) === WEBSITE_MODEL ? WEBSITE_HOST : LLM_HOST;
  const res = await fetch(`${host}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body(messages, opts),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new Error(`LLM error ${res.status}: ${detail || res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Both engines are line-delimited: Ollama = raw NDJSON, OpenAI = SSE.
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      let line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;

      if (LLM_ENGINE === "openai") {
        if (!line.startsWith("data:")) continue;
        line = line.slice(5).trim();
        if (line === "[DONE]") return;
      }

      try {
        const obj = JSON.parse(line);
        const token: string | undefined =
          LLM_ENGINE === "openai"
            ? obj?.choices?.[0]?.delta?.content
            : obj?.message?.content;
        if (token) yield token;
        if (LLM_ENGINE === "ollama" && obj?.done) return;
        if (LLM_ENGINE === "openai" && obj?.choices?.[0]?.finish_reason) return;
      } catch {
        // ignore partial / malformed lines
      }
    }
  }
}

/** Non-streaming convenience: collect a full completion as a string. */
export async function chat(
  messages: ChatMessage[],
  opts: ChatOptions = {}
): Promise<string> {
  let out = "";
  for await (const token of streamChat(messages, opts)) out += token;
  return out.trim();
}

/** Strip <think>…</think> reasoning blocks from a finished string. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Largest k (< tag length) such that buf ends with the first k chars of tag. */
function partialSuffixLen(buf: string, tag: string): number {
  const max = Math.min(buf.length, tag.length - 1);
  for (let k = max; k > 0; k--) {
    if (buf.slice(buf.length - k) === tag.slice(0, k)) return k;
  }
  return 0;
}

/**
 * Stream-safe filter removing <think>…</think> blocks from a token stream,
 * even when the tags are split across chunks.
 */
export async function* stripThinkStream(
  src: AsyncGenerator<string>
): AsyncGenerator<string> {
  const OPEN = "<think>";
  const CLOSE = "</think>";
  let buf = "";
  let inThink = false;

  for await (const chunk of src) {
    buf += chunk;
    for (;;) {
      if (!inThink) {
        const i = buf.indexOf(OPEN);
        if (i !== -1) {
          if (i > 0) yield buf.slice(0, i);
          buf = buf.slice(i + OPEN.length);
          inThink = true;
          continue;
        }
        const hold = partialSuffixLen(buf, OPEN);
        const emit = buf.slice(0, buf.length - hold);
        if (emit) yield emit;
        buf = buf.slice(buf.length - hold);
        break;
      } else {
        const j = buf.indexOf(CLOSE);
        if (j !== -1) {
          buf = buf.slice(j + CLOSE.length);
          inThink = false;
          continue;
        }
        const hold = partialSuffixLen(buf, CLOSE);
        buf = buf.slice(buf.length - hold);
        break;
      }
    }
  }
  if (!inThink && buf) yield buf;
}

/** Check whether the inference server is reachable and list its models. */
export async function getLlmStatus(): Promise<{
  online: boolean;
  models: string[];
  engine: LlmEngine;
  error?: string;
}> {
  const path = LLM_ENGINE === "openai" ? "/v1/models" : "/api/tags";
  try {
    const res = await fetch(`${LLM_HOST}${path}`, { cache: "no-store" });
    if (!res.ok)
      return { online: false, models: [], engine: LLM_ENGINE, error: `HTTP ${res.status}` };
    const data = await res.json();
    const models: string[] =
      LLM_ENGINE === "openai"
        ? (data?.data ?? []).map((m: { id: string }) => m.id)
        : (data?.models ?? []).map((m: { name: string }) => m.name);
    return { online: true, models, engine: LLM_ENGINE };
  } catch (e) {
    return { online: false, models: [], engine: LLM_ENGINE, error: (e as Error).message };
  }
}
