import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("wave2: mcp-security-scanner.html has SEO meta, 14 rules, presets, and paid CTAs", () => {
  const html = read("tools/mcp-security-scanner.html");
  assert.ok(html.includes('rel="canonical" href="https://kentsmallt.github.io/devsecops-kits/tools/mcp-security-scanner.html"'));
  assert.ok(html.includes("application/ld+json"));
  assert.ok(html.includes('data-preset="vulnerable"'));
  assert.ok(html.includes('data-preset="hardened"'));
  for (let i = 1; i <= 14; i++) {
    const id = "MCP-" + String(i).padStart(3, "0");
    assert.ok(html.includes(id), "missing rule " + id);
  }
  assert.ok(html.includes("https://apify.com/0xnut6/apify-mcp-security-auditor"));
  assert.ok(html.includes("https://nutty230.gumroad.com/l/promptshield-kit"));
  assert.ok(html.includes("https://nutty230.gumroad.com/l/ai-devsecops-pro-bundle"));
  assert.ok(html.includes("@apify/actors-mcp-server"));
  for (const m of html.matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
    new Function(m[1]);
  }
});

test("wave2: email-deliverability-checker.html has live DoH, hygiene checks, fallback, and Apify CTA", () => {
  const html = read("tools/email-deliverability-checker.html");
  assert.ok(html.includes('rel="canonical" href="https://kentsmallt.github.io/devsecops-kits/tools/email-deliverability-checker.html"'));
  assert.ok(html.includes("application/ld+json"));
  assert.ok(html.includes("https://cloudflare-dns.com/dns-query"));
  assert.ok(html.includes("application/dns-json"));
  assert.ok(html.includes("_dmarc."));
  assert.ok(html.includes("v=spf1"));
  assert.ok(html.includes("DISPOSABLE"));
  assert.ok(html.includes("ROLE_PREFIXES"));
  assert.ok(html.includes("dohNotice"));
  assert.ok(html.includes("https://apify.com/0xnut6/apify-email-mx-verifier"));
  assert.ok(html.includes("0xnut6~apify-email-mx-verifier"));
  for (const m of html.matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
    new Function(m[1]);
  }
});

test("wave2: index.html features all 3 micro-tools and Apify Actor #4", () => {
  const html = read("index.html");
  assert.ok(html.includes("tools/ai-readiness-geo-checker.html"));
  assert.ok(html.includes("tools/mcp-security-scanner.html"));
  assert.ok(html.includes("tools/email-deliverability-checker.html"));
  assert.ok(html.includes("https://github.com/kentsmallt/apify-website-tech-contact-extractor"));
});

test("wave2: sitemap.xml and llms.txt cover all 3 featured micro-tools and 4 Apify Actors", () => {
  const sm = read("sitemap.xml");
  for (const f of ["ai-readiness-geo-checker.html", "mcp-security-scanner.html", "email-deliverability-checker.html"]) {
    assert.ok(sm.includes("https://kentsmallt.github.io/devsecops-kits/tools/" + f), "sitemap missing " + f);
  }
  const llms = read("llms.txt");
  for (const f of ["ai-readiness-geo-checker.html", "mcp-security-scanner.html", "email-deliverability-checker.html"]) {
    assert.ok(llms.includes("https://kentsmallt.github.io/devsecops-kits/tools/" + f), "llms.txt missing " + f);
  }
  assert.ok(llms.includes("apify-ai-readiness-geo-auditor"));
  assert.ok(llms.includes("apify-email-mx-verifier"));
  assert.ok(llms.includes("apify-mcp-security-auditor"));
  assert.ok(llms.includes("apify-website-tech-contact-extractor"));
});
