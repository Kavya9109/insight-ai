"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  XCircle,
  Table2,
  Rows3,
  Columns3,
  BarChart3,
  AlertTriangle,
  MessagesSquare,
  Send,
  Check,
} from "lucide-react";
import clsx from "clsx";
import { Markdown } from "@/components/Markdown";
import { PlotlyChart } from "@/components/PlotlyChart";
import { SkeletonLines, AiThinking, ThinkingDots } from "@/components/Loading";
import type { DatasetProfile as Profile, PlotlyChart as ChartSpec } from "@/lib/dataAnalysis";

// Steps timed across the profiling pass (~8s: one Python process, no AI call).
const LOAD_STEPS = [
  { label: "Reading & parsing your file",     at: 0 },
  { label: "Detecting column types",          at: 1200 },
  { label: "Profiling statistics & patterns", at: 2600 },
  { label: "Detecting anomalies & outliers",  at: 4200 },
  { label: "Choosing the best charts",        at: 5600 },
  { label: "Rendering visualizations",        at: 7000 },
];

const TIPS = [
  "💡 AI reads your column names to understand what your data is about.",
  "📊 Charts are chosen based on your data types — dates, numbers, categories.",
  "🔍 Outlier detection uses the IQR method — the same technique used by statisticians.",
  "🤖 The AI is grounded in your real numbers — it never invents statistics.",
  "⚡ Everything runs locally — your data never leaves your machine.",
  "📈 Time-series data? Insight AI auto-detects date columns and builds trend lines.",
  "🧠 The AI reads the full dataset profile before writing a single word of insight.",
];

const BAR_HEIGHTS = [45, 70, 30, 85, 50, 75, 40, 90, 35, 60, 55, 80];
const TOTAL_MS = 9000;

function DataLoadingState() {
  const [elapsed, setElapsed] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => setElapsed(Date.now() - start), 120);
    const tipT = setInterval(() => setTipIdx((i) => (i + 1) % TIPS.length), 5000);
    return () => { clearInterval(tick); clearInterval(tipT); };
  }, []);

  const activeStep = (() => {
    for (let i = LOAD_STEPS.length - 1; i >= 0; i--)
      if (elapsed >= LOAD_STEPS[i].at) return i;
    return 0;
  })();

  const progress = Math.min((elapsed / TOTAL_MS) * 100, 97);

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4 py-2">

      {/* Animated bar chart preview */}
      <div className="flex h-14 w-full items-end justify-center gap-1">
        {BAR_HEIGHTS.map((h, i) => (
          <motion.div
            key={i}
            className="rounded-t brand-gradient opacity-75"
            style={{ width: 14 }}
            animate={{ height: [`${h * 0.4}%`, `${h}%`, `${Math.max(h - 25, 15)}%`, `${h}%`] }}
            transition={{ duration: 1.6 + i * 0.15, repeat: Infinity, ease: "easeInOut", delay: i * 0.1 }}
          />
        ))}
      </div>

      {/* Progress bar */}
      <div className="w-full overflow-hidden rounded-full bg-surface-2" style={{ height: 6 }}>
        <motion.div
          className="h-full rounded-full brand-gradient"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        />
      </div>

      {/* Steps */}
      <div className="w-full space-y-1.5">
        {LOAD_STEPS.map((step, i) => {
          const done = i < activeStep;
          const active = i === activeStep;
          return (
            <motion.div
              key={step.label}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: i <= activeStep ? 1 : 0.28, x: 0 }}
              transition={{ delay: i * 0.08, duration: 0.25 }}
              className="flex items-center gap-2"
            >
              <span className={clsx(
                "grid h-4 w-4 shrink-0 place-items-center rounded-full transition-all duration-500",
                done ? "bg-success text-white" : active ? "brand-gradient text-white" : "bg-surface-2"
              )}>
                {done ? (
                  <Check className="h-2.5 w-2.5" />
                ) : active ? (
                  <motion.span
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
                    className="block h-2.5 w-2.5 rounded-full border-2 border-white border-t-transparent"
                  />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-muted" />
                )}
              </span>
              <span className={clsx(
                "flex-1 text-[11px] font-medium transition-colors duration-300",
                done ? "text-success" : active ? "text-foreground" : "text-muted"
              )}>
                {step.label}
                {active && (
                  <motion.span animate={{ opacity: [1, 0, 1] }} transition={{ duration: 1, repeat: Infinity }}>…</motion.span>
                )}
              </span>
              {done && (
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-[10px] text-success">✓</motion.span>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Rotating tip */}
      <div className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2.5">
        <AnimatePresence mode="wait">
          <motion.p
            key={tipIdx}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.35 }}
            className="text-center text-[11px] leading-relaxed text-muted"
          >
            {TIPS[tipIdx]}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* Timer */}
      <p className="text-[11px] text-muted">{(elapsed / 1000).toFixed(0)}s elapsed</p>
    </div>
  );
}

