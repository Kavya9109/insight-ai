"use client";

import dynamic from "next/dynamic";
import type { ComponentType, CSSProperties } from "react";
import { Loader2 } from "lucide-react";
import type { PlotlyChart as Chart } from "@/lib/dataAnalysis";

type PlotProps = {
  data: unknown;
  layout: unknown;
  config?: unknown;
  useResizeHandler?: boolean;
  style?: CSSProperties;
};

// Kick off the plotly bundle download early (called when the Data tab is activated).
export function preloadPlotly() {
  import("@/components/plotlyBase").catch(() => {});
}

const Plot = dynamic(() => import("@/components/plotlyBase"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[260px] place-items-center">
      <Loader2 className="h-5 w-5 animate-spin text-muted" />
    </div>
  ),
}) as unknown as ComponentType<PlotProps>;

export function PlotlyChart({ chart }: { chart: Chart }) {
  return (
    <div className="card p-4">
      <h4 className="text-sm font-semibold text-foreground">{chart.title}</h4>
      {chart.caption && <p className="mt-0.5 text-xs text-muted">{chart.caption}</p>}
      <div className="mt-2">
        <Plot
          data={chart.figure.data}
          layout={{
            ...chart.figure.layout,
            autosize: true,
            height: 260,
            margin: { l: 44, r: 16, t: 8, b: 40 },
            paper_bgcolor: "rgba(0,0,0,0)",
            plot_bgcolor: "rgba(0,0,0,0)",
          }}
          config={{ displayModeBar: false, responsive: true }}
          useResizeHandler
          style={{ width: "100%", height: "260px" }}
        />
      </div>
    </div>
  );
}
