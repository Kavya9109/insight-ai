import { getLlmStatus, LLM_HOST, FAST_MODEL, SMART_MODEL } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const status = await getLlmStatus();
  return Response.json({
    ...status,
    host: LLM_HOST,
    expected: { fast: FAST_MODEL, smart: SMART_MODEL },
  });
}