type QA = { role: "user" | "assistant"; content: string };

const DATA_FAQS = [
  "What are the key trends?",
  "Which category performs best?",
  "Are there any anomalies?",
  "Summarize this dataset.",
];

export function DataAnalyzer() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [datasetId, setDatasetId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [insights, setInsights] = useState("");
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [charts, setCharts] = useState<ChartSpec[]>([]);
  const [qa, setQa] = useState<QA[]>([]);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" });
  }, [qa]);

  // When results arrive, scroll down to them (past the upload box).
  useEffect(() => {
    if (profile) {
      setTimeout(
        () => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        120
      );
    }
  }, [profile]);

  async function handleFile(file: File) {
    setLoading(true);
    setError("");
    setProfile(null);
    setInsights("");
    setCharts([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/analyze-data", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't analyze the file");
      setProfile(data);
      setDatasetId(data.datasetId || "");
      setCharts(Array.isArray(data.charts) ? data.charts : []);
      setQa([]);
      getInsights(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function getInsights(data: Profile) {
    setInsightsLoading(true);
    setInsights("");
    try {
      const res = await fetch("/api/data-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: data }),
      });
      if (!res.ok || !res.body) throw new Error("Could not generate insights");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        setInsights(full);
      }
    } catch (e) {
      setInsights(`⚠️ ${(e as Error).message}`);
    } finally {
      setInsightsLoading(false);
    }
  }

  async function sendQuestion(text: string) {
    const q = text.trim();
    if (!q || asking || !profile) return;
    const history: QA[] = [...qa, { role: "user", content: q }];
    setQa([...history, { role: "assistant", content: "" }]);
    setAsk("");
    setAsking(true);
    try {
      const res = await fetch("/api/data-ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, messages: history, datasetId }),
      });
      if (!res.ok || !res.body) throw new Error("Couldn't get an answer");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        setQa((m) => {
          const c = [...m];
          c[c.length - 1] = { role: "assistant", content: full };
          return c;
        });
      }
    } catch (e) {
      setQa((m) => {
        const c = [...m];
        c[c.length - 1] = { role: "assistant", content: `⚠️ ${(e as Error).message}` };
        return c;
      });
    } finally {
      setAsking(false);
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDrag(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Upload */}
      <div className="card p-6 md:p-7">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl brand-gradient text-white shadow-md shadow-brand/20">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Upload a dataset</h2>
            <p className="text-sm text-muted">
              Drop a CSV or Excel file — the AI picks the most useful charts and insights.
            </p>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          className={clsx(
            "dropzone mt-5 grid cursor-pointer place-items-center overflow-hidden rounded-2xl bg-surface-2 px-6 py-14 text-center",
            (drag || loading) && "dropzone-active"
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          {loading ? (
            <AnimatePresence>
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex w-full flex-col items-center py-4"
              >
                <DataLoadingState />
              </motion.div>
            </AnimatePresence>
          ) : (
            <>
              <div className="grid h-14 w-14 place-items-center rounded-2xl brand-gradient text-white shadow-md shadow-brand/20">
                <UploadCloud className="h-7 w-7" />
              </div>
              <p className="mt-4 text-sm font-medium text-foreground">Drag &amp; drop your file here</p>
              <p className="text-xs text-muted">or click to browse</p>
              <p className="mt-3 text-[11px] text-muted">Supports .csv, .xlsx, .xls (max 15 MB)</p>
            </>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            <XCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <p className="mt-3 text-center text-xs text-muted">
          No dataset?{" "}
          <a
            href="https://catalog.data.gov/?q="
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand underline-offset-2 hover:underline"
          >
            Grab any random from internet ↗
          </a>
        </p>
      </div>

      {profile && (
        <>
          <div ref={resultsRef} className="scroll-mt-4" />
          {/* Overview */}
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl brand-gradient text-white">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">{profile.fileName}</div>
                <div className="text-xs text-muted">Detected: {profile.datasetType}</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border">
              <Stat icon={Rows3} label="Rows" value={profile.rowCount.toLocaleString()} />
              <Stat icon={Columns3} label="Columns" value={String(profile.colCount)} />
              <Stat icon={Table2} label="Type" value={profile.datasetType} />
            </div>
          </div>

          {/* AI insights */}
          <div className="card p-6">
            <div className="mb-3 flex items-center gap-2">
              <div className="grid h-7 w-7 place-items-center rounded-lg brand-gradient text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">AI Insights</h3>
            </div>
            {insights ? (
              <Markdown>{insights}</Markdown>
            ) : insightsLoading ? (
              <div className="space-y-4">
                <AiThinking
                  messages={[
                    "Scanning the columns…",
                    "Crunching the numbers…",
                    "Spotting patterns…",
                    "Finding the outliers…",
                    "Connecting the dots…",
                    "Writing the insights…",
                    "Almost ready…",
                  ]}
                />
                <SkeletonLines lines={3} />
              </div>
            ) : (
              <p className="text-sm text-muted">Insights will appear here.</p>
            )}
          </div>

          {/* AI-designed charts */}
          {charts.length > 0 && (
            <div>
              <div className="mb-3 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-brand" />
                <h3 className="text-sm font-semibold text-foreground">Visualizations</h3>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {charts.map((c) => (
                  <PlotlyChart key={c.id} chart={c} />
                ))}
              </div>
            </div>
          )}

          {/* Anomalies */}
          {profile.anomalies && profile.anomalies.length > 0 && (
            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <h3 className="text-sm font-semibold text-foreground">Anomalies &amp; outliers</h3>
              </div>
              <div className="space-y-2">
                {profile.anomalies.map((a) => (
                  <div key={a.column} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-medium text-foreground">{a.column}</span>
                    <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs text-warning">
                      {a.count} outlier{a.count > 1 ? "s" : ""}
                    </span>
                    <span className="text-xs text-muted">
                      normal range {a.lower.toLocaleString()} – {a.upper.toLocaleString()}
                    </span>
                    <span className="text-xs text-muted">
                      · extreme: {a.examples.map((e) => e.toLocaleString()).join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chat with your data */}
          <div className="card flex flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
              <div className="grid h-8 w-8 place-items-center rounded-lg brand-gradient text-white">
                <MessagesSquare className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground">Chat with your data</h3>
                <p className="text-[11px] text-muted">Ask questions · answered from the real stats</p>
              </div>
            </div>

            <div ref={chatRef} className="max-h-[24rem] min-h-[10rem] flex-1 overflow-y-auto p-5">
              {qa.length === 0 ? (
                <div className="flex h-full flex-col justify-center">
                  <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Try asking
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {DATA_FAQS.map((s) => (
                      <button
                        key={s}
                        onClick={() => sendQuestion(s)}
                        className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-left text-sm text-foreground transition-colors hover:border-brand hover:bg-brand-soft"
                      >
                        <MessagesSquare className="h-4 w-4 shrink-0 text-brand" />
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {qa.map((m, i) => (
                    <div key={i} className={clsx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                      <div
                        className={clsx(
                          "rounded-2xl px-4 py-2.5",
                          m.role === "user" ? "max-w-[80%] bg-brand text-white" : "max-w-[90%] bg-surface-2"
                        )}
                      >
                        {m.role === "user" ? (
                          <p className="text-sm">{m.content}</p>
                        ) : m.content ? (
                          <Markdown>{m.content}</Markdown>
                        ) : (
                          <ThinkingDots />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-border p-3">
              <input
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendQuestion(ask)}
                placeholder="Ask anything about this dataset…"
                disabled={asking}
                className="flex-1 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60"
              />
              <button
                onClick={() => sendQuestion(ask)}
                disabled={asking || !ask.trim()}
                className="grid h-11 w-11 place-items-center rounded-xl btn-brand disabled:opacity-50"
              >
                {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Rows3; label: string; value: string }) {
  return (
    <div className="bg-surface p-3 text-center">
      <Icon className="mx-auto h-4 w-4 text-muted" />
      <div className="mt-1 truncate text-sm font-bold text-foreground" title={value}>
        {value}
      </div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  );
}
