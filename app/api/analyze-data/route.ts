import type { NextRequest } from "next/server";
import { spawn } from "node:child_process";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ollamaChat, CHAT_MODEL } from "@/lib/ollama";
import { dataChartDesignPrompt } from "@/lib/prompts";
import { profileToContext, type DatasetProfile, type ColumnProfile } from "@/lib/dataAnalysis";
import { datasetPath, sweepOldDatasets } from "@/lib/datasetStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;
const PYTHON = process.env.PYTHON_BIN || "python3";
const SCRIPT = path.join(process.cwd(), "analytics", "analyze.py");
const CHART_TYPES = ["line", "area", "bar", "grouped_bar", "pie", "box", "histogram", "scatter", "heatmap"];

function runPython(args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON, [SCRIPT, ...args]);
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error("Analysis timed out."));
    }, 60_000);
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", (d) => (err += d));
    proc.on("error", (e) =>
      reject(new Error(`Couldn't start Python ("${PYTHON}"). Is it installed? ${e.message}`))
    );
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (out.trim()) resolve(out);
      else reject(new Error(err.trim() || `Python exited with code ${code}`));
    });
    if (input !== undefined) {
      proc.stdin.write(input);
      proc.stdin.end();
    }
  });
}

type Spec = {
  type: string;
  x?: string;
  y?: string | string[];
  agg?: string;
  title?: string;
  caption?: string;
};

/** Ask the AI to design charts, then keep only valid specs. */
async function designCharts(profile: DatasetProfile): Promise<Spec[]> {
  const colNames = new Set(profile.columns.map((c) => c.name));
  const colsExist = (v: unknown) =>
    typeof v === "string"
      ? colNames.has(v)
      : Array.isArray(v) && v.every((s) => typeof s === "string" && colNames.has(s));

  let specs: Spec[] = [];
  try {
    const raw = await ollamaChat(
      [
        { role: "system", content: dataChartDesignPrompt(profileToContext(profile)) },
        { role: "user", content: "Return the JSON now." },
      ],
      { model: CHAT_MODEL, temperature: 0.3, maxTokens: 250 }
    );
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed.charts)) specs = parsed.charts;
    }
  } catch {
    /* fall back below */
  }

  const valid = specs.filter(
    (s) =>
      s &&
      CHART_TYPES.includes(s.type) &&
      (s.type === "heatmap" || colsExist(s.x) || colsExist(s.y))
  );
  return valid.length ? valid.slice(0, 5) : fallbackSpecs(profile.columns);
}

/** Deterministic charts if the AI returns nothing usable. */
function fallbackSpecs(columns: ColumnProfile[]): Spec[] {
  const date = columns.find((c) => c.type === "date");
  const nums = columns.filter((c) => c.type === "number");
  const dim = columns.find((c) => ["category", "boolean", "text"].includes(c.type) && c.unique >= 2);
  const specs: Spec[] = [];
  if (date && nums[0]) specs.push({ type: "line", x: date.name, y: nums[0].name, agg: "sum", title: `${nums[0].name} over time` });
  if (dim && nums[0]) specs.push({ type: "bar", x: dim.name, y: nums[0].name, agg: "sum", title: `Top ${dim.name} by ${nums[0].name}` });
  if (dim && nums[0]) specs.push({ type: "pie", x: dim.name, y: nums[0].name, agg: "sum", title: `${nums[0].name} share by ${dim.name}` });
  if (nums.length >= 3) specs.push({ type: "heatmap", title: "Correlation heatmap" });
  return specs;
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Expected a file upload" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file provided" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "File is too large (max 15 MB)" }, { status: 413 });
  if (!/\.(csv|xlsx|xls)$/.test(file.name.toLowerCase()))
    return Response.json({ error: "Please upload a .csv, .xlsx or .xls file" }, { status: 415 });

  const ext = path.extname(file.name) || ".csv";
  const datasetId = crypto.randomUUID();
  const tmp = datasetPath(datasetId, ext);

  try {
    await sweepOldDatasets();
    await writeFile(tmp, Buffer.from(await file.arrayBuffer()));

    // Phase 1: single Python call — profile + auto charts in one process (fast path).
    // Pass "" so Python's stdin.read() returns immediately instead of blocking.
    const result: DatasetProfile & { charts?: DatasetProfile["charts"] } = JSON.parse(
      await runPython(["full", tmp, file.name], "")
    );
    if ((result as unknown as { error?: string }).error) {
      return Response.json({ error: (result as unknown as { error: string }).error }, { status: 422 });
    }

    // Phase 2 (opt-in): let the AI redesign the charts. Deterministic rules in
    // analyze.py already cover date→line, category→bar, 2 nums→scatter, 3+→heatmap,
    // so this whole inference round-trip is skipped by default. Enable with
    // AI_CHART_DESIGN=1 when dataset semantics genuinely need interpretation.
    if (process.env.AI_CHART_DESIGN === "1") {
      try {
        const aiSpecs = await designCharts(result);
        if (aiSpecs.length) {
          const rendered = JSON.parse(await runPython(["render", tmp, file.name], JSON.stringify(aiSpecs)));
          if (Array.isArray(rendered.charts) && rendered.charts.length) {
            result.charts = rendered.charts;
          }
        }
      } catch {
        /* keep the deterministic charts */
      }
    }

    // Keep the file so "chat with your data" can look up real rows later.
    // sweepOldDatasets() above expires it after DATASET_TTL_MS.
    return Response.json({ ...result, datasetId });
  } catch (e) {
    unlink(tmp).catch(() => {});
    return Response.json({ error: (e as Error).message || "Couldn't analyze the file" }, { status: 422 });
  }
}
