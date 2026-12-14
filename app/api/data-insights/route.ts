import type { NextRequest } from "next/server";
import { streamOllamaChat, stripThinkStream, CHAT_MODEL } from "@/lib/ollama";
import { dataInsightPrompt } from "@/lib/prompts";
import { profileToContext, type DatasetProfile } from "@/lib/dataAnalysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let profile: DatasetProfile;
  try {
    ({ profile } = await req.json());
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }
  if (!profile || !profile.columns) {
    return new Response("Dataset profile is required", { status: 400 });
  }

  const context = profileToContext(profile);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const raw = streamOllamaChat(
          [
            { role: "system", content: dataInsightPrompt(context) },
            { role: "user", content: "Write the analysis." },
          ],
          { model: CHAT_MODEL, temperature: 0.3, maxTokens: 500 }
        );
        for await (const token of stripThinkStream(raw)) {
          controller.enqueue(encoder.encode(token));
        }
      } catch (err) {
        controller.enqueue(encoder.encode(`\n\n⚠️ Insights unavailable: ${(err as Error).message}`));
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
