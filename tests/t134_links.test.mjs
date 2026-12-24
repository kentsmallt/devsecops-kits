import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const LIVE = new Set([
  "mtf-regime-macd-adx-quant-suite",
  "polymarket-edge-kit",
  "agentcost-guard-kit",
  "mcp-guard-kit",
  "rulesguard-kit",
]);
const TOOL_TARGET = {
  "rulesguard-scanner": "rulesguard-kit",
  "token-cost-calculator": "agentcost-guard-kit",
  "mcp-config-auditor": "mcp-guard-kit",
  "polymarket-vig-calculator": "polymarket-edge-kit",
  "portfolio-rebalancer": null, // AlphaBalance Pro not live -> store root
  "freelance-rate-invoice-calculator": null, // FreelanceOS Pro not live -> store root
  "prompt-injection-tester": null, // PromptShield Pro not live -> store root
  "ai-readiness-geo-checker": null, // Apify GEO Actor primary CTA + Gumroad store root
};
const PAGES = ["index.html", ...fs.readdirSync(path.join(ROOT, "tools")).filter((f) => f.endsWith(".html")).map((f) => "tools/" + f), ...fs.readdirSync(path.join(ROOT, "packs")).filter((f) => f.endsWith(".html")).map((f) => "packs/" + f)];

function gumroadLinks(html) {
  return [...html.matchAll(/href="(https:\/\/nutty230\.gumroad\.com[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

test("links: every Gumroad href points at the store root or a LIVE product slug", () => {
  for (const p of PAGES) {
    for (const href of gumroadLinks(read(p))) {
      const u = new URL(href);
      if (u.pathname === "/" || u.pathname === "") continue;
      const m = u.pathname.match(/^\/l\/([a-z0-9-]+)$/);
      assert.ok(m && LIVE.has(m[1]), p + " links to unknown Gumroad product: " + href);
    }
  }
});

test("links: every Gumroad href carries utm_source=github_pages and a campaign", () => {
  for (const p of PAGES) {
    for (const href of gumroadLinks(read(p))) {
      const u = new URL(href);
      assert.equal(u.searchParams.get("utm_source"), "github_pages", p + " missing utm_source: " + href);
      assert.ok(u.searchParams.get("utm_medium"), p + " missing utm_medium: " + href);
      assert.ok(u.searchParams.get("utm_campaign"), p + " missing utm_campaign: " + href);
    }
  }
});

for (const [tool, slug] of Object.entries(TOOL_TARGET)) {
  test("links: " + tool + " result CTA targets " + (slug || "store root") + " with tool_result UTM", () => {
    const h = read("tools/" + tool + ".html");
    const aside = h.match(/<aside class="result-cta"[\s\S]*?<\/aside>/);
    assert.ok(aside, "result-moment CTA missing in " + tool);
    const links = gumroadLinks(aside[0]).map((x) => new URL(x));
    assert.ok(links.length >= 1, "result CTA has no Gumroad link");
    for (const u of links) {
      assert.equal(u.searchParams.get("utm_medium"), "tool_result");
      assert.equal(u.searchParams.get("utm_campaign"), tool);
    }
    if (slug) {
      assert.ok(links.some((u) => u.pathname === "/l/" + slug), "result CTA must link to /l/" + slug);
    } else {
      assert.ok(links.some((u) => u.pathname === "/"), "store-only tool result CTA must link to the Gumroad store root");
      assert.ok(/browse all Pro kits on Gumroad/i.test(aside[0]), "store-only tool result CTA needs honest store copy");
      assert.ok(!gumroadLinks(h).some((x) => new URL(x).pathname === "/l/mtf-regime-macd-adx-quant-suite" && !/Related:/.test(h.slice(Math.max(0, h.indexOf(x.replace(/&/g, "&amp;")) - 10), h.indexOf(x.replace(/&/g, "&amp;")) + 400))), "unrelated MACD link presented as the product");
    }
  });
}

test("links: portfolio-rebalancer no longer sends buyers to the MACD suite as its main offer", () => {
  const h = read("tools/portfolio-rebalancer.html");
  assert.ok(!/btn-primary" href="https:\/\/nutty230\.gumroad\.com\/l\/mtf-regime/.test(h));
  assert.ok(!/>MACD\+ADX (Quant )?Suite \(\$29\)/.test(h), "MACD link must be labelled as related");
});

test("links: index PolyEdge card points to the live Polymarket Edge Kit", () => {
  const h = read("index.html");
  const cp = h.slice(h.indexOf('id="creator-packs"'), h.indexOf('id="tools"'));
  assert.ok(cp.includes("/l/polymarket-edge-kit"));
  assert.ok(!/Pro Launching on Gumroad<\/span><span class="pill quant">Prediction Markets/.test(cp));
});

test("links: internal hrefs resolve to existing files", () => {
  for (const p of PAGES) {
    const dir = path.dirname(path.join(ROOT, p));
    for (const m of read(p).matchAll(/href="([^"#:?]+)(#[^"]*)?"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|\.\/$)/.test(href) || href === "../") continue;
      const target = path.resolve(dir, href);
      assert.ok(fs.existsSync(target), p + " -> missing " + href);
    }
  }
});

test("scripts: every inline script on tool and pack pages parses", () => {
  for (const p of PAGES) {
    for (const m of read(p).matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) new Function(m[1]);
  }
});
