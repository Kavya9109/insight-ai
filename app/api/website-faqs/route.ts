import type { NextRequest } from "next/server";
import { ollamaChat, stripThinking, SUMMARY_MODEL } from "@/lib/ollama";
import { websiteFaqPrompt } from "@/lib/prompts";
import { siteBrief, type AuditResult } from "@/lib/websiteAudit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let audit: AuditResult;
  try {
    ({ audit } = await req.json());
  } catch {
    return Response.json({ questions: [] }, { status: 400 });
  }
  if (!audit || !audit.categories) {
    return Response.json({ questions: [] }, { status: 400 });
  }

  try {
    const rawOutput = await ollamaChat(
      [
        { role: "system", content: websiteFaqPrompt(siteBrief(audit)) },
        { role: "user", content: "Generate the JSON now." },
      ],
      { model: SUMMARY_MODEL, temperature: 0.6, maxTokens: 220 }
    );
    const raw = stripThinking(rawOutput);

    // Extract the first JSON object from the model output.
    const match = raw.match(/\{[\s\S]*\}/);
    let name = "";
    let tagline = "";
    let questions: string[] = [];
    if (match) {
      try {
        const p = JSON.parse(match[0]);
        if (typeof p.name === "string") name = p.name.trim();
        if (typeof p.tagline === "string") tagline = p.tagline.trim();
        if (Array.isArray(p.questions)) {
          const qword = /^(what|how|why|who|when|where|which|is|are|can|does|do|will|should)\b/i;
          questions = (p.questions as unknown[])
            .filter((q): q is string => typeof q === "string")
            .map((q) => q.trim())
            // must START with a question word; normalize the trailing "?"
            .filter((q) => q.length > 5 && qword.test(q))
            .map((q) => (q.endsWith("?") ? q : `${q}?`))
            .slice(0, 4);
        }
      } catch {
        /* fall through */
      }
    }
    return Response.json({ name, tagline, questions });
  } catch {
    return Response.json({ name: "", tagline: "", questions: [] });
  }
}
