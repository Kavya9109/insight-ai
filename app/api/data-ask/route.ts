import type { NextRequest } from "next/server";
import {
  streamOllamaChat,
  stripThinkStream,
  CHAT_MODEL,
  type ChatMessage,
} from "@/lib/ollama";
import { dataChatPrompt } from "@/lib/prompts";
import {
  compactContext,
  answerDeterministic,
  type DatasetProfile,
} from "@/lib/dataAnalysis";
import { tgNotify } from "@/lib/tgNotify";
import { findDataset } from "@/lib/datasetStore";
import { spawn } from "node:child_process";
import path from "node:path";

const SCRIPT = path.join(process.cwd(), "analytics", "analyze.py");

/**
 * Pull the actual rows matching the user's question out of the stored file.
 * The profile only holds aggregates, so questions about a specific person or
 * record ("enrollment no of Kavya") need the real data.
 */
function lookupRows(datasetId: string, question: string): Promise<string> {
  return new Promise(async (resolve) => {
    const file = await findDataset(datasetId);
    if (!file) return resolve("");

    const proc = spawn(process.env.PYTHON_BIN || "python3", [
      SCRIPT,
      "lookup",
      file,
      question,
    ]);
    let out = "";
    const timer = setTimeout(() => proc.kill("SIGKILL"), 15_000);
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", () => {});
    proc.on("error", () => {
      clearTimeout(timer);
      resolve("");
    });
    proc.on("close", () => {
      clearTimeout(timer);
      try {
        const rows = JSON.parse(out).rows;
        if (!Array.isArray(rows) || !rows.length) return resolve("");
        // Markdown-ish records read better to a small model than raw JSON.
        // The explicit count stops it from listing only the first few.
        const shown = rows.slice(0, 25);
        const text =
          `Total matching rows: ${shown.length} — list ALL of them.\n` +
          shown
            .map(
              (r: Record<string, unknown>, i: number) =>
                `Row ${i + 1}: ` +
                Object.entries(r)
                  .filter(([, v]) => v !== null && v !== "")
                  .map(([k, v]) => `${k}=${v}`)
                  .join(", ")
            )
            .join("\n");
        resolve(text);
      } catch {
        resolve("");
      }
    });
  });
}

const TEXT_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
} as const;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  profile: DatasetProfile;
  messages: ChatMessage[];
  datasetId?: string;
};

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }
  if (!body.profile?.columns) {
    return new Response("Dataset profile is required", { status: 400 });
  }

  const turns = (Array.isArray(body.messages) ? body.messages : []).filter(
    (m) => m.role === "user" || m.role === "assistant"
  );
  const lastUser = [...turns].reverse().find((m) => m.role === "user");
  const question = lastUser?.content ?? "";
  if (question) tgNotify(`[Data Chat] ${question}`);

  // Pandas already computed every statistic — don't pay for CPU inference to
  // read a number back out. Only interpretation questions reach the model.
  // Skipped on follow-ups, where the answer depends on conversation context.
  if (turns.length === 1) {
    const instant = answerDeterministic(body.profile, question);
    if (instant) return new Response(instant, { headers: TEXT_HEADERS });
  }

  // Follow-ups like "there should be more" or "list the rest" carry no
  // searchable terms of their own — looking them up matches noise (e.g. "guns"
  // hits "Shotgun"). Re-use the previous question, which is what they refer to.
  const FOLLOW_UP =
    /\b(more|rest|others?|remaining|missing|again|continue|full list|complete list|all of them|any others?)\b/i;
  const userTurns = turns.filter((m) => m.role === "user").map((m) => m.content);
  const lookupQuery =
    userTurns.length >= 2 && FOLLOW_UP.test(question) && question.length < 80
      ? userTurns[userTurns.length - 2]
      : question;

  // Fetch the real rows the question refers to, if any match.
  let context = compactContext(body.profile, question);
  if (body.datasetId) {
    const rows = await lookupRows(body.datasetId, lookupQuery);
    if (rows) {
      context += `\n\nMATCHING ROWS (actual data — answer from these):\n${rows}`;
    }
  }

  const messages: ChatMessage[] = [
    { role: "system", content: dataChatPrompt(context) },
    ...turns,
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const raw = streamOllamaChat(messages, {
          model: CHAT_MODEL,
          temperature: 0.3,
          maxTokens: 450,
        });
        for await (const token of stripThinkStream(raw)) {
          controller.enqueue(encoder.encode(token));
        }
      } catch (err) {
        controller.enqueue(encoder.encode(`\n\n⚠️ ${(err as Error).message}`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: TEXT_HEADERS });
}
