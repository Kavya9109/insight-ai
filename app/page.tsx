"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import { Globe, BarChart3, Languages, Loader2, ShieldCheck } from "lucide-react";
import clsx from "clsx";
import { WebsiteAnalyzer } from "@/components/WebsiteAnalyzer";
import { Translator } from "@/components/Translator";
import { AboutModal } from "@/components/AboutModal";
import { preloadPlotly } from "@/components/PlotlyChart";

const DataAnalyzer = dynamic(
  () => import("@/components/DataAnalyzer").then((m) => m.DataAnalyzer),
  {
    ssr: false,
    loading: () => (
      <div className="grid place-items-center py-16 text-muted">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    ),
  }
);

const RobotLottie = dynamic(
  () => import("lottie-react").then((m) => {
    const robotAnim = require("@/public/robot.json");
    return function RobotLottieInner() {
      return (
        <m.default
          animationData={robotAnim}
          loop
          autoplay
          style={{ width: 100, height: 100 }}
        />
      );
    };
  }),
  { ssr: false, loading: () => <div style={{ width: 100, height: 100 }} /> }
);

type Tab = "website" | "data" | "translate";

const tabs: { key: Tab; label: string; sub: string; icon: typeof Globe }[] = [
  { key: "website", label: "Website Analyzer", sub: "Audit any URL", icon: Globe },
  { key: "data", label: "Data Analyst", sub: "Explore any file", icon: BarChart3 },
  { key: "translate", label: "Translator", sub: "200 languages", icon: Languages },
];

export default function Home() {
  const [tab, setTab] = useState<Tab>("website");
  const [initialUrl, setInitialUrl] = useState<string | undefined>();

  // Re-theme the whole app when the tab changes.
  useEffect(() => {
    document.documentElement.dataset.theme = tab;
    // Kick off Plotly bundle download as soon as the Data tab is active.
    if (tab === "data") preloadPlotly();
  }, [tab]);

  // Deep-link from the chat assistant (?tab=&url=), then clean the URL.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("tab") === "data") setTab("data");
    const u = sp.get("url");
    if (u) {
      setTab("website");
      setInitialUrl(u);
    }
    if (window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  return (
    <div className="space-y-10">
      {/* Hero */}
      <motion.header
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="flex flex-col items-center text-center"
      >
        <div className="relative mb-5">
          <div className="absolute inset-0 -z-10 scale-150 rounded-full brand-gradient opacity-30 blur-2xl" />
          <RobotLottie />
        </div>

        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1 text-[11px] font-medium text-muted backdrop-blur">
          <ShieldCheck className="h-3.5 w-3.5 text-brand" />
          Private · runs on local AI
        </div>

        <h1 className="display text-4xl font-bold text-foreground md:text-5xl">
          Insight <span className="brand-text">AI</span>
        </h1>
        <p className="display mt-4 max-w-2xl text-balance text-xl font-semibold leading-snug text-foreground md:text-[1.7rem]">
          Decode any <span className="brand-text">website</span> or{" "}
          <span className="brand-text">dataset</span> in seconds.
        </p>
        <p className="mt-2 max-w-md text-sm text-muted">
          AI-powered audits, insights and answers — running privately on your own model.
        </p>

        {/* About CTA banner */}
        <AboutModal />

        {/* Pill segmented control */}
        <div className="seg-control mt-9 inline-flex items-center gap-1 rounded-full p-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={clsx(
                  "relative z-10 flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors sm:px-7",
                  active ? "text-white" : "text-foreground/55 hover:text-foreground"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="tab-pill"
                    className="tab-active-pill absolute inset-0 -z-10 rounded-full"
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  />
                )}
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </motion.header>

      {/* Active module */}
      <div className="mx-auto max-w-5xl">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
          >
            {tab === "website" ? (
              <WebsiteAnalyzer initialUrl={initialUrl} />
            ) : tab === "data" ? (
              <DataAnalyzer />
            ) : (
              <Translator />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
