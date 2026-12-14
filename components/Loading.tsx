"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";

/** Animated "typing" dots — for the assistant thinking / streaming state. */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1", className)} aria-label="Thinking">
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </span>
  );
}

/** A themed gradient ring spinner (replaces the flat circle loader). */
export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("ai-spinner", className)} aria-label="Loading" />;
}

/** Shimmering skeleton lines — a richer "loading" than a spinner. */
export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="shimmer h-3 rounded-full"
          style={{ width: `${[100, 92, 70, 84, 60][i % 5]}%` }}
        />
      ))}
    </div>
  );
}

const DEFAULT_MESSAGES = ["Thinking…", "Working on it…", "Almost there…"];

/**
 * Premium AI "thinking" indicator: a gradient ring + status text that cycles
 * through messages with a shimmer sweep — so waiting never feels static.
 */
export function AiThinking({
  messages,
  className,
}: {
  messages?: string[];
  className?: string;
}) {
  const msgs = messages?.length ? messages : DEFAULT_MESSAGES;
  const [i, setI] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % msgs.length), 2200);
    return () => clearInterval(t);
  }, [msgs.length]);

  return (
    <div className={clsx("flex items-center gap-2.5", className)}>
      <span className="ai-spinner" />
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.3 }}
          className="shimmer-text text-sm font-medium"
        >
          {msgs[i % msgs.length]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
