#!/usr/bin/env python3
"""Insight AI browser-rendered crawler.

Usage:
    crawl.py <url>   -> prints {"html": "...", "ok": true} or {"error": "..."}

Used as a fallback in lib/websiteAudit.ts when a plain fetch is blocked or the
page is JavaScript-rendered. Crawl4AI drives a real headless Chromium, so it
sees what a browser sees.
"""

import sys
import json
import asyncio

try:
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig
except Exception as e:  # noqa: BLE001
    print(json.dumps({"error": f"crawl4ai not installed: {e}"}))
    sys.exit(0)


# Realistic UA — many sites serve headless browsers a block page.
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


def pick_html(result):
    """Crawl4AI's result fields moved between versions — take the first that
    actually has content."""
    for attr in ("html", "cleaned_html", "fit_html"):
        val = getattr(result, attr, None)
        if isinstance(val, str) and len(val) > 400:
            return val
    # markdown is a str in older versions, an object with .raw_markdown in newer
    md = getattr(result, "markdown", None)
    if isinstance(md, str) and len(md) > 400:
        return md
    raw = getattr(md, "raw_markdown", None)
    if isinstance(raw, str) and len(raw) > 400:
        return raw
    return None


async def crawl(url: str) -> dict:
    browser = BrowserConfig(
        headless=True,
        user_agent=UA,
        # Chromium in a container/VPS needs these or it dies on launch.
        extra_args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    )
    run = CrawlerRunConfig(
        page_timeout=25000,
        wait_until="domcontentloaded",
        # Give client-side frameworks a moment to paint after DOM ready.
        delay_before_return_html=1.5,
        scan_full_page=False,
        verbose=False,
    )
    async with AsyncWebCrawler(config=browser) as crawler:
        result = await crawler.arun(url=url, config=run)
        if not getattr(result, "success", False):
            return {"error": getattr(result, "error_message", "crawl failed")}
        html = pick_html(result)
        if not html:
            return {"error": "page returned no usable content"}
        return {"ok": True, "html": html}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: crawl.py <url>"}))
        return
    url = sys.argv[1]
    try:
        out = asyncio.run(asyncio.wait_for(crawl(url), timeout=40))
    except asyncio.TimeoutError:
        out = {"error": "crawl timed out after 40s"}
    except Exception as e:  # noqa: BLE001
        out = {"error": str(e)}
    print(json.dumps(out, default=str))


if __name__ == "__main__":
    main()
