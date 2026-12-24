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
  // Batch 1 & 2 products verified live via /l/<slug>.json on 2026-12-25
  "ai-devsecops-pro-bundle",
  "freelanceos-pro",
  "viralmotion-pro",
  "alphabalance-pro",
  "tactileos-studio-sfx",
  "promptshield-kit",
  "pineedge-v6-trader-suite",
  "evalbench-kit",
  "webhookguard-kit",
  // Round 3: verified live (HTTP 200) on 2026-12-25
  "secretsweep-ci-kit",
  "ecommerce-profit-cro-kit",
]);
const TOOL_TARGET = {
  "rulesguard-scanner": "rulesguard-kit",
  "token-cost-calculator": "agentcost-guard-kit",
  "mcp-config-auditor": "mcp-guard-kit",
  "polymarket-vig-calculator": "polymarket-edge-kit",
  "portfolio-rebalancer": "alphabalance-pro", // live since 2026-12-24
  "freelance-rate-invoice-calculator": "freelanceos-pro", // live since 2026-12-24
  "prompt-injection-tester": "promptshield-kit", // live since 2026-12-24
  "ai-readiness-geo-checker": null, // Apify GEO Actor primary CTA + Gumroad store root
  "mcp-security-scanner": "promptshield-kit",
  "email-deliverability-checker": null,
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

const NEW_RELEASES = ["ai-devsecops-pro-bundle","promptshield-kit","evalbench-kit","webhookguard-kit","pineedge-v6-trader-suite","alphabalance-pro","freelanceos-pro","viralmotion-pro","tactileos-studio-sfx"];
test("links: new-releases section features all 9 Batch 1 & 2 Gumroad products", () => {
  const h = read("index.html");
  const sec = h.slice(h.indexOf('id="new-releases"'), h.indexOf('id="open-source-apis"'));
  for (const slug of NEW_RELEASES) assert.ok(sec.includes("/l/" + slug + "?"), "new-releases missing " + slug);
});

test("links: Apify section links all 3 published Apify Store actors with API example", () => {
  const h = read("index.html");
  const a0 = h.indexOf('id="apify-actors"');
  const sec = h.slice(a0, h.indexOf('id="tools"', a0));
  for (const a of ["apify-ai-readiness-geo-auditor", "apify-email-mx-verifier", "apify-mcp-security-auditor"]) {
    assert.ok(sec.includes('href="https://apify.com/0xnut6/' + a), "missing Apify Store link " + a);
    assert.ok(sec.includes("https://api.apify.com/v2/acts/0xnut6~" + a + "/run-sync-get-dataset-items"), "missing API example " + a);
  }
  assert.ok(!sec.includes("apify.com/actor-badge"), "official actor badge 404s while listing is pending");
});

test("links: live Batch 1 & 2 products are no longer labelled as launching", () => {
  const h = read("index.html");
  for (const name of ["PromptShield Kit</h3>", "EvalBench Kit</h3>", "WebhookGuard Kit v1.0</h3>"]) {
    const i = h.indexOf(name); const card = h.slice(h.lastIndexOf("<article", i), i);
    assert.ok(!/pill launching/.test(card), name + " still says launching");
  }
  for (const pg of ["packs/freelanceos-pro.html", "packs/tactileos-sfx.html", "packs/viralmotion-pro.html"]) {
    assert.ok(!/Launching on (our )?Gumroad/.test(read(pg)), pg + " still says launching");
  }
});
