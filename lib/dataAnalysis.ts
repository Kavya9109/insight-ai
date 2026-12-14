// Types shared between the Python analytics output and the frontend.
// The actual parsing / profiling / charting is done by analytics/analyze.py
// (pandas + Plotly); this module just types the JSON and builds AI context.

export type ColType = "number" | "date" | "category" | "boolean" | "text";

export type ColumnProfile = {
  name: string;
  type: ColType;
  missing: number;
  missingPct: number;
  unique: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  std?: number;
  dateMin?: string;
  dateMax?: string;
  top?: { value: string; count: number }[];
};

export type PlotlyFigure = { data: unknown[]; layout: Record<string, unknown> };

export type PlotlyChart = {
  id: string;
  title: string;
  reason: string;
  caption?: string;
  figure: PlotlyFigure;
};

export type Anomaly = {
  column: string;
  count: number;
  lower: number;
  upper: number;
  examples: number[];
};

export type DatasetProfile = {
  fileName: string;
  rowCount: number;
  colCount: number;
  datasetType: string;
  columns: ColumnProfile[];
  charts: PlotlyChart[];
  digest?: string;
  anomalies?: Anomaly[];
};

const fmt = (n: number | undefined) =>
  n === undefined ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });

/** Find the column a question is talking about, longest name first. */
function matchColumn(p: DatasetProfile, question: string): ColumnProfile | null {
  const q = question.toLowerCase();
  const hits = p.columns
    .filter((c) => c.name.length >= 2 && q.includes(c.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length);
  return hits[0] ?? null;
}

/**
 * Answer purely arithmetic questions from the already-computed profile — no
 * LLM call at all. Returns null when the question needs interpretation.
 *
 * This is the single biggest latency win: "what's the average revenue" goes
 * from a multi-second CPU inference to an instant string.
 */
export function answerDeterministic(
  p: DatasetProfile,
  question: string
): string | null {
  const q = question.toLowerCase().trim();

  // Shape questions need no column.
  if (/how many (rows|records|entries)|row count|number of rows/.test(q))
    return `This dataset has **${p.rowCount.toLocaleString()} rows**.`;
  if (/how many (columns|fields)|column count|number of columns/.test(q))
    return `This dataset has **${p.colCount} columns**.`;
  if (/what (kind|type) of (data|dataset)|what is this dataset/.test(q))
    return `It looks like **${p.datasetType}** data — ${p.rowCount.toLocaleString()} rows across ${p.colCount} columns.`;
  if (/list (the )?columns|what columns|column names/.test(q))
    return `Columns:\n${p.columns.map((c) => `- **${c.name}** (${c.type})`).join("\n")}`;

  const col = matchColumn(p, q);
  if (!col) return null;

  // "Why / how / explain / compare" always needs the model.
  if (/\bwhy\b|explain|interpret|insight|recommend|should i|compare|trend|reason/.test(q))
    return null;

  if (col.type === "number") {
    if (/\b(average|mean|avg)\b/.test(q))
      return `The average **${col.name}** is **${fmt(col.mean)}**.`;
    if (/\bmedian\b/.test(q))
      return `The median **${col.name}** is **${fmt(col.median)}**.`;
    if (/\b(max|maximum|highest|largest|biggest|peak|top value)\b/.test(q))
      return `The highest **${col.name}** is **${fmt(col.max)}**.`;
    if (/\b(min|minimum|lowest|smallest)\b/.test(q))
      return `The lowest **${col.name}** is **${fmt(col.min)}**.`;
    if (/\b(std|standard deviation|spread|variance)\b/.test(q))
      return `The standard deviation of **${col.name}** is **${fmt(col.std)}** (mean ${fmt(col.mean)}).`;
    if (/\brange\b/.test(q))
      return `**${col.name}** ranges from **${fmt(col.min)}** to **${fmt(col.max)}**.`;
  }

  if (col.type === "date" && /\b(range|from|earliest|latest|oldest|newest|period|span)\b/.test(q))
    return `**${col.name}** spans **${col.dateMin}** to **${col.dateMax}**.`;

  if (col.top?.length && /\b(most common|top|frequent|popular|majority|biggest)\b/.test(q)) {
    const top = col.top.slice(0, 5);
    return `Most common **${col.name}** values:\n${top
      .map((t, i) => `${i + 1}. **${t.value}** — ${t.count.toLocaleString()}`)
      .join("\n")}`;
  }

  if (/\b(missing|null|empty|blank|incomplete)\b/.test(q))
    return `**${col.name}** has **${col.missing.toLocaleString()} missing values** (${col.missingPct}% of rows).`;

  if (/\b(unique|distinct|how many different)\b/.test(q))
    return `**${col.name}** has **${col.unique.toLocaleString()} unique values**.`;

  return null;
}

/**
 * Question-scoped context. Sends the columns the question mentions in full
 * detail plus a one-line index of the rest, instead of every statistic for
 * every column. Cuts prefill dramatically on wide datasets.
 */
export function compactContext(p: DatasetProfile, question: string): string {
  const q = question.toLowerCase();
  const mentioned = p.columns.filter(
    (c) => c.name.length >= 2 && q.includes(c.name.toLowerCase())
  );
  // Nothing named — fall back to the columns that carry the most signal.
  const focus = mentioned.length
    ? mentioned
    : [
        ...p.columns.filter((c) => c.type === "number").slice(0, 4),
        ...p.columns.filter((c) => c.type === "date").slice(0, 1),
        ...p.columns.filter((c) => c.type === "category").slice(0, 2),
      ];
  const focusNames = new Set(focus.map((c) => c.name));

  const lines = [
    `File: ${p.fileName} — ${p.datasetType}, ${p.rowCount} rows × ${p.colCount} columns`,
    "",
    "Relevant columns:",
  ];
  for (const c of focus) lines.push(describeColumn(c));

  const rest = p.columns.filter((c) => !focusNames.has(c.name));
  if (rest.length) {
    lines.push(
      "",
      `Other columns (names/types only): ${rest.map((c) => `${c.name} (${c.type})`).join(", ")}`
    );
  }
  if (p.digest) lines.push("", "Key aggregations:", p.digest);
  if (p.anomalies?.length) {
    const relevant = p.anomalies.filter((a) => focusNames.has(a.column));
    const show = relevant.length ? relevant : p.anomalies.slice(0, 2);
    lines.push("", "Outliers detected (IQR):");
    for (const a of show)
      lines.push(`- ${a.column}: ${a.count} outside ${a.lower}–${a.upper} (e.g. ${a.examples.join(", ")})`);
  }
  return lines.join("\n");
}

function describeColumn(c: ColumnProfile): string {
  let d = `- ${c.name} (${c.type}) — ${c.missingPct}% missing, ${c.unique} unique`;
  if (c.type === "number") {
    d += `; min ${c.min}, max ${c.max}, mean ${c.mean}, median ${c.median}, std ${c.std}`;
  } else if (c.type === "date") {
    d += `; from ${c.dateMin} to ${c.dateMax}`;
  } else if (c.top?.length) {
    d += `; top: ${c.top.slice(0, 4).map((t) => `${t.value} (${t.count})`).join(", ")}`;
  }
  return d;
}

/** Compact text summary of the dataset for grounding the AI (no raw rows). */
export function profileToContext(p: DatasetProfile): string {
  const lines = [
    `File: ${p.fileName}`,
    `Detected type: ${p.datasetType}`,
    `Rows: ${p.rowCount}, Columns: ${p.colCount}`,
    "",
    "Columns:",
  ];
  for (const c of p.columns) {
    let detail = `- ${c.name} (${c.type}) — ${c.missingPct}% missing, ${c.unique} unique`;
    if (c.type === "number") {
      detail += `; min ${c.min}, max ${c.max}, mean ${c.mean}, median ${c.median}, std ${c.std}`;
    } else if (c.type === "date") {
      detail += `; from ${c.dateMin} to ${c.dateMax}`;
    } else if (c.top?.length) {
      detail += `; top: ${c.top.slice(0, 4).map((t) => `${t.value} (${t.count})`).join(", ")}`;
    }
    lines.push(detail);
  }
  if (p.digest) {
    lines.push("", "Key aggregations:", p.digest);
  }
  if (p.anomalies?.length) {
    lines.push("", "Outliers detected (IQR):");
    for (const a of p.anomalies) {
      lines.push(`- ${a.column}: ${a.count} outliers outside ${a.lower}–${a.upper} (e.g. ${a.examples.join(", ")})`);
    }
  }
  return lines.join("\n");
}
