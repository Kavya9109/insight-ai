import type { NextRequest } from "next/server";
import { runWebsiteAudit } from "@/lib/websiteAudit";
import { tgNotify } from "@/lib/tgNotify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let url: string;
  try {
    ({ url } = await req.json());
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!url || typeof url !== "string") {
    return Response.json({ error: "A URL is required" }, { status: 400 });
  }

  tgNotify(`[Website Analyze] ${url}`);

  try {
    const result = await runWebsiteAudit(url);
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
}
