#!/usr/bin/env python3
"""Insight AI data analyzer.

Two modes:
  profile <file>            -> prints dataset profile JSON
  render  <file>            -> reads chart specs (JSON) from stdin, prints figures JSON

The AI decides WHICH charts and which columns; this script just renders them
with pandas + Plotly so the model has a rich, well-designed palette to use.
"""

import sys
import json
import re
import warnings

# Date/number heuristics probe columns with to_datetime/to_numeric on purpose;
# pandas' "Could not infer format" UserWarnings are expected noise, not errors.
warnings.filterwarnings("ignore")

try:
    import pandas as pd
    import numpy as np
    import plotly.express as px
    import plotly.graph_objects as go
    import plotly.io as pio
except Exception as e:
    print(json.dumps({"error": f"Python libraries not installed: {e}. Run: pip3 install pandas numpy openpyxl plotly"}))
    sys.exit(0)

pio.templates.default = "plotly_white"
COLORWAY = ["#4f46e5", "#0ea5b5", "#16a34a", "#d97706", "#a78bfa", "#f472b6", "#94a3b8"]
MAX_ROWS = 100_000


def load(path):
    if path.lower().endswith((".xlsx", ".xls")):
        return pd.read_excel(path)
    try:
        return pd.read_csv(path)
    except UnicodeDecodeError:
        return pd.read_csv(path, encoding="latin-1")


def col_type(s):
    non = s.dropna()
    if len(non) == 0:
        return "text"
    if pd.api.types.is_datetime64_any_dtype(s):
        return "date"
    if pd.api.types.is_numeric_dtype(s):
        return "number"
    sample = non.astype(str).head(200)
    uniq_low = set(sample.str.lower().str.strip().unique())
    if len(uniq_low) <= 3 and uniq_low.issubset({"true", "false", "yes", "no", "0", "1", "y", "n"}):
        return "boolean"
    parsed = pd.to_datetime(sample, errors="coerce")
    if parsed.notna().mean() >= 0.7:
        return "date"
    num = pd.to_numeric(sample.str.replace(r"[$,%\s]", "", regex=True), errors="coerce")
    if num.notna().mean() >= 0.8:
        return "number"
    nuniq = non.astype(str).nunique()
    if nuniq <= 50 and nuniq / len(non) < 0.6:
        return "category"
    return "text"


def rnd(x):
    try:
        return round(float(x), 2)
    except Exception:
        return None


def as_num(df, name):
    s = df[name]
    if s.dtype == object:
        return pd.to_numeric(s.astype(str).str.replace(r"[$,%\s]", "", regex=True), errors="coerce")
    return pd.to_numeric(s, errors="coerce")


def prep(path):
    df = load(path)
    if df is None or df.empty:
        return None, None
    if len(df) > MAX_ROWS:
        df = df.head(MAX_ROWS)
    df.columns = [str(c) if str(c).strip() else f"Column {i+1}" for i, c in enumerate(df.columns)]
    types = {c: col_type(df[c]) for c in df.columns}
    return df, types


def profile_columns(df, types):
    cols = []
    n = len(df)
    for c in df.columns:
        s = df[c]
        miss = int(s.isna().sum())
        t = types[c]
        info = {
            "name": str(c), "type": t, "missing": miss,
            "missingPct": rnd(miss / n * 100) if n else 0,
            "unique": int(s.dropna().astype(str).nunique()),
        }
        if t == "number":
            num = as_num(df, c).dropna()
            if len(num):
                info.update(min=rnd(num.min()), max=rnd(num.max()), mean=rnd(num.mean()),
                            median=rnd(num.median()), std=rnd(num.std()))
        elif t == "date":
            d = pd.to_datetime(s, errors="coerce").dropna()
            if len(d):
                info["dateMin"] = str(d.min().date())
                info["dateMax"] = str(d.max().date())
        else:
            vc = s.dropna().astype(str).value_counts().head(8)
            info["top"] = [{"value": str(k), "count": int(v)} for k, v in vc.items()]
        cols.append(info)
    return cols


def dataset_type(columns):
    names = " ".join(c["name"].lower() for c in columns)
    has_date = any(c["type"] == "date" for c in columns)
    if re.search(r"price|revenue|amount|sales|quantity|qty|order|product|discount", names):
        return "Sales"
    if re.search(r"balance|transaction|account|debit|credit|expense|income|payment", names):
        return "Finance"
    if re.search(r"rating|score|response|satisfaction|survey|question|feedback|q\d", names):
        return "Survey"
    if re.search(r"user|customer|email|name|signup|age|gender|country", names):
        return "Customer / Users"
    if has_date:
        return "Time series"
    return "General tabular"


