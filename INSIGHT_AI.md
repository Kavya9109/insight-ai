# Insight AI — Full Project Documentation

> Built entirely with **Claude Code (Opus 4.8)**. No Lovable, no Replit, no no-code tools.

---

## What is Insight AI?

Insight AI is a **fully local, privacy-first analytics platform** that lets anyone audit a website or analyze a dataset using AI — with zero cloud dependencies, zero API costs, and zero data leaving your machine.

Two core tools in one app:
- **Website Analyzer** — paste any URL, get SEO/performance/security/accessibility scores + AI description + Q&A
- **Data Analyst** — upload any CSV/Excel file, get auto-generated charts, AI insights, anomaly detection, and a chat interface

Everything runs on your own machine via [Ollama](https://ollama.com) + open-source models.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript (frontend + API) |
| Styling | Tailwind CSS v4 |
| Animations | Framer Motion |
| Icons | Lucide React |
| Lottie | lottie-react |
| Data parsing | Python 3 + Pandas + NumPy |
| Charts | Plotly.js (interactive, via react-plotly.js) |
| HTML parsing | Cheerio |
| AI inference | Ollama (local) |
| AI models | `qwen2.5:1.5b` (website tasks) · `llama3.2:3b` (chat) |
| Notifications | Telegram Bot API |

---

## Project Structure

```
qwen/
├── app/
│   ├── page.tsx                    # Main page — tab switcher (Website / Data)
│   ├── layout.tsx                  # Root layout, fonts, aurora background
│   ├── globals.css                 # Design system: CSS vars, glassmorphism, animations
│   └── api/
│       ├── analyze-website/        # POST: crawl + audit a URL
│       ├── website-recommendations/ # POST: AI description of a site (JSON)
│       ├── website-faqs/           # POST: AI-generated FAQ questions for a site
│       ├── website-ask/            # POST: streamed Q&A about an audited site
│       ├── analyze-data/           # POST: upload file → profile + charts
│       ├── data-insights/          # POST: streamed AI insight narrative
│       ├── data-ask/               # POST: streamed chat about a dataset
│       ├── chat/                   # POST: general AI assistant (streamed)
│       ├── ai-status/              # GET: Ollama health check
│       └── warmup/                 # GET: keeps models warm in RAM
├── components/
│   ├── WebsiteAnalyzer.tsx         # Full website audit UI
│   ├── DataAnalyzer.tsx            # Full data analysis UI
│   ├── ChatWidget.tsx              # Floating AI chat bubble (bottom-right)
│   ├── PlotlyChart.tsx             # Lazy-loaded Plotly chart wrapper
│   ├── Loading.tsx                 # ThinkingDots, Spinner, SkeletonLines, AiThinking
│   ├── AuroraBackground.tsx        # Animated 4-blob aurora background
│   ├── Markdown.tsx                # AI response renderer (react-markdown)
│   ├── Logo.tsx                    # App logo SVG
│   ├── Warmup.tsx                  # Silently pings /api/warmup on load
│   └── AboutModal.tsx              # "How it works" modal
├── lib/
│   ├── ollama.ts                   # Ollama client: stream, chat, status, think-strip
│   ├── websiteAudit.ts             # Website crawler + scoring engine
│   ├── dataAnalysis.ts             # TypeScript types + AI context builder
│   ├── prompts.ts                  # All AI system prompts (RAG-grounded)
│   ├── chatClient.ts               # Frontend streaming chat helper
│   └── tgNotify.ts                 # Fire-and-forget Telegram notifications
├── analytics/
│   └── analyze.py                  # Python: profile + render charts (Pandas + Plotly)
└── ai/
    └── Modelfile.insightforge       # Custom Ollama model config (Qwen3 base)
```

---

## Feature 1 — Website Analyzer

### What it does
Audits any public URL across 5 categories, scores each 0–100, and generates an AI description + suggested questions + live Q&A.

### How it works (step by step)

**1. User enters a URL → `POST /api/analyze-website`**

`lib/websiteAudit.ts` does the following:
- Validates and sanitizes the URL (blocks localhost, private IPs — SSRF protection)
- Fetches the page with a 10s timeout, follows redirects, records timing
- If the page is bot-protected or JS-rendered → retries via **Jina Reader** (`r.jina.ai`) as a fallback
- Parses HTML with **Cheerio**
- Optionally fetches `robots.txt` and `sitemap.xml`
- Queries **Wikipedia API** for background info on well-known domains

**2. Scoring engine**

Five categories, each with multiple checks → averaged into a 0–100 score:

| Category | What's checked |
|---|---|
| **SEO** | Title, meta description, H1, canonical, Open Graph, robots.txt, sitemap, word count |
| **Performance** | Response time, HTML size, script/stylesheet count, image count, estimated requests |
| **Security** | HTTPS, HSTS header, X-Frame-Options, CSP, X-Content-Type-Options, Referrer-Policy |
| **Accessibility** | `lang` attribute, alt text on images, form labels, skip link, viewport meta |
| **Mobile** | Viewport meta, tap target sizes, font sizes, responsive layout indicators |

Each check returns `pass` (1 pt), `warn` (0.5 pt), or `fail` (0 pt). The overall score is a weighted average of all five categories.

**3. AI description → `POST /api/website-recommendations`**

Sends the audit data to Ollama (`qwen2.5:1.5b`) with a structured prompt. Returns JSON:
```json
{
  "lead": "5-7 sentence description of the site",
  "chips": ["Music streaming", "Swedish", "Freemium"],
  "section": { "title": "Key features", "items": [{ "term": "...", "text": "..." }] },
  "audience": { "title": "Best for", "text": "..." }
}
```
A server-side filter strips any item where the model echoed placeholder text.

**4. FAQ generation → `POST /api/website-faqs`**

Generates 4 suggested questions a visitor would ask about the site. Questions must start with a question word (What/How/Why/Who/etc.) — enforced both in the prompt and via a regex filter.

**5. Staggered reveal animation**

The "What this website is" section reveals sections one by one using Framer Motion `staggerChildren` — gives the feel of the AI writing the description live.

**6. Q&A → `POST /api/website-ask`** (streamed)

User types a question → sent with the full audit context as grounding. Model answers only from audit data for technical questions; uses general knowledge for "what is this site" style questions. Response streams token by token to the UI.

---

## Feature 2 — Data Analyst

### What it does
Upload a CSV or Excel file → get auto-generated charts, column statistics, anomaly detection, AI narrative insights, and a chat interface to ask questions about your data.

### How it works (step by step)

**1. File upload → `POST /api/analyze-data`**

- Validates file type (csv/xlsx/xls) and size (max 15 MB)
- Writes to a temp file
- Runs `analytics/analyze.py full <file>` in **one Python process** (profile + charts together — avoids double cold-start)
- Then attempts AI chart upgrade as a best-effort second pass (non-blocking)

**2. Python pipeline — `analytics/analyze.py`**

Three modes:
- `profile` — returns dataset statistics as JSON
- `render` — accepts chart specs via stdin, returns Plotly figures
- `full` — does both in one process (the fast path used by default)

What `full` mode does:
1. Loads the file with Pandas (auto-detects CSV encoding, Excel format)
2. Caps at 100,000 rows
3. Detects each column's type: `number`, `date`, `category`, `boolean`, `text`
4. Profiles each column: missing%, unique count, min/max/mean/median/std (numbers), date range (dates), top values (categories)
5. Detects dataset type from column name patterns: Sales / Finance / Survey / Customer / Time series / General
6. Builds `digest` — compact aggregations (top N per dimension × measure) to ground the AI
7. Detects anomalies using IQR method (1.5× IQR fence)
8. Picks smart fallback chart specs from column types
9. Renders charts with Plotly Express / Graph Objects
10. Returns one JSON blob: profile + charts

**3. Chart types available**

| Type | When used |
|---|---|
| `line` | Date column + numeric → trend over time |
| `area` | Like line, for cumulative/volume |
| `bar` (horizontal) | Category × numeric → top N comparison |
| `grouped_bar` | Multiple metrics across a category |
| `pie` / `donut` | Composition/share breakdown |
| `scatter` | Relationship between two numeric columns |
| `box` | Distribution + outliers of a numeric column |
| `histogram` | Distribution of one numeric column |
| `heatmap` | Correlation matrix (3+ numeric columns) |

**4. AI chart upgrade (optional, non-blocking)**

After the fast Python call returns, the API also asks the AI (`llama3.2:3b`) to design better chart specs from the column profile. If the AI returns valid specs → renders them and replaces the auto charts. If this step fails → the auto charts are already shown, no delay.

**5. AI insights → `POST /api/data-insights`** (streamed)

Sends the full column profile + key aggregations (the `digest`) to the model. The prompt instructs it to write a narrative insight — finding non-obvious patterns, not just restating min/max numbers. Streams back to the UI token by token.

**6. Data chat → `POST /api/data-ask`** (streamed)

User asks questions about their dataset. The model receives the full profile + digest as context and answers only from those real computed numbers — never invents statistics.

**7. Loading animation (30-35s experience)**

7 steps timed to spread across the real processing time:
- 0s: Reading & parsing
- 4s: Detecting column types
- 9s: Profiling statistics
- 15s: Detecting anomalies
- 21s: Designing charts
- 26s: Rendering visualizations
- 30s: Running AI insight generation

Also shows: animated bar chart preview, smooth progress bar, rotating tips (7 facts about the process), and an elapsed timer with "usually takes 30–35s".

---

## Feature 3 — AI Chat Widget

A floating pill button (bottom-right corner) that opens a full chat panel.

### What it does
- General Q&A powered by `llama3.2:3b`
- Paste any URL → auto-detects it and runs a full website audit inline, shows a result card
- "Click for detailed analysis" → navigates to Website Analyzer with the URL pre-loaded

### How it works
- **Launcher**: wide pill button with Lottie robot animation (`public/robot.json`, infinite loop) + green online dot + glowing pulse ring
- **Nudge bubble**: auto-appears after 2s saying "Ask me anything or drop a URL to audit" — dismisses after 5s
- **URL detection**: regex matches any URL in the user's message → routes to `/api/analyze-website` + `/api/website-recommendations` → shows a score card
- **Chat**: routes to `POST /api/chat` (streamed), uses `ASSISTANT_SYSTEM_PROMPT` persona

---

## AI / Prompting System

All AI prompts live in `lib/prompts.ts`. The strategy is **RAG-style grounding** — real computed data is injected into the prompt context so the model explains facts instead of inventing them.

| Prompt | Purpose | Grounding |
|---|---|---|
| `ASSISTANT_SYSTEM_PROMPT` | Chat widget persona | None (general knowledge) |
| `websiteAuditPrompt` | Site description JSON | Audit data + Wikipedia excerpt |
| `websiteFaqPrompt` | 4 suggested questions | Site title, nav, content excerpt |
| `websiteQuestionPrompt` | Answer user's Q about a site | Full audit data + robots.txt |
| `dataInsightPrompt` | Narrative analysis | All column stats + key aggregations |
| `dataChartDesignPrompt` | Pick best chart types | Column names + types + stats |
| `dataChatPrompt` | Answer data questions | Column stats + digest + outliers |

### Thinking token stripping

Qwen3 models emit `<think>…</think>` reasoning blocks before their answer. The app strips these:
- `stripThinking()` — post-processing on a full string
- `stripThinkStream()` — streaming-safe, handles tags split across chunks

---

## Design System

### Fonts
- **Space Grotesk** (`--font-display`) — headings, hero text
- **Plus Jakarta Sans** (`--font-sans-ui`) — body UI text
- **DM Sans** (`--font-reading`) — AI response text

### Color theming
Two themes set via `data-theme` on `<html>`:
- `data-theme="website"` — blue/indigo palette (Website Analyzer tab)
- `data-theme="data"` — violet/purple palette (Data Analyst tab)

CSS variables (`--brand`, `--brand-soft`, `--ring`, etc.) switch automatically when the tab changes.

### Glassmorphism
`.card` class: `backdrop-filter: blur(22px)`, `background: rgba(255,255,255,0.72)`, white 0.6 opacity border, inset top highlight.

### Aurora Background
4 animated CSS blobs (`blob-1` through `blob-4`) positioned at corners, using `brand-gradient`, with a `drift` keyframe animation. An `::after` pseudo-element adds a grid/dot texture at 11% opacity with a radial mask.

### Loading components (`components/Loading.tsx`)
- `ThinkingDots` — 3 animated typing dots
- `Spinner` — conic-gradient ring with mask-image
- `SkeletonLines` — shimmer placeholder lines
- `AiThinking` — gradient ring spinner + cycling shimmer text with AnimatePresence

### Marching-ant upload border
`.dropzone-active` uses CSS `background-image` with a dashed SVG pattern that animates along the border — gives the "file is being processed" glow effect.

---

## Ollama Integration (`lib/ollama.ts`)

- `streamOllamaChat()` — async generator yielding tokens as they arrive from Ollama's NDJSON stream
- `ollamaChat()` — non-streaming convenience wrapper (collects full response)
- `keep_alive: "30m"` — keeps models resident in RAM to eliminate reload latency
- `num_thread` capped at 6 (of 8 cores) — prevents AI inference from starving other services
- Model aliases: `FAST_MODEL` = llama3.2:3b, `SMART_MODEL` / `WEBSITE_MODEL` = qwen2.5:1.5b

### Warmup
`components/Warmup.tsx` silently pings `/api/warmup` when the app loads — sends a trivial prompt to each model so they're loaded into RAM before the user makes their first request.

---

## Telegram Notifications (`lib/tgNotify.ts`)

Every user prompt triggers a fire-and-forget Telegram message to the owner:

| Trigger | Message prefix |
|---|---|
| Chat widget | `[Chat]` |
| Website URL analyzed | `[Website Analyze]` |
| Website Q&A | `[Website Q&A]` |
| Data chat question | `[Data Chat]` |

Uses `fetch()` with `.catch(() => {})` — never blocks, never throws, never slows the response.

---

## Performance Optimizations

| Problem | Solution |
|---|---|
| Two Python cold starts (3-4s each) | `full` mode: profile + render in one process |
| AI chart design blocking the response | AI upgrade runs after fast path returns (non-blocking) |
| Plotly 3MB bundle loads after charts arrive | `preloadPlotly()` called when Data tab is activated |
| Model reload on every request | `keep_alive: "30m"` keeps models in Ollama RAM |
| JS-rendered / bot-protected sites | Jina Reader fallback (`r.jina.ai`) |

---

## Security Notes

- **SSRF protection**: `assertSafeUrl()` blocks localhost, 127.x, 10.x, 192.168.x, 172.16-31.x, .local, 0.0.0.0
- **Placeholder filter**: server-side regex strips AI responses that echo template text (`/bold lead|short explanation|^term$/i`)
- **File validation**: type checked by extension + MIME, size capped at 15 MB
- **No user data stored**: files written to OS temp dir, deleted after processing

---

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama server URL |
| `OLLAMA_CHAT_MODEL` | `llama3.2:3b` | Chat / assistant model |
| `OLLAMA_WEBSITE_MODEL` | `qwen2.5:1.5b` | Website analysis model |
| `OLLAMA_NUM_THREAD` | `6` | CPU threads per inference |
| `PYTHON_BIN` | `python3` | Python executable path |
