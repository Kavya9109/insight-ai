"use client";

import { useState } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, Mail, Server, Zap, ShieldCheck, Info } from "lucide-react";

export function AboutModal() {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* ── Prominent hero banner button ── */}
      <motion.button
        onClick={() => setOpen(true)}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.97 }}
        className="relative mt-6 flex items-center gap-3 overflow-hidden rounded-2xl border-2 border-brand/40 bg-brand-soft px-6 py-3.5 shadow-lg shadow-brand/20"
      >
        {/* animated glow sweep */}
        <motion.span
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent"
          animate={{ translateX: ["−100%", "200%"] }}
          transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut" }}
        />
        <Info className="h-5 w-5 shrink-0 text-brand" />
        <span className="flex flex-col text-left leading-tight">
          <span className="text-sm font-bold text-brand">
            👆 Click here for more information
          </span>
          <span className="text-[11px] font-medium text-brand/70">
            No OpenAI · No OpenRouter · No cloud AI — 100% local open-source models
          </span>
        </span>
        <span className="ml-2 animate-bounce text-lg">→</span>
      </motion.button>

      {/* ── Backdrop ── */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />

            {/* ── Modal ── */}
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 340, damping: 28 }}
              className="fixed inset-x-4 bottom-4 top-4 z-50 mx-auto flex max-w-lg flex-col overflow-y-auto rounded-3xl border border-white/20 bg-surface/95 p-6 shadow-2xl backdrop-blur-2xl sm:inset-x-auto sm:inset-y-auto sm:left-1/2 sm:top-1/2 sm:w-[500px] sm:-translate-x-1/2 sm:-translate-y-1/2"
            >
              {/* Header */}
              <div className="relative flex flex-col items-center text-center">
                <button
                  onClick={() => setOpen(false)}
                  className="absolute right-0 top-0 grid h-8 w-8 place-items-center rounded-xl border border-border text-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
                <h2 className="display text-2xl font-bold text-foreground">
                  Insight <span className="brand-text">AI</span>
                </h2>
                <p className="mt-0.5 text-sm text-muted">Open-source · Self-hosted · 100% Private</p>
              </div>

              {/* ── BIG BOLD BANNER ── */}
              <div className="mt-5 rounded-2xl brand-gradient p-px shadow-lg shadow-brand/20">
                <div className="rounded-2xl bg-surface p-5">
                  <div className="flex items-center gap-2.5 mb-4">
                    <ShieldCheck className="h-6 w-6 shrink-0 text-brand" />
                    <p className="text-base font-black uppercase tracking-wide text-brand">
                      Zero Third-Party AI — Period.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-2 divide-y divide-border overflow-hidden">
                    <div className="flex items-center gap-3 px-4 py-3">
                      <span>🚫</span>
                      <span className="text-sm font-semibold text-foreground">No OpenAI, OpenRouter, Groq or any cloud AI API</span>
                    </div>
                    <div className="flex items-center gap-3 px-4 py-3 bg-danger/5">
                      <span>🚫</span>
                      <div>
                        <span className="text-sm font-bold text-danger">No Noupe AI</span>
                        <span className="text-xs text-muted ml-2">— not used for chatbot or anything</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5">
                    <span className="text-base">✅</span>
                    <p className="text-xs font-bold text-success">
                      100% open-source · self-hosted · your data never leaves our server
                    </p>
                  </div>
                </div>
              </div>

              {/* Models */}
              <div className="mt-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Models running locally on our VPS</h3>

                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3">
                  <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
                    <Image
                      src="https://github.com/QwenLM.png"
                      alt="Qwen"
                      fill
                      className="object-cover"
                      sizes="36px"
                    />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground leading-tight m-0">Qwen 2.5 · 1.5B</p>
                    <p className="text-xs text-muted leading-tight m-0">Website analysis · summaries · FAQs · Q&A</p>
                  </div>
                  <span className="ml-auto shrink-0 rounded-full bg-success/10 px-2.5 py-1 text-[10px] font-bold text-success">● Live</span>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3">
                  <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
                    <Image
                      src="https://github.com/meta-llama.png"
                      alt="Llama"
                      fill
                      className="object-cover"
                      sizes="36px"
                    />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground leading-tight m-0">Llama 3.2 · 3B</p>
                    <p className="text-xs text-muted leading-tight m-0">AI chat assistant · data insights</p>
                  </div>
                  <span className="ml-auto shrink-0 rounded-full bg-success/10 px-2.5 py-1 text-[10px] font-bold text-success">● Live</span>
                </div>
              </div>

              {/* Infrastructure */}
              <div className="mt-5">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">How it runs</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-border bg-surface-2 p-3">
                    <Server className="h-4 w-4 text-brand" />
                    <p className="mt-2 text-xs font-bold text-foreground">Medium Scale VPS</p>
                    <p className="text-[11px] text-muted">All inference on our own server</p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-2 p-3">
                    <Zap className="h-4 w-4 text-brand" />
                    <p className="mt-2 text-xs font-bold text-foreground">Ollama Runtime</p>
                    <p className="text-[11px] text-muted">Open-source model engine</p>
                  </div>
                </div>
              </div>

              {/* Built by */}
              <div className="mt-5 rounded-xl border border-border bg-surface-2 p-4">
                <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Built by</h3>
                <p className="mt-2 text-sm font-bold text-foreground">Kavya Prajapati</p>
                <p className="mt-1 text-xs text-muted">Need source code or have any queries?</p>
                <a
                  href="mailto:kavyaprajapati9109@gmail.com"
                  className="mt-3 flex items-center gap-2 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3 text-sm font-bold text-brand hover:bg-brand hover:text-white transition-colors"
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  kavyaprajapati9109@gmail.com
                </a>
              </div>

            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
