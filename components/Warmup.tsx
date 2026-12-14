"use client";

import { useEffect } from "react";

export function Warmup() {
  useEffect(() => {
    // Fire once after the page renders — no await, fully silent.
    fetch("/api/warmup").catch(() => {});
  }, []);

  return null;
}
