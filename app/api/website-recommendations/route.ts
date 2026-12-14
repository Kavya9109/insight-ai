import type { NextRequest } from "next/server";
import { ollamaChat, stripThinking, SUMMARY_MODEL } from "@/lib/ollama";
import { websiteAuditPrompt } from "@/lib/prompts";
import { siteBrief, type AuditResult } from "@/lib/websiteAudit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Item = { term: string; text: string };
type Summary = {
  lead: string;
  chips: string[];
  section: { title: string; items: Item[] };
  audience: { title: string; text: string };
};

function str(v: unknown, max = 400): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/**
 * Small models sometimes describe a brand from the prompt's format example
 * instead of the site being audited. Verify the summary actually refers to
 * THIS site before showing it — a confidently wrong description is worse
 * than none.
 */
function isAboutThisSite(lead: string, audit: AuditResult): boolean {
  if (!lead) return false;
  const text = lead.toLowerCase();

  // Registrable label, e.g. twitch.tv -> "twitch"
  let brand = "";
  try {
    const host = new URL(audit.overview.finalUrl).hostname.replace(/^www\./, "");
    const parts = host.split(".");
    brand = (parts.length >= 2 ? parts[parts.length - 2] : parts[0]).toLowerCase();
  } catch {
    /* fall through to site name check */
  }

  const name = (audit.overview.siteName || "").toLowerCase().trim();
  // The first word of the site name is usually the brand ("Twitch — ..." -> twitch)
  const nameWord = name.split(/[\s—–|:,]/)[0];

  return (
    (brand.length >= 3 && text.includes(brand)) ||
    (nameWord.length >= 3 && text.includes(nameWord))
  );
}

function normalize(parsed: Record<string, unknown>): Summary {
  const sectionRaw = (parsed.section ?? {}) as Record<string, unknown>;
  const audienceRaw = (parsed.audience ?? {}) as Record<string, unknown>;
  const PLACEHOLDER = /bold lead|short explanation|feature name|^term$|^feature$|2-3 word/i;
  const items = Array.isArray(sectionRaw.items)
    ? (sectionRaw.items as unknown[])
        .map((it) => {
          const o = (it ?? {}) as Record<string, unknown>;
          let term = str(o.term, 60);
          const text = str(o.text, 220);
          // Strip placeholder terms the model may echo verbatim.
          if (PLACEHOLDER.test(term)) term = "";
          return { term, text };
        })
        .filter((i) => i.text && !PLACEHOLDER.test(i.text))
        .slice(0, 6)
    : [];
  const chips = Array.isArray(parsed.chips)
    ? (parsed.chips as unknown[]).map((c) => str(c, 40)).filter(Boolean).slice(0, 4)
    : [];
  return {
    lead: str(parsed.lead, 1400),
    chips,
    section: { title: str(sectionRaw.title, 40) || "Highlights", items },
    audience: { title: str(audienceRaw.title, 40) || "Who it's for", text: str(audienceRaw.text, 300) },
  };
}

export async function POST(req: NextRequest) {
  let audit: AuditResult;
  try {
    ({ audit } = await req.json());
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!audit || !audit.categories) {
    return Response.json({ error: "Audit data is required" }, { status: 400 });
  }

  try {
    const rawOutput = await ollamaChat(
      [
        { role: "system", content: websiteAuditPrompt(siteBrief(audit)) },
        { role: "user", content: "Return the JSON now." },
      ],
      { model: SUMMARY_MODEL, temperature: 0.25, maxTokens: 900 }
    );
    const raw = stripThinking(rawOutput);

    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const summary = normalize(JSON.parse(match[0]));
        // Drop hallucinated descriptions of some other brand entirely.
        if (summary.lead && isAboutThisSite(summary.lead, audit)) {
          return Response.json(summary);
        }
      } catch {
        /* fall through to honest fallback */
      }
    }
    // Either no JSON, or the model described the wrong site. Say nothing
    // rather than something false.
    return Response.json({
      lead: "",
      chips: [],
      section: { title: "Highlights", items: [] },
      audience: { title: "", text: "" },
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
