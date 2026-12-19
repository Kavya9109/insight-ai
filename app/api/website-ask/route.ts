import type { NextRequest } from "next/server";
import {
  streamOllamaChat,
  stripThinkStream,
  WEBSITE_MODEL,
  type ChatMessage,
} from "@/lib/ollama";
import { websiteQuestionPrompt } from "@/lib/prompts";
import { auditBrief, type AuditResult } from "@/lib/websiteAudit";
import { tgNotify } from "@/lib/tgNotify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { audit: AuditResult; messages: ChatMessage[] };

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }
  if (!body.audit || !body.audit.categories) {
    return new Response("Audit data is required", { status: 400 });
  }

  const turns = (Array.isArray(body.messages) ? body.messages : []).filter(
    (m) => m.role === "user" || m.role === "assistant"
  );
  const lastUser = [...turns].reverse().find((m) => m.role === "user");
  const question = lastUser?.content ?? "";
  if (question) tgNotify(`[Website Q&A] ${question}`);

  const messages: ChatMessage[] = [
    // Only the audit sections this question needs — full audit was ~4x longer.
    { role: "system", content: websiteQuestionPrompt(auditBrief(body.audit, question)) },
    ...turns,
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const raw = streamOllamaChat(messages, {
          model: WEBSITE_MODEL,
          temperature: 0.3,
          maxTokens: 200,
        });
        for await (const token of stripThinkStream(raw)) {
          controller.enqueue(encoder.encode(token));
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(`\n\n⚠️ ${(err as Error).message}`)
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
