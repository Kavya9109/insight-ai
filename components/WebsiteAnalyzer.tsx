"use client";

import { useState, useRef, useEffect } from "react";
import { motion, type Variants } from "framer-motion";
import {
  Globe,
  Sparkles,
  Loader2,
  XCircle,
  Search,
  Gauge,
  ShieldCheck,
  Eye,
  Smartphone,
  Server,
  Link2,
  Image as ImageIcon,
  FileText,
  Send,
  MessagesSquare,
  Target,
  Compass,
  Star,
  Layers,
  Zap,
  CircleDot,
} from "lucide-react";
import clsx from "clsx";
import { Markdown } from "@/components/Markdown";
import { SkeletonLines, AiThinking, ThinkingDots } from "@/components/Loading";

type CatKey = "seo" | "performance" | "security" | "accessibility" | "mobile";
type Category = { key: CatKey; label: string; score: number };
type Overview = {
  finalUrl: string;
  timingMs: number;
  htmlKB: number;
  title: string;
  siteName: string;
  faviconUrl: string;
  description: string;
  server: string | null;
  wordCount: number;
  links: { internal: number; external: number };
  images: number;
  requestsEstimate: number;
  https: boolean;
  blocked: boolean;
};
type Audit = { overview: Overview; overall: number; categories: Category[] };
type QA = { role: "user" | "assistant"; content: string };
type SummaryItem = { term: string; text: string };
type Summary = {
  lead: string;
  chips: string[];
  section: { title: string; items: SummaryItem[] };
  audience: { title: string; text: string };
};

const ITEM_ICONS = [Sparkles, Compass, Layers, Zap, Star, CircleDot];

// Staggered reveal so the description appears piece-by-piece, like it's being written.
const reveal: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.5, delayChildren: 0.1 } },
};
const revealItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: "easeOut" } },
};

const catIcon: Record<CatKey, typeof Globe> = {
  seo: Search,
  performance: Gauge,
  security: ShieldCheck,
  accessibility: Eye,
  mobile: Smartphone,
};

const FALLBACK_FAQS = [
  "What is this website and who runs it?",
  "What is the main purpose of this site?",
  "How could it be improved?",
];

function scoreColor(s: number) {
  if (s >= 80) return "text-success";
  if (s >= 50) return "text-warning";
  return "text-danger";
}
function ringColor(s: number) {
  if (s >= 80) return "var(--success)";
  if (s >= 50) return "var(--warning)";
  return "var(--danger)";
}