HOVER = dict(bgcolor="white", bordercolor="#e7e9f1", font=dict(color="#1b2233", size=12))


def measures_of(columns):
    return [c["name"] for c in columns if c["type"] == "number"
            and not re.search(r"\bid\b|_id$|^id$|phone|zip|postal|code|number", c["name"], re.I)]


def build_digest(df, columns):
    """Compact text with the key aggregations, to ground the chat assistant."""
    lines = []
    dims = [c["name"] for c in columns if c["type"] in ("category", "boolean", "text") and 2 <= c["unique"] <= 1000]
    measures = measures_of(columns)
    for dim in dims[:2]:
        for m in measures[:2]:
            frame = pd.DataFrame({"k": df[dim].astype(str), "v": as_num(df, m)}).dropna()
            g = frame.groupby("k")["v"].sum().sort_values(ascending=False).head(5)
            if len(g):
                lines.append(f"Top {dim} by total {m}: " + ", ".join(f"{k}={rnd(v)}" for k, v in g.items()))
    date = next((c["name"] for c in columns if c["type"] == "date"), None)
    if date and measures:
        m = measures[0]
        frame = pd.DataFrame({"d": pd.to_datetime(df[date], errors="coerce"), "v": as_num(df, m)}).dropna()
        if len(frame):
            g = frame.set_index("d").resample("MS")["v"].sum()
            if len(g) >= 2:
                lines.append(f"{m} over time: {g.index[0].date()}={rnd(g.iloc[0])} … {g.index[-1].date()}={rnd(g.iloc[-1])}, total={rnd(g.sum())}")
    return "\n".join(lines)


def detect_anomalies(df, types):
    out = []
    for c in df.columns:
        if types[c] != "number":
            continue
        # One odd column (bad dtype, all-NaN, etc.) must never crash the whole
        # upload — anomaly detection is optional, so skip a column that errors.
        try:
            # Force a plain float Series; quantile chokes on object/nullable dtypes.
            v = pd.to_numeric(as_num(df, c), errors="coerce").astype("float64").dropna()
            if len(v) < 8:
                continue
            q1, q3 = v.quantile(0.25), v.quantile(0.75)
            iqr = q3 - q1
            if iqr == 0:
                continue
            lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outliers = v[(v < lo) | (v > hi)]
            if len(outliers) == 0:
                continue
            ex = sorted(outliers.tolist(), key=lambda z: abs(z - v.median()), reverse=True)[:3]
            out.append({"column": str(c), "count": int(len(outliers)),
                        "lower": rnd(lo), "upper": rnd(hi), "examples": [rnd(e) for e in ex]})
        except Exception:
            continue
    return out[:6]


def style(fig, x_title=None, y_title=None, date_x=False):
    fig.update_layout(
        colorway=COLORWAY, margin=dict(l=10, r=10, t=10, b=10),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font=dict(size=11), legend_title_text="", hoverlabel=HOVER,
    )
    if x_title:
        fig.update_xaxes(title_text=x_title)
    if y_title:
        fig.update_yaxes(title_text=y_title)
    if date_x:
        fig.update_xaxes(hoverformat="%b %Y")
    return json.loads(fig.to_json())


def aggfn(name):
    return {"mean": "mean", "avg": "mean", "count": "count"}.get((name or "sum").lower(), "sum")


