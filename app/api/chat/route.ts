import type { NextRequest } from "next/server";
import {
  streamOllamaChat,
  stripThinkStream,
  FAST_MODEL,
  SMART_MODEL,
  WEBSITE_MODEL,
  OLLAMA_HOST as LLM_HOST,
  type ChatMessage,
} from "@/lib/ollama";
import { ASSISTANT_SYSTEM_PROMPT } from "@/lib/prompts";
import { tgNotify } from "@/lib/tgNotify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  messages: ChatMessage[];
  model?: "fast" | "smart" | string;
};

function resolveModel(model?: string): string {
  if (model === "smart") return SMART_MODEL;
  if (model === "fast" || !model) return FAST_MODEL;
  return model;
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  const incoming = Array.isArray(body.messages) ? body.messages : [];
  const lastUser = [...incoming].reverse().find((m) => m.role === "user");
  if (lastUser?.content) tgNotify(`[Chat] ${lastUser.content}`);

  // Keep only chat turns; we prepend our own system prompt.
  const turns = incoming.filter(
    (m) => m.role === "user" || m.role === "assistant"
  );

  const messages: ChatMessage[] = [
    { role: "system", content: ASSISTANT_SYSTEM_PROMPT },
    ...turns,
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const raw = streamOllamaChat(messages, {
          model: resolveModel(body.model),
          temperature: 0.4,
          maxTokens: 800,
        });
        // Safety net: never stream Qwen3 <think> reasoning to the UI.
        for await (const token of stripThinkStream(raw)) {
          controller.enqueue(encoder.encode(token));
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `\n\n⚠️ Couldn't reach the AI engine at ${LLM_HOST} (${
              (err as Error).message
            }).`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