export function WebsiteAnalyzer({ initialUrl }: { initialUrl?: string }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [audit, setAudit] = useState<Audit | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [qa, setQa] = useState<QA[]>([]);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [faqs, setFaqs] = useState<string[]>(FALLBACK_FAQS);
  const [faqLoading, setFaqLoading] = useState(false);
  const [brief, setBrief] = useState<{ name: string; tagline: string }>({ name: "", tagline: "" });
  const [favOk, setFavOk] = useState(true);

  async function run(targetUrl?: string) {
    const target = (targetUrl ?? url).trim();
    if (!target || loading) return;
    if (targetUrl && targetUrl !== url) setUrl(targetUrl);
    setLoading(true);
    setError("");
    setAudit(null);
    setSummary(null);
    setQa([]);
    setFaqs(FALLBACK_FAQS);
    setBrief({ name: "", tagline: "" });
    setFavOk(true);
    try {
      const res = await fetch("/api/analyze-website", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      const data: Audit = await res.json();
      if (!res.ok) throw new Error((data as unknown as { error: string }).error || "Analysis failed");
      // Show scores immediately, fire AI calls in background (non-blocking)
      setAudit(data);
      getSummary(data);
      getFaqs(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function getSummary(data: Audit) {
    setSummaryLoading(true);
    setSummary(null);
    try {
      const res = await fetch("/api/website-recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audit: data }),
      });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || "Could not generate summary");
      setSummary(json as Summary);
    } catch (e) {
      setSummary({
        lead: `⚠️ ${(e as Error).message}`,
        chips: [],
        section: { title: "", items: [] },
        audience: { title: "", text: "" },
      });
    } finally {
      setSummaryLoading(false);
    }
  }

  async function getFaqs(data: Audit) {
    setFaqLoading(true);
    try {
      const res = await fetch("/api/website-faqs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audit: data }),
      });
      const json = await res.json();
      if (Array.isArray(json.questions) && json.questions.length) {
        setFaqs(json.questions.slice(0, 4));
      }
      setBrief({ name: json.name || "", tagline: json.tagline || "" });
    } catch {
      /* keep fallback faqs */
    } finally {
      setFaqLoading(false);
    }
  }

  async function sendQuestion(text: string) {
    const q = text.trim();
    if (!q || asking || !audit) return;
    const history: QA[] = [...qa, { role: "user", content: q }];
    setQa([...history, { role: "assistant", content: "" }]);
    setAsk("");
    setAsking(true);
    try {
      const res = await fetch("/api/website-ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audit, messages: history }),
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
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: full };
          return copy;
        });
      }
    } catch (e) {
      setQa((m) => {
        const copy = [...m];
        copy[copy.length - 1] = { role: "assistant", content: `⚠️ ${(e as Error).message}` };
        return copy;
      });
    } finally {
      setAsking(false);
    }
  }

  const chatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" });
  }, [qa]);

  // The moment analysis starts (and when results arrive), glide down past the input.
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (loading || audit) {
      setTimeout(
        () => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        100
      );
    }
  }, [loading, audit]);

  // Auto-run when opened with a URL (e.g. from the chat assistant deep-link).
  const ranInitial = useRef(false);
  useEffect(() => {
    if (initialUrl && !ranInitial.current) {
      ranInitial.current = true;
      run(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  const o = audit?.overview;
  const hostname = o ? o.finalUrl.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") : "";
  const looksLikeDomain = (s: string) => !s || s === hostname || /^[^\s]+\.[a-z]{2,}$/i.test(s);
  const looksJunky = (s: string) =>
    /^(error|errors|forbidden|access denied|sign in|log in|login|just a moment|untitled|page not found|not found|loading|redirecting|bad request|service unavailable|\d{3})\b/i.test(s);
  const aiName = (brief.name || "").trim();
  // Trust the page's own title only when we actually read the page AND the title
  // is a real name. Otherwise fall back to the AI-derived name, then the brand.
  const pageName =
    o && !o.blocked && !looksLikeDomain(o.siteName) && !looksJunky(o.siteName)
      ? o.siteName
      : "";
  const displayTitle = pageName || aiName || (o ? o.siteName : "") || hostname;
  // Prefer the AI's English tagline (meta descriptions are often localized/foreign)
  const displayDesc = o ? brief.tagline || o.description : "";

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Input */}
      <div className="card p-6 md:p-7">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl brand-gradient text-white shadow-md shadow-brand/20">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Analyze a website</h2>
            <p className="text-sm text-muted">
              SEO, performance, security, accessibility, mobile & the tech behind it.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <div className="field-inset flex flex-1 items-center gap-2.5 rounded-2xl border border-border bg-surface-2 px-4 transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-[var(--ring)]">
            <Globe className="h-4 w-4 text-muted" />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && run()}
              placeholder="example.com"
              className="w-full bg-transparent py-3.5 text-sm text-foreground placeholder:text-muted focus:outline-none"
            />
          </div>
          <button
            onClick={() => run()}
            disabled={loading || !url.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl btn-brand px-6 py-3.5 text-sm font-semibold disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading ? "Analyzing…" : "Run analysis"}
          </button>
        </div>
        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            <XCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}
      </div>

      {/* Instant loading placeholder — appears the moment analysis starts */}
      {loading && (
        <div ref={resultsRef} className="card scroll-mt-4 p-6">
          <AiThinking
            messages={[
              "Fetching the website…",
              "Reading the page…",
              "Checking SEO & meta…",
              "Inspecting security headers…",
              "Auditing performance…",
              "Looking it up…",
              "Preparing your results…",
            ]}
          />
          <div className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center gap-2">
                <div className="shimmer h-14 w-14 rounded-full" />
                <div className="shimmer h-2.5 w-12 rounded-full" />
              </div>
            ))}
          </div>
          <div className="mt-6">
            <SkeletonLines lines={3} />
          </div>
        </div>
      )}

      {audit && o && (
        <>
          {!loading && <div ref={resultsRef} className="scroll-mt-4" />}
          {/* Hero: what the site is + overall score + compact category scores */}
          <div className="card overflow-hidden">
            <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
              <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-white">
                {favOk && o.faviconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={o.faviconUrl}
                    alt=""
                    className="h-7 w-7 object-contain"
                    onError={() => setFavOk(false)}
                  />
                ) : (
                  <span className="grid h-full w-full place-items-center brand-gradient">
                    <Globe className="h-6 w-6 text-white" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-semibold text-foreground">
                  {displayTitle || hostname}
                </h3>
                {displayDesc && (
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted">{displayDesc}</p>
                )}
                <a
                  href={o.finalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 inline-block max-w-full truncate text-xs text-brand hover:underline"
                >
                  {o.finalUrl}
                </a>
              </div>
              <div className="flex shrink-0 items-center gap-3 sm:flex-col">
                <ScoreRing score={audit.overall} size={88} />
                <span className="text-xs font-medium text-muted">Overall score</span>
              </div>
            </div>

            {o.blocked && (
              <div className="flex items-start gap-2 border-t border-border bg-warning/5 px-6 py-3 text-xs text-warning">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  We couldn&apos;t fully read this page — it may be login-gated,
                  bot-protected, or rendered with JavaScript. The description uses
                  trusted background info, and the scores below are based on limited
                  data, so treat them as approximate.
                </span>
              </div>
            )}

            {/* single compact row of all category scores */}
            <div className="grid grid-cols-5 border-t border-border">
              {audit.categories.map((c) => {
                const Icon = catIcon[c.key];
                return (
                  <div
                    key={c.key}
                    className="flex flex-col items-center gap-0.5 border-l border-border py-3 first:border-l-0"
                  >
                    <Icon className="h-4 w-4 text-muted" />
                    <span className={clsx("text-lg font-bold leading-none", scoreColor(c.score))}>
                      {c.score}
                    </span>
                    <span className="text-[11px] text-muted">{c.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
              <Stat icon={Server} label="Server" value={o.server || "Unknown"} />
              <Stat icon={Gauge} label="Response" value={`${o.timingMs} ms`} />
              <Stat icon={FileText} label="Words" value={`${o.wordCount}`} />
              <Stat icon={Link2} label="Links" value={`${o.links.internal}/${o.links.external}`} />
              <Stat icon={ImageIcon} label="Images" value={`${o.images}`} />
              <Stat icon={Gauge} label="Requests" value={`~${o.requestsEstimate}`} />
              <Stat icon={ShieldCheck} label="HTTPS" value={o.https ? "Yes" : "No"} />
              <Stat icon={FileText} label="HTML" value={`${o.htmlKB} KB`} />
            </div>
          </div>

          {/* AI Summary — rich structured description */}
          <div className="card p-6">
            <div className="mb-3 flex items-center gap-2">
              <div className="grid h-7 w-7 place-items-center rounded-lg brand-gradient text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">What this website is</h3>
            </div>

            {summary ? (
              <motion.div className="space-y-4" variants={reveal} initial="hidden" animate="show">
                {summary.lead && (
                  <motion.p variants={revealItem} className="text-sm leading-relaxed text-foreground">
                    {summary.lead}
                  </motion.p>
                )}

                {summary.chips.length > 0 && (
                  <motion.div variants={revealItem} className="flex flex-wrap gap-2">
                    {summary.chips.map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand"
                      >
                        {c}
                      </span>
                    ))}
                  </motion.div>
                )}

                {summary.section.items.length > 0 && (
                  <motion.div variants={revealItem}>
                    <div className="mb-2.5 flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-brand" />
                      <span className="text-sm font-semibold text-foreground">
                        {summary.section.title}
                      </span>
                    </div>
                    <div className="grid gap-2.5">
                      {summary.section.items.map((it, i) => {
                        const Icon = ITEM_ICONS[i % ITEM_ICONS.length];
                        return (
                          <div key={i} className="flex items-start gap-2.5 text-sm leading-relaxed">
                            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                            <span>
                              {it.term && (
                                <span className="font-semibold text-foreground">{it.term}</span>
                              )}
                              {it.term && it.text ? " — " : ""}
                              <span className="text-muted">{it.text}</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {summary.audience.text && (
                  <motion.div
                    variants={revealItem}
                    className="flex items-start gap-2.5 border-t border-border pt-4"
                  >
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {summary.audience.title || "Who it's for"}
                      </div>
                      <div className="text-sm text-muted">{summary.audience.text}</div>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            ) : summaryLoading ? (
              <div className="space-y-4">
                <AiThinking
                  messages={[
                    "Reading the page…",
                    "Understanding the content…",
                    "Identifying what it does…",
                    "Checking the tech & signals…",
                    "Connecting the dots…",
                    "Writing the description…",
                    "Polishing it up…",
                  ]}
                />
                <SkeletonLines lines={3} />
              </div>
            ) : (
              <p className="text-sm text-muted">Description will appear here.</p>
            )}
          </div>

          {/* Ask about this website — wide chat box (right after the summary) */}
          <div className="card flex flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
              <div className="grid h-8 w-8 place-items-center rounded-lg brand-gradient text-white">
                <MessagesSquare className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground">Ask about this website</h3>
                <p className="text-[11px] text-muted">Powered by local AI · grounded in this audit</p>
              </div>
            </div>

            <div ref={chatRef} className="max-h-[26rem] min-h-[12rem] flex-1 overflow-y-auto p-5">
              {qa.length === 0 ? (
                <div className="flex h-full flex-col justify-center">
                  <p className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted">
                    Suggested questions
                    {faqLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {faqs.map((s) => (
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
                placeholder="Ask anything about this site…"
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

function Stat({ icon: Icon, label, value }: { icon: typeof Globe; label: string; value: string }) {
  return (
    <div className="bg-surface p-3">
      <div className="flex items-center gap-1.5 text-[11px] text-muted">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-0.5 truncate text-sm font-semibold text-foreground" title={value}>
        {value}
      </div>
    </div>
  );
}

function ScoreRing({ score, size }: { score: number; size: number }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (score / 100) * c;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={ringColor(score)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          fill="none"
        />
      </svg>
      <span
        className={clsx("absolute font-bold", scoreColor(score))}
        style={{ fontSize: size / 3.5 }}
      >
        {score}
      </span>
    </div>
  );
}