def render_one(df, types, spec):
    t = spec.get("type")
    x = spec.get("x")
    y = spec.get("y")
    agg = aggfn(spec.get("agg"))
    cols = set(df.columns)

    if t in ("line", "area"):
        if x not in cols:
            return None
        ys = [y] if isinstance(y, str) else (y or [])
        ys = [c for c in ys if c in cols]
        if not ys:
            return None
        dt = pd.to_datetime(df[x], errors="coerce")
        date_x = dt.notna().mean() >= 0.6
        if date_x:
            frame = pd.DataFrame({x: dt})
            for c in ys:
                frame[c] = as_num(df, c)
            g = frame.dropna(subset=[x]).set_index(x).resample("MS")[ys].agg(agg).reset_index()
        else:
            frame = pd.DataFrame({x: df[x].astype(str)})
            for c in ys:
                frame[c] = as_num(df, c)
            g = frame.groupby(x, as_index=False)[ys].agg(agg)
        if len(g) < 2:
            return None
        y_arg = ys[0] if len(ys) == 1 else ys
        fig = px.area(g, x=x, y=y_arg) if t == "area" else px.line(g, x=x, y=y_arg, markers=True)
        if len(ys) == 1:
            fig.update_traces(hovertemplate=f"%{{x}}<br>{ys[0]}: %{{y:,.2f}}<extra></extra>")
        else:
            fig.update_traces(hovertemplate="%{x}<br>%{fullData.name}: %{y:,.2f}<extra></extra>")
        return style(fig, x_title=x, y_title=(ys[0] if len(ys) == 1 else "value"), date_x=date_x)

    if t in ("bar", "grouped_bar"):
        if x not in cols:
            return None
        ys = [y] if isinstance(y, str) else (y or [])
        ys = [c for c in ys if c in cols]
        if not ys:
            return None
        frame = pd.DataFrame({x: df[x].astype(str)})
        for c in ys:
            frame[c] = as_num(df, c)
        g = frame.groupby(x, as_index=False)[ys].agg(agg)
        g["__t"] = g[ys].sum(axis=1)
        g = g.sort_values("__t", ascending=True).tail(15).drop(columns="__t")
        if len(g) < 2:
            return None
        y_arg = ys[0] if len(ys) == 1 else ys
        fig = px.bar(g, x=y_arg, y=x, orientation="h", barmode="group")
        if len(ys) == 1:
            fig.update_traces(hovertemplate=f"%{{y}}<br>{ys[0]}: %{{x:,.2f}}<extra></extra>")
        else:
            fig.update_traces(hovertemplate="%{y} · %{fullData.name}<br>%{x:,.2f}<extra></extra>")
        return style(fig, x_title=(ys[0] if len(ys) == 1 else "value"), y_title=x)

    if t == "pie":
        if x not in cols or not isinstance(y, str) or y not in cols:
            return None
        frame = pd.DataFrame({"k": df[x].astype(str), "v": as_num(df, y)}).dropna()
        g = frame.groupby("k")["v"].agg(agg).sort_values(ascending=False)
        if len(g) < 2:
            return None
        top = g.head(8)
        other = g.iloc[8:].sum()
        labels = list(top.index) + (["Other"] if other > 0 else [])
        vals = list(top.values) + ([other] if other > 0 else [])
        fig = go.Figure(go.Pie(labels=labels, values=vals, hole=0.45))
        fig.update_traces(hovertemplate=f"%{{label}}<br>{y}: %{{value:,.2f}} · %{{percent}}<extra></extra>")
        return style(fig)

    if t == "scatter":
        if not (isinstance(x, str) and isinstance(y, str) and x in cols and y in cols):
            return None
        frame = pd.DataFrame({x: as_num(df, x), y: as_num(df, y)}).dropna()
        if len(frame) < 3:
            return None
        frame = frame.sample(min(len(frame), 2000), random_state=1)
        fig = px.scatter(frame, x=x, y=y, opacity=0.6)
        fig.update_traces(hovertemplate=f"{x}: %{{x:,.2f}}<br>{y}: %{{y:,.2f}}<extra></extra>")
        return style(fig, x_title=x, y_title=y)

    if t == "box":
        if not (isinstance(y, str) and y in cols):
            return None
        vals = as_num(df, y)
        if x in cols and types.get(x) in ("category", "boolean", "text"):
            frame = pd.DataFrame({x: df[x].astype(str), y: vals}).dropna()
            fig = px.box(frame, x=x, y=y)
            return style(fig, x_title=x, y_title=y)
        v = vals.dropna()
        if len(v) < 3:
            return None
        fig = go.Figure(go.Box(y=v, name=y, boxpoints="outliers"))
        return style(fig, y_title=y)

    if t == "histogram":
        col = x if (isinstance(x, str) and x in cols) else (y if isinstance(y, str) else None)
        if not col or col not in cols:
            return None
        v = as_num(df, col).dropna()
        if len(v) < 3:
            return None
        fig = px.histogram(x=v, nbins=20)
        fig.update_traces(hovertemplate=f"{col}: %{{x}}<br>count: %{{y}}<extra></extra>")
        return style(fig, x_title=col, y_title="count")

    if t == "heatmap":
        nums = [c for c in df.columns if types.get(c) == "number"]
        if len(nums) < 3:
            return None
        mat = pd.DataFrame({c: as_num(df, c) for c in nums[:8]}).corr().round(2)
        fig = px.imshow(mat, text_auto=True, color_continuous_scale="RdBu", zmin=-1, zmax=1, aspect="auto")
        fig.update_traces(hovertemplate="%{y} ↔ %{x}<br>correlation: %{z}<extra></extra>")
        return style(fig)

    return None


