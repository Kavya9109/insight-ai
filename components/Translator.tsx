"use client";

import { useEffect, useRef, useState } from "react";
import {
  Languages,
  Loader2,
  ArrowLeftRight,
  Copy,
  Check,
  X,
  ChevronDown,
  Search,
} from "lucide-react";
import clsx from "clsx";
import { LANGUAGES, LANG_NAME } from "@/lib/languages";

const NAME_OF = LANG_NAME;
const MAX = 5000;

export function Translator() {
  const [text, setText] = useState("");
  const [target, setTarget] = useState("hin_Deva");
  const [output, setOutput] = useState("");
  const [detected, setDetected] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const reqId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  // Debounced auto-translate. Any edit to the text or target immediately
  // cancels the in-flight request (so a deleted/edited input can never land a
  // stale translation) and starts a fresh one.
  useEffect(() => {
    // Cancel whatever was running/queued for the previous input.
    abortRef.current?.abort();
    reqId.current += 1;
    const id = reqId.current;

    const src = text.trim();
    if (!src) {
      setOutput("");
      setDetected("");
      setError("");
      setLoading(false);
      return;
    }

    // Show "Translating…" right away, even during the debounce window.
    setLoading(true);
    setError("");

    const t = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: src, target }),
          signal: controller.signal,
        });
        const json = await res.json();
        if (id !== reqId.current) return; // superseded
        if (!res.ok || json.error) throw new Error(json.error || "Translation failed");
        setOutput(json.translation || "");
        setDetected(json.detected || "");
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // cancelled — ignore
        if (id === reqId.current) setError((e as Error).message);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 550);

    return () => clearTimeout(t);
  }, [text, target]);

  function swap() {
    if (!output) return;
    const prevDetected = detected;
    setText(output);
    setOutput(text);
    if (prevDetected && NAME_OF[prevDetected]) setTarget(prevDetected);
  }

  async function copyOut() {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="card p-6 md:p-7">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl brand-gradient text-white shadow-md shadow-brand/20">
            <Languages className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Translator</h2>
            <p className="text-sm text-muted">
              200 languages · auto-detects the source · runs privately on local AI.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr]">
          {/* Source pane */}
          <div className="flex flex-col rounded-2xl border border-border bg-surface-2 transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-[var(--ring)]">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                Detect language
                {detected && (
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
                    {NAME_OF[detected] || detected}
                  </span>
                )}
              </span>
              {text && (
                <button
                  onClick={() => setText("")}
                  className="text-muted transition-colors hover:text-foreground"
                  aria-label="Clear"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              placeholder="Enter or paste text…"
              rows={7}
              className="w-full flex-1 resize-none bg-transparent px-4 py-3.5 text-[15px] leading-relaxed text-foreground placeholder:text-muted focus:outline-none focus-visible:outline-none"
            />
            <div className="px-4 pb-2 text-right text-[11px] text-muted">
              {text.length}/{MAX}
            </div>
          </div>

          {/* Swap */}
          <div className="flex items-center justify-center">
            <button
              onClick={swap}
              disabled={!output}
              className="grid h-10 w-10 place-items-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-brand hover:text-brand disabled:opacity-40"
              aria-label="Swap languages"
              title="Swap"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          {/* Target pane */}
          <div className="flex flex-col rounded-2xl border border-border bg-surface-2">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <LangPicker value={target} onChange={setTarget} />
              <div className="flex items-center gap-2">
                {loading && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
                {output && !loading && (
                  <button
                    onClick={copyOut}
                    className="text-muted transition-colors hover:text-foreground"
                    aria-label="Copy translation"
                  >
                    {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                  </button>
                )}
              </div>
            </div>
            <div
              className={clsx(
                "min-h-[11.5rem] flex-1 whitespace-pre-wrap px-4 py-3.5 text-[15px] leading-relaxed",
                output && !loading ? "text-foreground" : "text-muted"
              )}
            >
              {error ? (
                <span className="text-danger">⚠️ {error}</span>
              ) : loading ? (
                <TranslatingIndicator />
              ) : (
                output || "Translation"
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Animated "Translating…" state shown in the output pane while a request runs. */
function TranslatingIndicator() {
  return (
    <div className="space-y-3">
      <div className="inline-flex items-center gap-2 text-sm font-medium text-brand">
        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
        Translating
        <span className="inline-flex gap-0.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="inline-block h-1 w-1 rounded-full bg-brand"
              style={{ animation: `tdot 1s ${i * 0.15}s ease-in-out infinite` }}
            />
          ))}
        </span>
      </div>
      {/* Shimmer lines hint that text is coming */}
      <div className="space-y-2">
        <div className="shimmer h-3 w-11/12 rounded-full" />
        <div className="shimmer h-3 w-4/5 rounded-full" />
        <div className="shimmer h-3 w-2/3 rounded-full" />
      </div>
      <style>{`@keyframes tdot{0%,100%{opacity:.3;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}`}</style>
    </div>
  );
}

/** Searchable language dropdown — type to filter all 200 languages. */
function LangPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const needle = q.trim().toLowerCase();
  const list = needle
    ? LANGUAGES.filter((l) => l.name.toLowerCase().includes(needle))
    : LANGUAGES;

  function pick(code: string) {
    onChange(code);
    setOpen(false);
    setQ("");
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-lg text-sm font-semibold text-brand focus:outline-none focus-visible:outline-none"
      >
        {LANG_NAME[value] || value}
        <ChevronDown className={clsx("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-80 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl ring-1 ring-black/[0.03]">
          {/* Search field — pill with its own surface + focus ring */}
          <div className="p-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2.5 transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-[var(--ring)]">
              <Search className="h-4 w-4 shrink-0 text-muted" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && list[0]) pick(list[0].code);
                  if (e.key === "Escape") setOpen(false);
                }}
                placeholder="Search languages…"
                className="w-full bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none focus-visible:outline-none"
              />
              {q && (
                <button
                  onClick={() => setQ("")}
                  className="shrink-0 text-muted transition-colors hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Results */}
          <div className="max-h-72 overflow-y-auto px-1.5 pb-1.5">
            {list.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-muted">
                No language found
              </div>
            ) : (
              list.map((l) => {
                const active = l.code === value;
                return (
                  <button
                    key={l.code}
                    onClick={() => pick(l.code)}
                    className={clsx(
                      "flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors",
                      active
                        ? "bg-brand-soft font-semibold text-brand"
                        : "text-foreground hover:bg-surface-2"
                    )}
                  >
                    {l.name}
                    {active && <Check className="h-4 w-4 shrink-0 text-brand" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
