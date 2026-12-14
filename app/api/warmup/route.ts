import { LLM_HOST, LLM_ENGINE, CHAT_MODEL, WEBSITE_MODEL } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Force a model into RAM so the user's first real request doesn't pay the
 * load cost. llama-server loads its model at startup, so there we just send a
 * 1-token completion to warm the KV cache / mmap pages.
 */
async function warmModel(model: string) {
  const [path, payload] =
    LLM_ENGINE === "openai"
      ? [
          "/v1/chat/completions",
          { model, messages: [{ role: "user", content: "hi" }], max_tokens: 1, stream: false },
        ]
      : ["/api/generate", { model, prompt: "", keep_alive: "30m" }];
  try {
    await fetch(`${LLM_HOST}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // silently ignore — warmup is best-effort
  }
}

export async function GET() {
  // Fire both warm-ups in parallel, don't await — return immediately so the
  // client isn't blocked. The models load into RAM in the background.
  warmModel(CHAT_MODEL);
  if (WEBSITE_MODEL !== CHAT_MODEL) warmModel(WEBSITE_MODEL);
  return Response.json({ ok: true });
}