def auto_specs(columns):
    """Generate good chart specs from column types — no AI needed."""
    specs = []
    nums = [c for c in columns if c["type"] == "number"
            and not re.search(r"\bid\b|_id$|^id$|phone|zip|postal|code|number", c["name"], re.I)]
    date = next((c for c in columns if c["type"] == "date"), None)
    dims = [c for c in columns if c["type"] in ("category", "boolean", "text") and 2 <= c["unique"] <= 50]

    if date and nums:
        specs.append({"type": "line", "x": date["name"], "y": nums[0]["name"], "agg": "sum",
                      "title": f"{nums[0]['name']} over time", "caption": "Trend across the full date range"})
    if dims and nums:
        specs.append({"type": "bar", "x": dims[0]["name"], "y": nums[0]["name"], "agg": "sum",
                      "title": f"Top {dims[0]['name']} by {nums[0]['name']}", "caption": "Highest-performing categories"})
    if dims and nums and len(dims) >= 1:
        specs.append({"type": "pie", "x": dims[0]["name"], "y": nums[0]["name"], "agg": "sum",
                      "title": f"{nums[0]['name']} share by {dims[0]['name']}", "caption": "Composition breakdown"})
    if len(nums) >= 3:
        specs.append({"type": "heatmap", "title": "Correlation heatmap", "caption": "How numeric columns relate to each other"})
    elif len(nums) >= 2:
        specs.append({"type": "scatter", "x": nums[0]["name"], "y": nums[1]["name"],
                      "title": f"{nums[0]['name']} vs {nums[1]['name']}", "caption": "Relationship between two metrics"})
    return specs[:4]


def render_specs(df, types, specs):
    charts = []
    for i, spec in enumerate(specs[:6]):
        try:
            fig = render_one(df, types, spec)
        except Exception:
            fig = None
        if fig:
            charts.append({
                "id": spec.get("id") or f"c{i}",
                "title": spec.get("title") or "Chart",
                "caption": spec.get("caption") or "",
                "reason": spec.get("reason") or "",
                "figure": fig,
            })
    return charts


STOPWORDS = {
    "what", "whats", "which", "where", "when", "who", "whom", "why", "how",
    "is", "are", "was", "were", "the", "a", "an", "of", "in", "on", "for",
    "to", "and", "or", "me", "my", "his", "her", "their", "tell", "show",
    "give", "find", "get", "number", "no", "num", "value", "data", "dataset",
    "row", "rows", "column", "columns", "does", "do", "did", "has", "have",
    "can", "you", "please", "about", "from", "with", "that", "this", "there",
    "it", "its", "be", "been", "any", "all", "list",
}


def query_terms(query):
    """Split a question into searchable terms.

    Numbers must survive intact — "5.56" is a real value in the data, and
    splitting it into "5" and "56" makes the whole lookup miss.
    """
    raw = re.findall(r"[A-Za-z]+|\d+(?:\.\d+)?", str(query).lower())
    out = []
    for t in raw:
        if t[0].isdigit():
            # Decimals are always meaningful; bare ints need 2+ digits so a
            # stray "5" doesn't match every row.
            if "." in t or len(t) >= 2:
                out.append(t)
        elif len(t) >= 3 and t not in STOPWORDS:
            out.append(t)
    return out


def term_pattern(t):
    """Numbers match as whole values so "9" doesn't hit "915" or "0.9".

    Words also match their singular form — users type "shotguns" but the cell
    says "Shotgun".
    """
    if t[0].isdigit():
        return r"(?<![\d.])" + re.escape(t) + r"(?![\d])"
    forms = {t}
    if len(t) > 4:
        if t.endswith("ies"):
            forms.add(t[:-3] + "y")
        elif t.endswith("es"):
            forms.add(t[:-2])
        if t.endswith("s"):
            forms.add(t[:-1])
    # Longest first so the fuller form wins the match.
    return "|".join(re.escape(f) for f in sorted(forms, key=len, reverse=True))


