#!/usr/bin/env python3
"""Verification suite for the AI Creator Tools Hub.

Usage: python3 tests/verify_hub.py [--live] [--skip-network]
  --live          also fetch the deployed GitHub Pages URLs and require HTTP 200
  --skip-network  skip outbound link checks
"""
import json, os, re, shutil, subprocess, sys, tempfile, urllib.request, urllib.error
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://kentsmallt.github.io/devsecops-kits/tools/ai-creator-tools/"
PAGES = ["index.html", "llms-txt-generator/index.html", "mcp-security-linter/index.html",
         "shorts-safezone-srt/index.html", "shopify-margin-calc/index.html"]
results = []

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + (("  -- " + str(detail)) if detail and not cond else ""))

class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = ""; self.in_title = False; self.meta = {}; self.links = []; self.scripts = []
        self.ld = []; self.in_ld = False; self.canon = None; self.ids = set(); self.h1 = 0; self.anchors = []
        self.stack = []; self.errors = []
    VOID = {"meta", "link", "img", "br", "hr", "input", "source", "area", "base", "col", "embed", "track", "wbr"}
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a: self.ids.add(a["id"])
        if tag == "title": self.in_title = True
        if tag == "h1": self.h1 += 1
        if tag == "meta":
            key = a.get("name") or a.get("property")
            if key: self.meta[key] = a.get("content", "")
        if tag == "link":
            self.links.append(a)
            if a.get("rel") == "canonical": self.canon = a.get("href")
        if tag == "script":
            if a.get("src"): self.scripts.append(a["src"])
            self.in_ld = a.get("type") == "application/ld+json"
            if self.in_ld: self.ld.append("")
        if tag == "a" and a.get("href"): self.anchors.append(a["href"])
        if tag not in self.VOID: self.stack.append(tag)
    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
        if tag == "script": self.in_ld = False
        if tag in self.VOID: return
        if self.stack and self.stack[-1] == tag: self.stack.pop()
        elif tag in self.stack:
            while self.stack and self.stack[-1] != tag:
                self.errors.append("unclosed <" + self.stack.pop() + "> before </" + tag + ">")
            if self.stack: self.stack.pop()
    def handle_data(self, d):
        if self.in_title: self.title += d
        if self.in_ld and self.ld: self.ld[-1] += d

def read(p):
    with open(os.path.join(ROOT, p), encoding="utf-8") as f: return f.read()

# 1. existence + parsing
parsed = {}
for p in PAGES + ["sitemap.xml", "robots.txt", "llms.txt"]:
    check(f"exists: {p}", os.path.isfile(os.path.join(ROOT, p)))
for p in PAGES:
    parser = P(); src = read(p); parser.feed(src); parser.close()
    parsed[p] = parser
    leftovers = [t for t in parser.stack if t not in ("html", "body", "head")]
    check(f"html parses cleanly: {p}", not parser.errors and not leftovers, parser.errors + leftovers)
    check(f"doctype + lang: {p}", src.lstrip().lower().startswith("<!doctype html>") and 'lang="en"' in src[:200])
