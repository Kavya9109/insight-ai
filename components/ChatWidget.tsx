"use client";

import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Send, Globe, ArrowRight } from "lucide-react";
import clsx from "clsx";
import { streamChat } from "@/lib/chatClient";
import { Markdown } from "@/components/Markdown";
import Lottie from "lottie-react";
import chatAnim from "@/public/chat.json";
import { ThinkingDots } from "@/components/Loading";

// Memoized so Lottie never re-mounts/re-parses when the parent re-renders.
const ChatLottieLg = memo(function ChatLottieLg() {
  return <Lottie animationData={chatAnim} loop autoplay style={{ width: 44, height: 44 }} />;
});
const ChatLottieSm = memo(function ChatLottieSm() {
  return <Lottie animationData={chatAnim} loop autoplay style={{ width: 28, height: 28 }} />;
});

type WebsiteCard = {
  url: string;
  name: string;
  favicon: string;
  overall: number;
  lead: string;
};
type Msg = { role: "user" | "assistant"; content: string; website?: WebsiteCard };

const URL_RE = /((https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/[^\s]*)?)/i;

function scoreColor(s: number) {
  if (s >= 80) return "text-success";
  if (s >= 50) return "text-warning";
  return "text-danger";
}

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hi! I'm your Insight AI assistant. Ask me anything — or paste a website URL and I'll analyze it for you.",
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Show a floating nudge bubble after 2 s to draw attention.
  useEffect(() => {
    const t = setTimeout(() => setNudge(true), 2000);
    const t2 = setTimeout(() => setNudge(false), 7000);
    return () => { clearTimeout(t); clearTimeout(t2); };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, open]);

  function updateLast(msg: Msg) {
    setMessages((m) => {
      const copy = [...m];
      copy[copy.length - 1] = msg;
      return copy;
    });
  }

  async function analyzeWebsite(rawUrl: string) {
    updateLast({ role: "assistant", content: "" });
    const aRes = await fetch("/api/analyze-website", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: rawUrl }),
    });
    const data = await aRes.json();
    if (!aRes.ok) throw new Error(data.error || "Couldn't analyze that site");
    // API returns flat AuditResult
    const audit = data;
    const o = audit?.overview;
    if (!o?.finalUrl) throw new Error("Couldn't read that site's data");

    let lead = "";
    try {
      const sRes = await fetch("/api/website-recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audit }),
      });
      const s = await sRes.json();
      lead = (s.lead || "").trim();
    } catch {
      /* card without lead is still useful */
    }

    updateLast({
      role: "assistant",
      content: "",
      website: {
        url: o.finalUrl,
        name: o.siteName || rawUrl,
        favicon: o.faviconUrl,
        overall: audit.overall,
        lead,
      },
    });
  }

  async function send() {
    const content = input.trim();
    if (!content || busy) return;
    setInput("");

    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setBusy(true);

    try {
      const urlMatch = content.match(URL_RE);
      if (urlMatch) {
        await analyzeWebsite(urlMatch[0]);
      } else {
        await streamChat(
          next.map((m) => ({ role: m.role, content: m.content })),
          (full) => updateLast({ role: "assistant", content: full })
        );
      }
    } catch (e) {
      updateLast({ role: "assistant", content: `⚠️ ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  function openDetailed(url: string) {
    window.location.assign(`/?tab=website&url=${encodeURIComponent(url)}`);
  }

  return (
    <>
      {/* Floating nudge bubble */}
      <AnimatePresence>
        {nudge && !open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 340, damping: 26 }}
            className="fixed bottom-32 right-4 z-50 cursor-pointer rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-xl backdrop-blur-xl sm:right-6"
            onClick={() => { setNudge(false); setOpen(true); }}
          >
            <span className="absolute -bottom-2 right-6 h-4 w-4 rotate-45 border-b border-r border-border bg-surface/95" />
            <p className="text-[12px] font-medium leading-snug text-foreground">
              ✨ Ask me anything — or drop a URL to audit a site!
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Launcher — centered on mobile, right-anchored on desktop */}
      <div className="fixed bottom-6 right-4 z-50 sm:bottom-10 sm:right-6">
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.button
              key="close-btn"
              onClick={() => setOpen(false)}
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ duration: 0.18 }}
              whileTap={{ scale: 0.9 }}
              aria-label="Close assistant"
              className="grid h-12 w-12 place-items-center rounded-2xl brand-gradient text-white shadow-xl shadow-brand/40"
            >
              <X className="h-5 w-5" />
            </motion.button>
          ) : (
            <motion.button
              key="open-btn"
              onClick={() => { setNudge(false); setOpen(true); }}
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ duration: 0.2 }}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              aria-label="Open AI assistant"
              className="relative flex items-center gap-3 overflow-hidden rounded-2xl brand-gradient px-5 py-3.5 text-white shadow-2xl shadow-brand/50 sm:px-6 sm:py-4"
            >
              <span className="pulse-ring absolute inset-0 -z-10 rounded-2xl brand-gradient" />
              <span className="relative shrink-0">
                <ChatLottieLg />
                <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-success" />
              </span>
              <span className="flex flex-col text-left leading-tight">
                <span className="text-[13px] font-bold tracking-wide">Ask Insight AI</span>
                <span className="text-[10px] text-white/75">Click to chat · local model</span>
              </span>
              <span className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/15">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/>
                </svg>
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Panel — full width on mobile, fixed size on desktop */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="fixed bottom-24 left-3 right-3 z-50 flex flex-col overflow-hidden rounded-3xl border border-border bg-surface/90 shadow-2xl backdrop-blur-xl sm:bottom-28 sm:left-auto sm:right-6 sm:h-[38rem] sm:w-[28rem]"
            style={{ maxHeight: "calc(100dvh - 7rem)" }}
          >
            <div className="flex items-center gap-2.5 brand-gradient px-4 py-3 text-white">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/15">
                <ChatLottieSm />
              </span>
              <div className="leading-tight">
                <div className="text-sm font-semibold">AI Assistant</div>
                <div className="flex items-center gap-1 text-[10px] text-white/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" /> Online · local model
                </div>
              </div>
            </div>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((m, i) =>
                m.website ? (
                  <WebsiteCardView key={i} card={m.website} onOpen={openDetailed} />
                ) : (
                  <div
                    key={i}
                    className={clsx(
                      "max-w-[85%] rounded-2xl px-3.5 py-2.5",
                      m.role === "user"
                        ? "ml-auto brand-gradient text-white shadow-sm"
                        : "bg-surface-2 text-foreground"
                    )}
                  >
                    {m.content ? (
                      m.role === "user" ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.content}</p>
                      ) : (
                        <Markdown>{m.content}</Markdown>
                      )
                    ) : (
                      <ThinkingDots />
                    )}
                  </div>
                )
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-border p-3">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="Ask, or paste a website URL…"
                disabled={busy}
                className="flex-1 rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60"
              />
              <motion.button
                onClick={send}
                whileTap={{ scale: 0.9 }}
                disabled={busy || !input.trim()}
                className="grid h-10 w-10 place-items-center rounded-xl btn-brand disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function WebsiteCardView({
  card,
  onOpen,
}: {
  card: WebsiteCard;
  onOpen: (url: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-3">
      <div className="flex items-center gap-2.5">
        <div className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white">
          <Globe className="h-4 w-4 text-muted" />
          {card.favicon && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.favicon}
              alt=""
              className="absolute inset-0 h-full w-full bg-white object-contain p-1"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">{card.name}</div>
          <div className="truncate text-[11px] text-muted">{card.url}</div>
        </div>
        <div className="text-center">
          <div className={clsx("text-lg font-bold leading-none", scoreColor(card.overall))}>
            {card.overall}
          </div>
          <div className="text-[10px] text-muted">score</div>
        </div>
      </div>

      {card.lead && (
        <p className="mt-2.5 line-clamp-4 text-xs leading-relaxed text-foreground">{card.lead}</p>
      )}

      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={() => onOpen(card.url)}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg btn-brand px-3 py-2 text-xs font-medium"
      >
        Click here for detailed analysis <ArrowRight className="h-3.5 w-3.5" />
      </motion.button>
    </div>
  );
}