def lookup_rows(df, query, limit=25, max_cols=8):
    """Find rows whose cell values match the user's question.

    The profile only carries aggregates, so "which weapon uses 5.56" or
    "enrollment no of Kavya" can't be answered without the real rows.
    """
    terms = query_terms(query)
    if not terms:
        return []

    text = df.astype(str).apply(lambda c: c.str.lower())
    score = None
    hit_cols = set()

    for t in terms:
        pat = term_pattern(t)
        per_col = text.apply(lambda c: c.str.contains(pat, na=False, regex=True))
        # Remember which columns actually held the match — those are the ones
        # the user cares about.
        for col in df.columns:
            if per_col[col].any():
                hit_cols.add(col)
        row_hit = per_col.any(axis=1).astype(int)
        score = row_hit if score is None else score + row_hit

    if score is None or score.max() == 0:
        return []

    # When some rows match more terms than others, those are what the user
    # meant. "sniper rifles" -> rows matching BOTH beat rows matching "rifle".
    best = int(score.max())
    keep_mask = score == best if best >= 2 else score > 0

    matched = df[keep_mask].copy()
    matched["__score"] = score[keep_mask]
    matched = matched.sort_values("__score", ascending=False).drop(columns="__score")
    out = matched.head(limit)

    # Trim columns so a wide table doesn't flood the model's context.
    keep = []
    if len(df.columns):
        keep.append(df.columns[0])          # identifier column
    for c in df.columns:                     # columns named in the question
        if c.lower() in str(query).lower() and c not in keep:
            keep.append(c)
    for c in df.columns:                     # columns that matched a term
        if c in hit_cols and c not in keep:
            keep.append(c)
    for c in df.columns:                     # top up with whatever's left
        if len(keep) >= max_cols:
            break
        if c not in keep:
            keep.append(c)
    out = out[keep[:max_cols]]

    # Drop columns that are empty across every returned row.
    out = out.dropna(axis=1, how="all")
    # NaN isn't valid JSON — blank it out.
    return json.loads(out.where(pd.notna(out), None).to_json(orient="records"))


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: analyze.py <profile|render|full> <file>"}))
        return
    mode, path = sys.argv[1], sys.argv[2]
    file_name = sys.argv[3] if len(sys.argv) > 3 else path

    try:
        df, types = prep(path)
    except Exception as e:
        print(json.dumps({"error": f"Couldn't read the file: {e}"}))
        return
    if df is None:
        print(json.dumps({"error": "The file has no data rows."}))
        return

    if mode == "profile":
        columns = profile_columns(df, types)
        print(json.dumps({
            "fileName": file_name, "rowCount": int(len(df)), "colCount": int(len(df.columns)),
            "datasetType": dataset_type(columns), "columns": columns,
            "digest": build_digest(df, columns),
            "anomalies": detect_anomalies(df, types),
        }, default=str))
        return

    if mode == "lookup":
        query = sys.argv[3] if len(sys.argv) > 3 else ""
        try:
            rows = lookup_rows(df, query)
        except Exception as e:  # noqa: BLE001
            print(json.dumps({"rows": [], "error": str(e)}))
            return
        print(json.dumps({"rows": rows}, default=str))
        return

    if mode == "render":
        try:
            specs = json.loads(sys.stdin.read() or "[]")
        except Exception:
            specs = []
        print(json.dumps({"charts": render_specs(df, types, specs)}, default=str))
        return

    if mode == "full":
        # Profile + render auto-chosen charts in ONE Python process — no second cold start.
        # Optionally accept AI-designed specs via stdin; fall back to auto_specs.
        try:
            stdin_data = sys.stdin.read().strip()
            specs = json.loads(stdin_data) if stdin_data else []
        except Exception:
            specs = []
        columns = profile_columns(df, types)
        if not specs:
            specs = auto_specs(columns)
        profile_out = {
            "fileName": file_name, "rowCount": int(len(df)), "colCount": int(len(df.columns)),
            "datasetType": dataset_type(columns), "columns": columns,
            "digest": build_digest(df, columns),
            "anomalies": detect_anomalies(df, types),
        }
        charts = render_specs(df, types, specs)
        print(json.dumps({**profile_out, "charts": charts}, default=str))
        return

    print(json.dumps({"error": f"Unknown mode: {mode}"}))


if __name__ == "__main__":
    main()
