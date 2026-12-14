import * as cheerio from "cheerio";
import { spawn } from "node:child_process";
import path from "node:path";

export type Check = {
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
};

export type Category = {
  key: "seo" | "performance" | "security" | "accessibility" | "mobile";
  label: string;
  score: number; // 0-100
  checks: Check[];
};

export type Overview = {
  finalUrl: string;
  httpStatus: number;
  timingMs: number;
  htmlKB: number;
  title: string;
  siteName: string;
  faviconUrl: string;
  description: string;
  server: string | null;
  poweredBy: string | null;
  technologies: string[];
  wordCount: number;
  links: { internal: number; external: number };
  images: number;
  scripts: number;
  stylesheets: number;
  requestsEstimate: number;
  https: boolean;
  robotsTxt: boolean;
  robotsExcerpt: string | null;
  contentExcerpt: string;
  wikiInfo: string | null;
  blocked: boolean;
  sitemap: boolean;
};

export type AuditResult = {
  url: string;
  fetchedAt: string;
  overview: Overview;
  overall: number;
  categories: Category[];
};

function assertSafeUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.includes("://") ? raw : `https://${raw}`);
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http and https URLs are supported.");
  }
  const host = u.hostname.toLowerCase();
  const blocked =
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (blocked) throw new Error("Internal/private addresses are not allowed.");
  return u;
}

function pts(c: Check): number {
  return c.status === "pass" ? 1 : c.status === "warn" ? 0.5 : 0;
}

function scoreFromChecks(checks: Check[]): number {
  if (checks.length === 0) return 0;
  return Math.round((checks.reduce((s, c) => s + pts(c), 0) / checks.length) * 100);
}

/** Weighted score — some checks matter more for the category (e.g. SEO). */
function weightedScore(checks: Check[], weights: number[]): number {
  let got = 0;
  let max = 0;
  checks.forEach((c, i) => {
    const w = weights[i] ?? 1;
    max += w;
    got += w * pts(c);
  });
  return max ? Math.round((got / max) * 100) : 0;
}

// Realistic browser UA — many sites serve bots a block page or a challenge.
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Signals that we got a bot-challenge / "verify you are human" page instead of
// the real site (Cloudflare, etc.) — the content is then useless.
const CHALLENGE_RE =
  /just a moment|enable javascript and cookies|checking your browser|verifying you are human|attention required|cf-browser-verification|cf_chl|_cf_chl_opt/i;

// Junk/placeholder titles that bot pages serve — never use as the site name.
const JUNK_TITLE_RE =
  /^(error|errors|access denied|forbidden|403|404|400|not found|bad request|just a moment|attention required|are you a robot|please wait|loading|redirecting|untitled|sign in|log in|login|page not found|service unavailable)\b/i;

async function headOk(url: string): Promise<boolean> {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    const r = await fetch(url, {
      method: "GET",
      headers: { "User-Agent": UA },
      signal: c.signal,
      redirect: "follow",
    });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Look up background info about a site/brand on Wikipedia. Useful when the site
 * itself blocks crawling (e.g. 403) — we can still describe what it is.
 */
async function fetchWikipedia(term: string): Promise<string | null> {
  if (!term || term.length < 3) return null;
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    const api =
      "https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1" +
      "&generator=search&gsrlimit=1&prop=extracts&exintro&explaintext" +
      `&gsrsearch=${encodeURIComponent(term)}`;
    const r = await fetch(api, { headers: { "User-Agent": UA }, signal: c.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    const pages = j?.query?.pages;
    if (!pages) return null;
    const first = Object.values(pages)[0] as { title?: string; extract?: string };
    if (!first?.extract) return null;
    // Relevance guard: the article should relate to the brand term.
    const title = (first.title || "").toLowerCase();
    const tl = term.toLowerCase();
    if (!title.includes(tl) && !tl.includes(title.split(" ")[0])) return null;
    return first.extract.replace(/\s+/g, " ").trim().slice(0, 1500);
  } catch {
    return null;
  }
}

/**
 * Render the page in a local headless Chromium via Crawl4AI. Runs on our own
 * box, so there's no rate limit and nothing leaves the server — unlike Jina.
 * Costs ~500MB RAM while the browser is open, hence the hard timeout.
 */
function fetchViaCrawl4AI(target: string): Promise<string | null> {
  if (process.env.CRAWL4AI === "0") return Promise.resolve(null);
  const script = path.join(process.cwd(), "analytics", "crawl.py");
  const python = process.env.PYTHON_BIN || "python3";

  return new Promise((resolve) => {
    let out = "";
    const proc = spawn(python, [script, target]);
    // Kill it if Chromium wedges — the Python side also self-limits at 40s.
    const timer = setTimeout(() => proc.kill("SIGKILL"), 50_000);

    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", () => {});
    proc.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    proc.on("close", () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        resolve(j.ok && typeof j.html === "string" ? j.html : null);
      } catch {
        resolve(null);
      }
    });
  });
}

