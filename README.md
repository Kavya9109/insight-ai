<div align="center">

<img src="docs/banner.svg" alt="Insight AI — decode any website or dataset in seconds" width="100%" />

<br />

**An AI-powered platform that audits websites, analyses datasets and translates text — running on open-source models on your own server.**

<br />

[![Live Demo](https://img.shields.io/badge/Live%20Demo-insightai.qd.je-2563eb?style=for-the-badge&logo=googlechrome&logoColor=white)](https://insightai.qd.je)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Python](https://img.shields.io/badge/Python-pandas-3776AB?style=flat-square&logo=python&logoColor=white)
![Plotly](https://img.shields.io/badge/Plotly-charts-3F4F75?style=flat-square&logo=plotly&logoColor=white)
![llama.cpp](https://img.shields.io/badge/llama.cpp-local%20LLM-8B5CF6?style=flat-square)
![Ollama](https://img.shields.io/badge/Ollama-supported-111111?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)

[Features](#-features) · [Screenshots](#-screenshots) · [How it works](#-how-it-works) · [Tech stack](#-tech-stack) · [Getting started](#-getting-started) · [Configuration](#-configuration)

</div>

---

## ✨ Overview

Most website-audit and data-analytics tools are paid cloud services, and general chatbots often **guess numbers** instead of calculating them. **Insight AI** takes a different approach:

> **Code computes the facts. The AI only explains them.**

Every score, statistic and chart is produced by deterministic code (TypeScript rules and Python **pandas**). Only those computed facts are handed to a small open-source language model, which turns them into a plain-language summary or answer. This retrieval-augmented generation (**RAG**) design keeps the AI grounded in real numbers — and because the models run on your own server, there is **no paid AI API and no per-request cost**.

<img src="docs/screenshots/home.jpg" alt="Insight AI home page" width="100%" />

---

## 🚀 Features

<table>
<tr>
<td width="50%" valign="top">

### 🌐 Website Analyzer
- Audits any public URL and scores it **0–100** on **SEO, Performance, Security, Accessibility and Mobile**
- Site statistics: response time, page size, links, images, requests, HTTPS, tech stack
- **AI summary** of what the site is, its key features and audience
- **Suggested questions** and streamed **Q&A** grounded in the audit
- Safe fetching: private / internal addresses are blocked

</td>
<td width="50%" valign="top">

### 📊 Data Analyst
- Drag-and-drop **CSV / Excel** upload (up to 15 MB, 100k rows)
- Automatic column & dataset type detection (Sales, Finance, Survey…)
- Interactive **Plotly** charts: trend, top categories, share, correlation heatmap
- **Outlier detection** with the IQR method
- **AI insights** + **“Chat with your data”** answered from the real statistics and rows

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🌍 Translator
- **200 languages** with Meta's **NLLB-200** (600M, int8 via CTranslate2)
- Automatic source-language detection
- Keeps your line breaks and paragraphs
- Warm, persistent worker — the model loads once

</td>
<td width="50%" valign="top">

### 💬 AI Assistant
- Floating chat on every page
- Paste a URL and it **runs an audit** and shows a summary card
- Answers stream token by token
- Stays on topic: websites, data and the app itself

</td>
</tr>
</table>

---

## 📸 Screenshots

<details open>
<summary><b>🌐 Website Analyzer</b></summary>
<br />

| Category scores & site statistics | AI summary of the site |
|:---:|:---:|
| <img src="docs/screenshots/website-audit.jpg" alt="Website audit scores" /> | <img src="docs/screenshots/website-summary.jpg" alt="AI website summary" /> |

<img src="docs/screenshots/website-qa.jpg" alt="Website Q&A" width="100%" />
<p align="center"><i>Ask anything about the audited site — answers are grounded in the audit</i></p>
</details>

<details open>
<summary><b>📊 Data Analyst</b></summary>
<br />

| Upload a dataset | Charts generated automatically |
|:---:|:---:|
| <img src="docs/screenshots/data-upload.jpg" alt="Data upload" /> | <img src="docs/screenshots/data-charts.jpg" alt="Auto charts" /> |

| AI insights from computed statistics | Chat with your data |
|:---:|:---:|
| <img src="docs/screenshots/data-insights.jpg" alt="AI insights" /> | <img src="docs/screenshots/data-chat.jpg" alt="Chat with your data" /> |

<img src="docs/screenshots/data-outliers.jpg" alt="Outlier detection" width="100%" />
<p align="center"><i>Outliers detected with the IQR method</i></p>
</details>

<details open>
<summary><b>🌍 Translator & 💬 AI Assistant</b></summary>
<br />

| Translator — 200 languages | AI Assistant auditing a pasted URL |
|:---:|:---:|
| <img src="docs/screenshots/translator.jpg" alt="Translator" /> | <img src="docs/screenshots/assistant-url-card.jpg" alt="AI assistant URL card" /> |
</details>

---

## 🧠 How it works

```mermaid
flowchart LR
    U(["User"]) -- "URL, file or text" --> UI["Next.js 16 + React 19 UI"]
    UI --> API["Next.js API routes"]
    API --> WA["Website audit engine<br/>Cheerio + scoring rules"]
    API --> PY["Python analytics<br/>pandas, NumPy, Plotly"]
    API --> TR["Translation worker<br/>NLLB-200 on CTranslate2"]
    WA -- "computed scores" --> LLM["Local LLM server<br/>llama.cpp or Ollama"]
    PY -- "statistics + matching rows" --> LLM
    LLM -- "grounded explanation" --> API
    TR -- "translation" --> API
    API -- "streamed response" --> UI
```

1. **Input** — the user enters a URL, uploads a file or types text.
2. **Compute** — TypeScript rules score the website; pandas profiles the data, finds outliers and builds charts; NLLB translates.
3. **Ground** — only the computed facts relevant to the request are put into the prompt (RAG).
4. **Explain** — a small local model (Llama 3.2 3B / Qwen 2.5 1.5B) writes the summary or answer, streamed to the browser.

> Simple statistical questions (*“what is the average revenue?”*) are answered **directly from pandas** without calling the model at all.

---

## 🛠 Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Framer Motion, Lucide icons, Lottie, react-markdown |
| **Charts** | Plotly.js (rendered from Python-generated figures) |
| **Backend** | Next.js API routes (Node.js), Cheerio HTML parser |
| **Data analysis** | Python 3, pandas, NumPy, Plotly, openpyxl |
| **Local AI** | llama.cpp `llama-server` (OpenAI-compatible) or Ollama · Llama 3.2 3B · Qwen 2.5 1.5B |
| **Translation** | NLLB-200 distilled 600M (int8) on CTranslate2, Hugging Face tokenizer, langdetect |
| **Hosting** | Ubuntu Linux, nginx (HTTPS), pm2 — CPU only, no GPU needed |

---

## 📁 Project structure

```text
insight-ai/
├── app/
│   ├── page.tsx                  # Home page with the module tabs
│   └── api/
│       ├── analyze-website/      # Website audit
│       ├── website-recommendations/ website-faqs/ website-ask/
│       ├── analyze-data/         # Upload → pandas profile + charts
│       ├── data-insights/ data-ask/
│       ├── translate/            # NLLB translation worker
│       ├── chat/                 # Floating AI assistant
│       └── ai-status/ warmup/
├── components/                   # WebsiteAnalyzer, DataAnalyzer, Translator, ChatWidget…
├── lib/
│   ├── websiteAudit.ts           # Audit engine & scoring
│   ├── llm.ts                    # Engine-agnostic LLM client (llama.cpp / Ollama)
│   ├── prompts.ts                # System prompts per feature
│   └── dataAnalysis.ts           # Grounded context + instant answers
├── analytics/
│   ├── analyze.py                # pandas profiling, outliers, Plotly charts, row lookup
│   ├── translate.py              # Persistent NLLB-200 worker
│   └── crawl.py                  # Optional headless-browser fallback
└── docs/                         # Banner & screenshots
```

---

## ⚡ Getting started

### Prerequisites
- **Node.js 20+** and npm
- **Python 3.9+**
- A local LLM server — [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server` **or** [Ollama](https://ollama.com)

### 1. Clone and install

```bash
git clone https://github.com/Kavya9109/insight-ai.git
cd insight-ai
npm install
pip install -r analytics/requirements.txt
```

### 2. Start a local model

**Ollama**
```bash
ollama pull llama3.2:3b
ollama pull qwen2.5:1.5b
```

**or llama.cpp**
```bash
llama-server -m Llama-3.2-3B-Instruct-Q4_K_M.gguf --port 8080 -t 6
```

### 3. Configure and run

```bash
cp .env.example .env.local     # then edit if needed
npm run dev                    # http://localhost:3000
```

For production: `npm run build && npm start` (behind nginx with pm2 is a good setup).

### 4. (Optional) Translator

```bash
pip install -r analytics/requirements-translate.txt
ct2-transformers-converter --model facebook/nllb-200-distilled-600M \
  --output_dir /opt/models/nllb-600M-int8 --quantization int8
```

---

## ⚙️ Configuration

All settings are environment variables — see [`.env.example`](.env.example).

| Variable | Default | Description |
|---|---|---|
| `LLM_ENGINE` | `ollama` | `ollama` or `openai` (for llama.cpp `llama-server`) |
| `LLM_HOST` | `http://127.0.0.1:11434` | LLM server URL (`:8080` for llama.cpp) |
| `LLM_CHAT_MODEL` | `llama3.2:3b` | Model for chat, data insights and data Q&A |
| `LLM_WEBSITE_MODEL` | `qwen2.5:1.5b` | Model for website summaries and Q&A |
| `LLM_NUM_THREAD` | `6` | CPU threads for inference |
| `PYTHON_BIN` | `python3` | Python executable for the analytics scripts |
| `NLLB_DIR` | `/opt/models/nllb-600M-int8` | CTranslate2 NLLB model directory |
| `AI_CHART_DESIGN` | – | Set to `1` to let the AI redesign the auto charts |

---

## 🗺 Roadmap

- [ ] User accounts with saved analysis history
- [ ] PDF export of audit and data reports
- [ ] Scheduled website monitoring with score alerts
- [ ] GPU support for larger models

---

## 👤 Author

**Kavya Prajapati** — Diploma in Computer Engineering, Government Polytechnic Ahmedabad

[![GitHub](https://img.shields.io/badge/GitHub-Kavya9109-181717?style=flat-square&logo=github)](https://github.com/Kavya9109)

<div align="center">

<sub>If you find this project useful, consider giving it a ⭐</sub>

</div>