try:
    sm = ET.parse(os.path.join(ROOT, "sitemap.xml")).getroot()
    locs = [e.text for e in sm.iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    check("sitemap.xml parses and lists all 5 pages", sorted(locs) == sorted(BASE + p.replace("index.html", "") for p in PAGES), locs)
except Exception as e:
    check("sitemap.xml parses", False, e)
rb = read("robots.txt")
check("robots.txt has Sitemap directive", "Sitemap: " + BASE + "sitemap.xml" in rb and "User-agent:" in rb)
ll = read("llms.txt")
check("llms.txt follows llmstxt structure (# H1, > summary, links)", ll.startswith("# ") and "\n> " in ll and ll.count("](https://") >= 5)

# 2. SEO tags + JSON-LD
titles, descs, canons = [], [], []
for p, parser in parsed.items():
    slug = p.replace("index.html", "")
    titles.append(parser.title.strip()); descs.append(parser.meta.get("description", "")); canons.append(parser.canon)
    check(f"title present: {p}", 10 < len(parser.title.strip()) <= 80, parser.title)
    check(f"meta description: {p}", 50 <= len(parser.meta.get("description", "")) <= 200, parser.meta.get("description"))
    check(f"canonical: {p}", parser.canon == BASE + slug, parser.canon)
    check(f"OpenGraph tags: {p}", all(parser.meta.get(k) for k in ("og:title", "og:description", "og:url", "og:type")) and parser.meta.get("og:url") == BASE + slug)
    check(f"viewport + single h1: {p}", "viewport" in parser.meta and parser.h1 == 1)
    ok = len(parser.ld) >= 1; types = []
    for block in parser.ld:
        try:
            d = json.loads(block); t = d.get("@type"); types += t if isinstance(t, list) else [t]
            ok = ok and d.get("@context") == "https://schema.org"
        except Exception as e:
            ok = False
    check(f"JSON-LD valid + WebApplication: {p}", ok and "WebApplication" in types, types)
    # local assets exist, no external CDN
    refs = parser.scripts + [l.get("href") for l in parser.links if l.get("rel") == "stylesheet"]
    base_dir = os.path.dirname(os.path.join(ROOT, p))
    missing = [r for r in refs if r and not r.startswith("data:") and (r.startswith("http") or not os.path.isfile(os.path.normpath(os.path.join(base_dir, r))))]
    check(f"local assets resolve, no CDN: {p}", not missing, missing)
check("titles unique", len(set(titles)) == 5, titles)
check("descriptions unique", len(set(descs)) == 5)
check("canonicals unique", len(set(canons)) == 5)

# internal links resolve
broken = []
for p, parser in parsed.items():
    base_dir = os.path.dirname(os.path.join(ROOT, p))
    for h in parser.anchors + parser.scripts:
        if h.startswith(("http", "mailto:", "#", "data:")): continue
        t = os.path.normpath(os.path.join(base_dir, h.split("#")[0]))
        if os.path.isdir(t): t = os.path.join(t, "index.html")
        if not os.path.isfile(t): broken.append((p, h))
check("internal links resolve", not broken, broken)

# 3. JS syntax + logic
node = shutil.which("node")
js_files = sorted("assets/" + f for f in os.listdir(os.path.join(ROOT, "assets")) if f.endswith(".js"))
for f in js_files:
    r = subprocess.run([node, "--check", os.path.join(ROOT, f)], capture_output=True, text=True)
    check(f"JS syntax: {f}", r.returncode == 0, r.stderr)

LOGIC = r'''
const path = require("path"), assert = require("assert");
const A = path.join(process.argv[1], "assets");
const G = require(path.join(A, "llms-gen.js")), M = require(path.join(A, "mcp-lint.js")), S = require(path.join(A, "shorts-tools.js")), C = require(path.join(A, "margin-calc.js"));
const out = [];
function t(name, fn) { try { fn(); out.push([name, true]); } catch (e) { out.push([name, false, String(e.message)]); } }
t("llms: generates llms.txt with H1, summary and absolute links", () => {
  const o = G.generateAll({ name: "Acme", url: "acme.io", description: "Widgets", pages: "Pricing | /pricing | Plans\nhttps://acme.io/docs", policies: { GPTBot: "block", ClaudeBot: "allow" } });
  assert(o.llms.startsWith("# Acme\n")); assert(o.llms.includes("> Widgets")); assert(o.llms.includes("- [Pricing](https://acme.io/pricing): Plans")); assert(o.llms.includes("(https://acme.io/docs)"));
  assert(/User-agent: GPTBot\nDisallow: \//.test(o.robots)); assert(/User-agent: ClaudeBot\nAllow: \//.test(o.robots)); assert(!o.robots.includes("PerplexityBot"));
  const j = JSON.parse(o.jsonld.replace(/<\/?script[^>]*>/g, "")); assert.equal(j["@graph"][0]["@type"], "Organization"); assert.equal(j["@graph"][1].url, "https://acme.io/");
});
t("llms: empty input does not throw", () => { const o = G.generateAll({}); assert(o.llms.startsWith("# ")); });
t("mcp: sample vulnerable config scores critical and finds all rule classes", () => {
  const r = M.lint(M.SAMPLE); assert(r.ok); assert(r.risk >= 75, "risk " + r.risk);
  const rules = new Set(r.findings.map(f => f.rule));
  ["hardcoded-secret", "unpinned-package", "broad-filesystem", "shell-command", "remote-pipe-shell", "insecure-http"].forEach(x => assert(rules.has(x), "missing " + x));
  assert(!r.findings.some(f => f.server === "pinned-safe"), "pinned-safe flagged");
});
t("mcp: hardened output removes secrets, pins packages, upgrades http", () => {
  const r = M.lint(M.SAMPLE); const h = JSON.parse(r.hardened);
  assert(!r.hardened.includes("ghp_EXAMPLE")); assert(!r.hardened.includes("abcdef1234567890"));
  assert.equal(h.mcpServers["remote-search"].url, "https://mcp.example.com/sse");
  assert(h.mcpServers.filesystem.args[1].includes("@PINNED_VERSION")); assert.notEqual(h.mcpServers.filesystem.args[2], "/");
  assert(r.diff.includes("+"));
});
t("mcp: hardened example scores 0", () => {
  const safe = JSON.stringify({ mcpServers: { fs: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2025.8.21", "/home/you/app"] }, r: { url: "https://mcp.example.com/sse", headers: { Authorization: "Bearer ${TOKEN}" } } } });
  const r = M.lint(safe); assert.equal(r.risk, 0, JSON.stringify(r.findings));
});
t("mcp: invalid JSON reported, JSONC tolerated", () => {
  assert.equal(M.lint("{bad").ok, false);
  assert.equal(M.lint('{ // c\n "mcpServers": { "a": { "command": "node", }, }, }').ok, true);
});
t("shorts: safe-zone geometry", () => {
  assert.equal(S.checkSafeZone({ x: .2, y: .4, w: .4, h: .08 }, ["tiktok", "shorts"]).safe, true);
  assert.equal(S.checkSafeZone({ x: .2, y: .85, w: .4, h: .05 }, ["tiktok"]).safe, false);
  assert.equal(S.checkSafeZone({ x: .8, y: .5, w: .15, h: .05 }, ["shorts"]).safe, false);
  const sb = S.suggestedBox(["tiktok", "shorts", "reels"]);
  assert.equal(S.checkSafeZone({ x: sb.x, y: sb.centerY - .03, w: sb.w, h: .06 }, ["tiktok", "shorts", "reels"]).safe, true);
});
t("shorts: caption cleaner fixes overlaps, tags, numbering, line length", () => {
  const r = S.cleanCaptions(S.SAMPLE_SRT, { maxChars: 32, maxLines: 2 });
  const srt = S.toSrt(r.cues);
  assert(!srt.includes("<i>")); assert(r.outputCount >= 4);
  for (let i = 0; i < r.cues.length; i++) { const c = r.cues[i]; assert(c.end > c.start); if (i) assert(c.start >= r.cues[i - 1].end, "overlap remains"); c.text.split("\n").forEach(l => assert(Array.from(l).length <= 32, "long line: " + l)); assert(c.text.split("\n").length <= 2); }
  const nums = srt.split("\n\n").map(b => b.split("\n")[0]); nums.forEach((n, i) => assert.equal(+n, i + 1));
});
t("shorts: VTT input parsed and exported", () => {
  const r = S.cleanCaptions("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello world\n"); assert.equal(r.format, "vtt"); assert.equal(r.cues.length, 1); assert(S.toVtt(r.cues).startsWith("WEBVTT"));
});
t("margin: unit economics math", () => {
  const i = { price: 100, cogs: 20, feePct: 3, feeFixed: 0, shipping: 10, adMode: "cpa", cpa: 10, refundRatePct: 0 };
  const u = C.unitEconomics(i); assert(Math.abs(u.fees - 3) < 1e-9); assert(Math.abs(u.expectedProfit - 57) < 1e-9); assert(Math.abs(u.breakEvenRoas - 100 / 67) < 1e-9);
  const r = C.unitEconomics(Object.assign({}, i, { refundRatePct: 10 })); assert(Math.abs(r.expectedProfit - (0.9 * 100 - 20 - 3 - 10 - 10)) < 1e-9, "refund model " + r.expectedProfit);
  const roas = C.unitEconomics(Object.assign({}, i, { adMode: "roas", roas: 4 })); assert(Math.abs(roas.adCost - 25) < 1e-9);
});
t("margin: price-drop vs bundle simulation + target price solver", () => {
  const i = { price: 50, cogs: 12, feePct: 2.9, feeFixed: .3, shipping: 5, adMode: "cpa", cpa: 10, refundRatePct: 5, dropPct: 15, bundleCogs: 3, bundleDiscountPct: 0, monthlyUnits: 100 };
  const s = C.simulate(i); assert(Math.abs(s.match.price - 42.5) < 1e-9); assert(s.bundle.expectedProfit > s.match.expectedProfit); assert.equal(s.recommendation, "bundle");
  const p = C.priceForMargin(i, 20); assert(Math.abs(C.unitEconomics(i, p).netMarginPct - 20) < 0.01);
});
console.log(JSON.stringify(out));
'''
if node:
    r = subprocess.run([node, "-e", LOGIC, ROOT], capture_output=True, text=True)
    try:
        for item in json.loads(r.stdout.strip().splitlines()[-1]):
            check("logic: " + item[0], item[1], item[2] if len(item) > 2 else "")
    except Exception:
        check("logic: node harness ran", False, r.stderr[-800:])
else:
    check("node available", False)

# 4. headless browser render (optional if Chrome exists)
chrome = next((shutil.which(c) for c in ("google-chrome", "chromium", "chromium-browser") if shutil.which(c)), None)
if chrome:
    tmp = tempfile.mkdtemp()
    hooks = {
        "index.html": "document.querySelectorAll('.grid .card').length>=6",
        "llms-txt-generator/index.html": "document.getElementById('out-llms').textContent.startsWith('# Acme Analytics') && document.getElementById('out-jsonld').textContent.includes('Organization')",
        "mcp-security-linter/index.html": "+document.getElementById('score').textContent>=75 && document.querySelectorAll('#findings tbody tr').length>=5 && document.getElementById('out-diff').textContent.includes('+')",
        "shorts-safezone-srt/index.html": "document.getElementById('zone-result').textContent.length>5 && /^1\\n/.test(document.getElementById('srtout').textContent)",
        "shopify-margin-calc/index.html": "/^\\$?-?\\$/.test(document.getElementById('profit').textContent) && document.querySelectorAll('#scenario tbody tr').length===6",
    }
    for p in PAGES:
        d = os.path.join(tmp, p.replace("/", "_")); os.makedirs(d)
        src = read(p).replace("</body>", "<script>window.addEventListener('load',function(){var ok=false,err='';try{ok=!!(" + hooks[p] + ")}catch(e){err=String(e)}document.documentElement.setAttribute('data-uitest', ok?'pass':'fail:'+err)});</script></body>")
        # write into a mirror so relative assets resolve
        mirror = os.path.join(tmp, "site")
        if not os.path.isdir(mirror): shutil.copytree(ROOT, mirror, ignore=shutil.ignore_patterns(".git", "tests"))
        with open(os.path.join(mirror, p), "w", encoding="utf-8") as f: f.write(src)
        r = subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=3000", "--dump-dom", "file://" + os.path.join(mirror, p)], capture_output=True, text=True, timeout=90)
        m = re.search(r'data-uitest="([^"]*)"', r.stdout)
        check(f"headless render + UI logic: {p}", m and m.group(1) == "pass", m.group(1) if m else "no marker")
        errs = [l for l in r.stderr.splitlines() if "Uncaught" in l or "SyntaxError" in l]
        check(f"headless no JS errors: {p}", not errs, errs[:3])
    shutil.rmtree(tmp, ignore_errors=True)
else:
    print("INFO headless Chrome not found; browser checks skipped")

# 5. CTA links
ALLOWED = re.compile(r"^https://(apify\.com/0xnut6/[a-z0-9-]+|nutty230\.gumroad\.com(/.*)?|github\.com/kentsmallt/[A-Za-z0-9._-]+|kentsmallt\.github\.io/)")
external = sorted({h.replace("&amp;", "&") for parser in parsed.values() for h in parser.anchors if h.startswith("http")})
for u in external:
    check(f"external link on allowlist: {u}", ALLOWED.match(u))
cta_targets = {
    "llms-txt-generator/index.html": "https://apify.com/0xnut6/apify-ai-readiness-geo-auditor",
    "mcp-security-linter/index.html": "https://apify.com/0xnut6/apify-mcp-security-auditor",
    "shopify-margin-calc/index.html": "https://apify.com/0xnut6/apify-shopify-store-intel",
}
for p, target in cta_targets.items():
    check(f"contextual CTA present: {p}", any(h.startswith(target) for h in parsed[p].anchors))
for p in PAGES:
    check(f"Gumroad CTA present: {p}", any(h.startswith("https://nutty230.gumroad.com") for h in parsed[p].anchors))

def status(u):
    req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (hub-verifier)"})
    try:
        with urllib.request.urlopen(req, timeout=25) as r: return r.status
    except urllib.error.HTTPError as e: return e.code
    except Exception as e: return str(e)

if "--skip-network" not in sys.argv:
    for u in external:
        s = status(u.split("?")[0])
        check(f"live link HTTP 200: {u}", s == 200, s)
if "--live" in sys.argv:
    for p in [BASE + x.replace("index.html", "") for x in PAGES] + [BASE + x for x in ("sitemap.xml", "robots.txt", "llms.txt")]:
        s = status(p)
        check(f"live GitHub Pages HTTP 200: {p}", s == 200, s)

passed = sum(1 for r in results if r[1]); total = len(results)
print(f"\nRESULT: {passed}/{total} checks passed")
sys.exit(0 if passed == total else 1)