/**
 * When a direct fetch is blocked (bot challenge / JS-only / login shell), retry
 * through Jina AI Reader — a free service that renders the page in a real
 * browser and returns the rendered HTML. Beats most JS-rendered sites.
 */
async function fetchViaJina(target: string): Promise<string | null> {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 22000);
    const r = await fetch(`https://r.jina.ai/${target}`, {
      headers: {
        "User-Agent": UA,
        "X-Return-Format": "html",
        "X-Timeout": "20",
        // A free key lifts the anonymous rate limit substantially.
        ...(process.env.JINA_API_KEY
          ? { Authorization: `Bearer ${process.env.JINA_API_KEY}` }
          : {}),
      },
      signal: c.signal,
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const txt = await r.text();
    return txt && txt.length > 400 ? txt : null;
  } catch {
    return null;
  }
}

/** Fetch a text file (e.g. robots.txt), returning a trimmed excerpt or null. */
async function fetchText(url: string, maxChars = 1200): Promise<string | null> {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    const r = await fetch(url, {
      headers: { "User-Agent": UA },
      signal: c.signal,
      redirect: "follow",
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const txt = (await r.text()).trim();
    return txt ? txt.slice(0, maxChars) : null;
  } catch {
    return null;
  }
}

/**
 * Detect technologies from precise fingerprints only (script URLs, specific
 * markers, headers) to avoid false positives from incidental substrings.
 */
function detectTech($: cheerio.CheerioAPI, html: string, headers: Headers): string[] {
  const tech = new Set<string>();
  const generator = $('meta[name="generator"]').attr("content")?.toLowerCase() || "";
  const server = headers.get("server")?.toLowerCase() || "";
  const powered = headers.get("x-powered-by")?.toLowerCase() || "";
  const h = html.toLowerCase();
  // Collect external script/style URLs — the most reliable fingerprints.
  const assets = [
    ...$("script[src]").map((_, el) => $(el).attr("src") || "").toArray(),
    ...$('link[rel="stylesheet"][href]').map((_, el) => $(el).attr("href") || "").toArray(),
  ]
    .join(" ")
    .toLowerCase();
  const has = (re: RegExp) => re.test(assets) || re.test(h);

  // CMS / site builders (generator meta or path markers — very reliable)
  if (generator.includes("wordpress") || /\/wp-(content|includes)\//.test(h)) tech.add("WordPress");
  if (generator.includes("wix") || /static\.wixstatic\.com/.test(h)) tech.add("Wix");
  if (generator.includes("shopify") || /cdn\.shopify\.com/.test(h)) tech.add("Shopify");
  if (generator.includes("squarespace") || /squarespace\.com/.test(assets)) tech.add("Squarespace");
  if (generator.includes("hugo")) tech.add("Hugo");
  if (generator.includes("ghost")) tech.add("Ghost");
  if (generator.includes("drupal") || /\/sites\/(all|default)\/(files|modules)\//.test(h)) tech.add("Drupal");
  if (generator.includes("webflow") || /assets\.website-files\.com|\.webflow\./.test(h)) tech.add("Webflow");

  // JS frameworks (specific markers / bundle names only)
  if (/__next_data__/.test(h) || /\/_next\/static\//.test(h)) tech.add("Next.js");
  else if ($("[data-reactroot]").length || has(/react(-dom)?[.@][\w.-]*\.js|react\.production/)) tech.add("React");
  if (/\/_nuxt\//.test(h)) tech.add("Nuxt");
  else if ($("[data-v-app]").length || $("[data-server-rendered]").length || has(/vue(@|\.)(global|runtime|esm|min)/)) tech.add("Vue");
  if ($("[ng-version]").length || has(/(@angular|angular(\.min)?\.js|polyfills\.[\w]+\.js.*zone)/)) tech.add("Angular");
  if (has(/jquery[-.]?\d|jquery(\.min)?\.js/)) tech.add("jQuery");
  if (has(/svelte[-.]/)) tech.add("Svelte");

  // CSS frameworks (require the actual asset)
  if (has(/bootstrap(\.bundle)?(\.min)?\.(css|js)/)) tech.add("Bootstrap");

  // Analytics / tags (domain-based — accurate)
  if (/googletagmanager\.com/.test(h)) tech.add("Google Tag Manager");
  if (/google-analytics\.com|gtag\/js/.test(h)) tech.add("Google Analytics");
  if (/connect\.facebook\.net/.test(h)) tech.add("Meta Pixel");
  if (/static\.hotjar\.com/.test(h)) tech.add("Hotjar");
  if (/clarity\.ms/.test(h)) tech.add("Microsoft Clarity");

  // Server / CDN (headers — accurate)
  if (server.includes("nginx")) tech.add("Nginx");
  if (server.includes("apache")) tech.add("Apache");
  if (server.includes("cloudflare") || headers.get("cf-ray")) tech.add("Cloudflare");
  if (server.includes("vercel") || headers.get("x-vercel-id")) tech.add("Vercel");
  if (powered.includes("express")) tech.add("Express");
  if (powered.includes("php")) tech.add("PHP");
  if (powered.includes("asp.net")) tech.add("ASP.NET");

  return [...tech];
}

export async function runWebsiteAudit(rawUrl: string): Promise<AuditResult> {
  const url = assertSafeUrl(rawUrl);
  const origin = `${url.protocol}//${url.host}`;

  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
  } catch (e) {
    clearTimeout(timeout);
    const msg =
      (e as Error).name === "AbortError"
        ? "The site took too long to respond (15s timeout)."
        : `Couldn't reach the site: ${(e as Error).message}`;
    throw new Error(msg);
  }
  clearTimeout(timeout);

  const timingMs = Date.now() - started;
  const headers = res.headers;
  const isHttps = new URL(res.url).protocol === "https:";

  let html = await res.text();
  let htmlKB = Math.round((Buffer.byteLength(html, "utf8") / 1024) * 10) / 10;
  let $ = cheerio.load(html);

  // General check: did we actually receive the REAL page, or a bot challenge /
  // login wall / error / placeholder / JS-only shell?
  const readable = (h: string, doc: cheerio.CheerioAPI, ok: boolean) => {
    const title = doc("title").first().text().trim();
    const words = doc("body").text().replace(/\s+/g, " ").trim().split(/\s+/).filter(Boolean).length;
    return (
      ok &&
      !CHALLENGE_RE.test(title) &&
      !CHALLENGE_RE.test(h.slice(0, 4000)) &&
      !JUNK_TITLE_RE.test(title) &&
      Buffer.byteLength(h, "utf8") / 1024 >= 3 &&
      words >= 40
    );
  };

  let pageReadable = readable(html, $, res.ok && res.status < 400);

  // Direct fetch was blocked. Try a local headless browser first (no rate
  // limit, nothing leaves the box), then Jina Reader as a last resort.
  if (!pageReadable) {
    for (const attempt of [fetchViaCrawl4AI, fetchViaJina]) {
      const rendered = await attempt(res.url);
      if (!rendered) continue;
      const rendered$ = cheerio.load(rendered);
      if (readable(rendered, rendered$, true)) {
        html = rendered;
        $ = rendered$;
        htmlKB = Math.round((Buffer.byteLength(html, "utf8") / 1024) * 10) / 10;
        pageReadable = true;
        break;
      }
    }
  }

  const rawTitle = $("title").first().text().trim();
  const blocked = !pageReadable;
  const wordCount = $("body").text().replace(/\s+/g, " ").trim().split(/\s+/).filter(Boolean).length;

  // Brand term for the Wikipedia lookup (registrable label, e.g. chatgpt / wikipedia)
  const hostParts = url.hostname.replace(/^www\./, "").split(".");
  const brand = hostParts.length >= 2 ? hostParts[hostParts.length - 2] : hostParts[0];

  // robots.txt + sitemap.xml + Wikipedia background, best-effort, parallel
  const [robotsRaw, sitemap, wikiInfo] = await Promise.all([
    fetchText(`${origin}/robots.txt`),
    headOk(`${origin}/sitemap.xml`),
    fetchWikipedia(brand),
  ]);
  const robotsTxt = !!robotsRaw;

  // ---------- collected signals ----------
  const title = $("title").first().text().trim();
  const metaDesc = $('meta[name="description"]').attr("content")?.trim() || "";
  const h1Count = $("h1").length;
  const ogTags = $('meta[property^="og:"]').length;
  const twitterTags = $('meta[name^="twitter:"]').length;
  const htmlLang = $("html").attr("lang");
  const jsonLd = $('script[type="application/ld+json"]').length;
  const metaRobots = $('meta[name="robots"]').attr("content") || "";
  const favicon = $('link[rel~="icon"]').length > 0;
  const ogTitle = $('meta[property="og:title"]').attr("content")?.trim() || "";
  const ogSite = $('meta[property="og:site_name"]').attr("content")?.trim() || "";
  const appName = $('meta[name="application-name"]').attr("content")?.trim() || "";

  // Resolve a favicon URL (page-declared, else the conventional /favicon.ico)
  const favHref =
    $('link[rel~="icon"]').first().attr("href") ||
    $('link[rel="apple-touch-icon"]').first().attr("href");
  let faviconUrl = `${origin}/favicon.ico`;
  if (favHref) {
    try {
      faviconUrl = new URL(favHref, res.url).toString();
    } catch {
      /* keep default */
    }
  }

  // Best non-AI display name for the site. When the page is a challenge/block,
  // its title is junk ("Just a moment…"), so fall back to the capitalized brand.
  const brandTitle = brand.charAt(0).toUpperCase() + brand.slice(1);
  const notJunk = (s: string) => (s && !JUNK_TITLE_RE.test(s.trim()) ? s.trim() : "");
  const nameCandidate = blocked
    ? ""
    : ogSite || notJunk(ogTitle) || notJunk(title) || appName;
  const siteName =
    nameCandidate && nameCandidate.length >= 2 && nameCandidate.length <= 80
      ? nameCandidate
      : brandTitle;

  // ---------- crawl the actual visible content (so the AI knows what the
  // site is about, not just its meta tags) ----------
  const headings = $("h1, h2, h3")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length > 1)
    .slice(0, 25);
  const paragraphs = $("p, li")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length > 40)
    .slice(0, 25);
  const navLabels = $("nav a, header a")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length > 1 && t.length < 30)
    .slice(0, 20);
  const contentExcerpt = [
    headings.length ? `Headings: ${headings.join(" | ")}` : "",
    navLabels.length ? `Navigation: ${navLabels.join(", ")}` : "",
    paragraphs.length ? `Content:\n${paragraphs.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 2800);

  const allLinks = $("a[href]").toArray();
  let internal = 0;
  let external = 0;
  for (const el of allLinks) {
    const href = $(el).attr("href") || "";
    if (href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    try {
      const dest = new URL(href, res.url);
      if (dest.host === url.host) internal++;
      else external++;
    } catch {
      /* skip */
    }
  }

  const totalImages = $("img").length;
  const scripts = $("script[src]").length;
  const inlineScripts = $("script:not([src])").length;
  const styles = $('link[rel="stylesheet"]').length;
  const iframes = $("iframe").length;
  const requestsEstimate = scripts + styles + totalImages + iframes + 1;
  const encoding = headers.get("content-encoding");
  const cacheControl = headers.get("cache-control");
  const technologies = detectTech($, html, headers);

  // ---------- SEO (core checks only) ----------
  const seo: Check[] = [
    title
      ? title.length >= 10 && title.length <= 65
        ? { label: "Title tag", status: "pass", detail: `${title.length} chars` }
        : { label: "Title tag", status: "warn", detail: `Length ${title.length} — aim for 10–65` }
      : { label: "Title tag", status: "fail", detail: "Missing <title>" },
    metaDesc
      ? metaDesc.length >= 50 && metaDesc.length <= 160
        ? { label: "Meta description", status: "pass", detail: `${metaDesc.length} chars` }
        : { label: "Meta description", status: "warn", detail: `Length ${metaDesc.length} — aim for 50–160` }
      : { label: "Meta description", status: "fail", detail: "Missing meta description" },
    h1Count === 1
      ? { label: "H1 heading", status: "pass", detail: "Exactly one <h1>" }
      : { label: "H1 heading", status: h1Count === 0 ? "fail" : "warn", detail: `${h1Count} <h1> tags` },
    !/noindex/i.test(metaRobots)
      ? { label: "Indexability", status: "pass", detail: "Search engines can index it" }
      : { label: "Indexability", status: "fail", detail: "Page set to noindex" },
    ogTags > 0
      ? { label: "Social / Open Graph", status: "pass", detail: `${ogTags} og + ${twitterTags} twitter tags` }
      : { label: "Social / Open Graph", status: "warn", detail: "No share tags" },
    sitemap || jsonLd > 0
      ? { label: "Discoverability", status: "pass", detail: [sitemap && "sitemap", jsonLd > 0 && "structured data"].filter(Boolean).join(" + ") }
      : { label: "Discoverability", status: "warn", detail: "No sitemap or structured data" },
  ];

  // ---------- Performance ----------
  const perf: Check[] = [
    timingMs < 800
      ? { label: "Response time", status: "pass", detail: `${timingMs} ms` }
      : timingMs < 2500
        ? { label: "Response time", status: "warn", detail: `${timingMs} ms — could be faster` }
        : { label: "Response time", status: "fail", detail: `${timingMs} ms — slow` },
    htmlKB < 150
      ? { label: "HTML document size", status: "pass", detail: `${htmlKB} KB` }
      : { label: "HTML document size", status: htmlKB < 400 ? "warn" : "fail", detail: `${htmlKB} KB — large` },
    encoding
      ? { label: "Compression", status: "pass", detail: `Served with ${encoding}` }
      : { label: "Compression", status: "warn", detail: "No gzip/br compression" },
    cacheControl
      ? { label: "Caching headers", status: "pass", detail: cacheControl }
      : { label: "Caching headers", status: "warn", detail: "No cache-control header" },
    requestsEstimate < 40
      ? { label: "Request count", status: "pass", detail: `~${requestsEstimate} requests` }
      : { label: "Request count", status: requestsEstimate < 80 ? "warn" : "fail", detail: `~${requestsEstimate} requests` },
    scripts < 20
      ? { label: "Scripts", status: "pass", detail: `${scripts} external, ${inlineScripts} inline` }
      : { label: "Scripts", status: "warn", detail: `${scripts} external scripts — consider bundling` },
  ];

  // ---------- Security ----------
  const csp = headers.get("content-security-policy");
  const hsts = headers.get("strict-transport-security");
  const xcto = headers.get("x-content-type-options");
  const xfo = headers.get("x-frame-options");
  const referrer = headers.get("referrer-policy");
  const mixedContent = isHttps && /<(img|script|link)[^>]+(src|href)=["']http:\/\//i.test(html);

  const security: Check[] = [
    isHttps
      ? { label: "HTTPS", status: "pass", detail: "Served over HTTPS" }
      : { label: "HTTPS", status: "fail", detail: "Site is not using HTTPS" },
    hsts
      ? { label: "HSTS", status: "pass", detail: "Strict-Transport-Security set" }
      : { label: "HSTS", status: "warn", detail: "No HSTS header" },
    csp
      ? { label: "Content-Security-Policy", status: "pass", detail: "Present" }
      : { label: "Content-Security-Policy", status: "warn", detail: "No CSP header" },
    xcto
      ? { label: "X-Content-Type-Options", status: "pass", detail: xcto }
      : { label: "X-Content-Type-Options", status: "warn", detail: "Missing (nosniff recommended)" },
    xfo || (csp && /frame-ancestors/i.test(csp))
      ? { label: "Clickjacking protection", status: "pass", detail: xfo || "via CSP frame-ancestors" }
      : { label: "Clickjacking protection", status: "warn", detail: "No X-Frame-Options / frame-ancestors" },
    referrer
      ? { label: "Referrer-Policy", status: "pass", detail: referrer }
      : { label: "Referrer-Policy", status: "warn", detail: "No Referrer-Policy header" },
    !mixedContent
      ? { label: "Mixed content", status: "pass", detail: "No insecure http resources" }
      : { label: "Mixed content", status: "fail", detail: "Loads http resources on an https page" },
  ];

  // ---------- Accessibility ----------
  const imgsNoAlt = $("img").filter((_, el) => !$(el).attr("alt")).length;
  const inputs = $("input, select, textarea").length;
  const labels = $("label").length;
  const landmarks = $("[role], main, nav, header, footer").length;
  const buttonsNoText = $("button").filter((_, el) => !$(el).text().trim() && !$(el).attr("aria-label")).length;

  const a11y: Check[] = [
    htmlLang
      ? { label: "Language attribute", status: "pass", detail: `lang="${htmlLang}"` }
      : { label: "Language attribute", status: "fail", detail: "Missing <html lang>" },
    totalImages === 0 || imgsNoAlt === 0
      ? { label: "Image alt text", status: "pass", detail: totalImages === 0 ? "No images" : "All images have alt" }
      : { label: "Image alt text", status: imgsNoAlt <= totalImages / 2 ? "warn" : "fail", detail: `${imgsNoAlt}/${totalImages} missing alt` },
    inputs === 0 || labels >= inputs
      ? { label: "Form labels", status: "pass", detail: inputs === 0 ? "No form fields" : "Inputs appear labelled" }
      : { label: "Form labels", status: "warn", detail: `${inputs} inputs, ${labels} labels` },
    landmarks > 0
      ? { label: "Landmarks/roles", status: "pass", detail: `${landmarks} semantic landmarks` }
      : { label: "Landmarks/roles", status: "warn", detail: "No semantic landmarks" },
    buttonsNoText === 0
      ? { label: "Button labels", status: "pass", detail: "Buttons have text/aria-label" }
      : { label: "Button labels", status: "warn", detail: `${buttonsNoText} buttons without a label` },
  ];

  // ---------- Mobile ----------
  const viewport = $('meta[name="viewport"]').attr("content");
  const fixedWidth = /width\s*=\s*\d+px/i.test(html) && !viewport;
  const mobile: Check[] = [
    viewport
      ? /width=device-width/i.test(viewport)
        ? { label: "Viewport meta", status: "pass", detail: viewport }
        : { label: "Viewport meta", status: "warn", detail: `Present but no device-width` }
      : { label: "Viewport meta", status: "fail", detail: "Missing viewport meta tag" },
    !fixedWidth
      ? { label: "Responsive layout", status: "pass", detail: "No fixed-pixel width detected" }
      : { label: "Responsive layout", status: "warn", detail: "Fixed-width layout hints found" },
    $('meta[name="theme-color"]').length
      ? { label: "Theme color", status: "pass", detail: "Set for mobile browsers" }
      : { label: "Theme color", status: "warn", detail: "No theme-color meta" },
    favicon
      ? { label: "Favicon", status: "pass", detail: "Defined" }
      : { label: "Favicon", status: "warn", detail: "No favicon link" },
  ];

  const categories: Category[] = [
    // SEO weighted: title & indexability matter most, social tags least.
    { key: "seo", label: "SEO", score: weightedScore(seo, [2, 1.5, 1, 2.5, 0.5, 1]), checks: seo },
    { key: "performance", label: "Performance", score: scoreFromChecks(perf), checks: perf },
    { key: "security", label: "Security", score: scoreFromChecks(security), checks: security },
    { key: "accessibility", label: "Accessibility", score: scoreFromChecks(a11y), checks: a11y },
    { key: "mobile", label: "Mobile", score: scoreFromChecks(mobile), checks: mobile },
  ];

  const overall = Math.round(
    categories.reduce((s, c) => s + c.score, 0) / categories.length
  );

  const overview: Overview = {
    finalUrl: res.url,
    httpStatus: res.status,
    timingMs,
    htmlKB,
    title,
    siteName,
    faviconUrl,
    description: metaDesc,
    server: headers.get("server"),
    poweredBy: headers.get("x-powered-by"),
    technologies,
    wordCount,
    links: { internal, external },
    images: totalImages,
    scripts,
    stylesheets: styles,
    requestsEstimate,
    https: isHttps,
    robotsTxt,
    robotsExcerpt: robotsRaw,
    contentExcerpt,
    wikiInfo,
    blocked,
    sitemap,
  };

  return { url: rawUrl, fetchedAt: new Date().toISOString(), overview, overall, categories };
}

/**
 * Tiny context for the description/FAQ models — only what's needed to say what
 * the site is. Keeping this small massively cuts CPU prefill time.
 */
export function siteBrief(a: AuditResult): string {
  const o = a.overview;
  const lines = [
    `Site: ${o.siteName || o.finalUrl}`,
    `URL: ${o.finalUrl}`,
  ];
  if (o.blocked) {
    // We didn't get the real page (gated / error / empty / JS-only).
    lines.push(
      "",
      "IMPORTANT: The real page content could NOT be read (the site is login-gated, bot-protected, JavaScript-rendered, or returned an empty/error page). Do NOT rely on any page text. Describe the site using the Wikipedia background below and your own verified knowledge only."
    );
  } else {
    if (o.description) lines.push(`Description: ${o.description}`);
  }
  if (o.wikiInfo) {
    lines.push("", "Background (Wikipedia):", o.wikiInfo.slice(0, 900));
  }
  if (!o.blocked && o.contentExcerpt) {
    lines.push("", "Page content (sample):", o.contentExcerpt.slice(0, 700));
  }
  return lines.join("\n");
}

/**
 * Question-aware context for Q&A. Only ships the audit sections the question
 * actually asks about — prefill time on CPU scales with prompt length, so
 * sending all five categories for a "what is this site" question is wasted work.
 */
export function auditBrief(a: AuditResult, question: string): string {
  const o = a.overview;
  const q = question.toLowerCase();

  const lines = [
    `URL: ${o.finalUrl} (HTTP ${o.httpStatus})`,
    `Title: ${o.title || "—"}`,
    `Overall score: ${a.overall}/100`,
  ];
  if (o.description) lines.push(`Description: ${o.description}`);

  // Which categories did they ask about? Include only those in full.
  const topics: Record<Category["key"], RegExp> = {
    seo: /seo|search|rank|keyword|meta|title|index|sitemap|robots|canonical/,
    performance: /perf|speed|fast|slow|load|size|latency|response|cache|compress/,
    security: /secur|https|ssl|tls|header|hsts|csp|xss|clickjack|safe|encrypt/,
    accessibility: /access|a11y|alt|screen ?reader|aria|label|contrast|disab/,
    mobile: /mobile|phone|responsive|viewport|tablet|touch/,
  };
  const asked = a.categories.filter((c) => topics[c.key].test(q));
  // Nothing matched, or they asked broadly — send scores only, not every check.
  const wantsAll = /score|audit|overall|summary|how good|report|all/.test(q);

  if (asked.length) {
    lines.push("");
    for (const c of asked) {
      lines.push(`${c.label} (${c.score}/100):`);
      for (const ch of c.checks) lines.push(`  - [${ch.status.toUpperCase()}] ${ch.label}: ${ch.detail}`);
    }
  } else if (wantsAll) {
    lines.push("", "Category scores:");
    for (const c of a.categories) lines.push(`  - ${c.label}: ${c.score}/100`);
  }

  // Technical facts are cheap and often asked about.
  if (/tech|stack|built|framework|server|cms|wordpress|react/.test(q)) {
    lines.push(
      "",
      `Technologies: ${o.technologies.join(", ") || "none detected"}`,
      `Server: ${o.server || "unknown"}${o.poweredBy ? ` (${o.poweredBy})` : ""}`
    );
  }
  if (/robots|crawl|scrape|allow/.test(q) && o.robotsExcerpt) {
    lines.push("", "robots.txt (excerpt):", o.robotsExcerpt.slice(0, 500));
  }
  if (o.wikiInfo) {
    lines.push("", "BACKGROUND (Wikipedia — reliable):", o.wikiInfo.slice(0, 900));
  }
  if (!o.blocked && o.contentExcerpt) {
    lines.push("", "PAGE CONTENT (sample):", o.contentExcerpt.slice(0, 900));
  }
  return lines.join("\n");
}

/** Flatten a FULL audit into text. Kept for exports/reports — not for chat. */
export function auditToContext(a: AuditResult): string {
  const o = a.overview;
  const lines = [
    `URL: ${o.finalUrl} (HTTP ${o.httpStatus})`,
    `Title: ${o.title || "—"}`,
    `Description: ${o.description || "—"}`,
    `Server header: ${o.server || "unknown"}`,
    `Response ${o.timingMs}ms, HTML ${o.htmlKB}KB, ~${o.requestsEstimate} requests, ${o.wordCount} words`,
    `Links: ${o.links.internal} internal / ${o.links.external} external; Images: ${o.images}`,
    `Overall score: ${a.overall}/100`,
    "",
  ];
  if (o.wikiInfo) {
    lines.push("BACKGROUND (from Wikipedia — reliable, use this for the description):", o.wikiInfo, "");
  }
  for (const c of a.categories) {
    lines.push(`${c.label} (${c.score}/100):`);
    for (const ch of c.checks) lines.push(`  - [${ch.status.toUpperCase()}] ${ch.label}: ${ch.detail}`);
    lines.push("");
  }
  if (!o.blocked && o.contentExcerpt) {
    lines.push("PAGE CONTENT (crawled from the live page):", o.contentExcerpt, "");
  }
  if (o.robotsExcerpt) {
    lines.push("robots.txt (excerpt):", o.robotsExcerpt, "");
  }
  return lines.join("\n");
}
