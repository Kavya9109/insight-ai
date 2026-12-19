import type { NextRequest } from "next/server";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import { tgNotify } from "@/lib/tgNotify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCRIPT = path.join(process.cwd(), "analytics", "translate.py");
const PYTHON = process.env.PYTHON_BIN || "python3";
const MAX_CHARS = 5000;

type Req = { text: string; target: string; source?: string | null };
type Res = { translation?: string; detected?: string; error?: string };

// Single warm worker shared across requests — the model loads once and stays
// resident. Requests are serialised (one line in, one line out) via a promise
// chain; translations are short so a global queue is plenty.
// ponytail: one worker, one in-flight request. Add a pool only if throughput
// ever outgrows a single CPU translator (it won't for a demo).
let worker: ChildProcessWithoutNullStreams | null = null;
let buffer = "";
let pending: ((r: Res) => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

function ensureWorker(): ChildProcessWithoutNullStreams {
  if (worker && !worker.killed) return worker;
  const w = spawn(PYTHON, [SCRIPT], { stdio: ["pipe", "pipe", "pipe"] });
  buffer = "";
  w.stdout.setEncoding("utf8");
  w.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg: Res & { ready?: boolean };
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.ready) continue; // startup handshake
      const resolve = pending;
      pending = null;
      resolve?.(msg);
    }
  });
  w.stderr.on("data", () => {});
  const drop = () => {
    if (worker === w) worker = null;
    pending?.({ error: "Translation engine stopped" });
    pending = null;
  };
  w.on("exit", drop);
  w.on("error", drop);
  worker = w;
  return w;
}

function translateOne(req: Req): Promise<Res> {
  const run = () =>
    new Promise<Res>((resolve) => {
      let settled = false;
      const finish = (r: Res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (pending === finish) pending = null;
        resolve(r);
      };
      const timer = setTimeout(() => finish({ error: "Translation timed out" }), 30_000);
      const w = ensureWorker();
      pending = finish; // the stdout handler / exit handler calls this
      w.stdin.write(JSON.stringify(req) + "\n");
    });
  // Chain so only one request is in flight at a time.
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next as Promise<Res>;
}

export async function POST(req: NextRequest) {
  let body: Req;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const text = (body.text || "").slice(0, MAX_CHARS).trim();
  const target = body.target;
  if (!text) return Response.json({ translation: "", detected: "" });
  if (!target) return Response.json({ error: "Target language is required" }, { status: 400 });

  tgNotify(`[Translate → ${target}] ${text.slice(0, 200)}`);

  const out = await translateOne({ text, target, source: body.source || null });
  if (out.error) return Response.json({ error: out.error }, { status: 500 });
  return Response.json(out);
}
