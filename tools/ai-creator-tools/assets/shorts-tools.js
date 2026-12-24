/* 9:16 safe-zone geometry + SRT/VTT caption cleaner core (client + Node) */
(function (root) {
  "use strict";
  // Danger zones as fractions of a 1080x1920 frame. Approximate, based on commonly
  // published 2025-2026 creator safe-zone guides; platform UI shifts with app updates.
  var ZONES = {
    tiktok: [
      { id: "top", label: "Top header (Following / For You, search)", x: 0, y: 0, w: 1, h: 0.08 },
      { id: "right", label: "Right action rail (like, comment, share)", x: 0.86, y: 0.30, w: 0.14, h: 0.50 },
      { id: "bottom", label: "Bottom caption, username & music bar", x: 0, y: 0.78, w: 1, h: 0.22 }
    ],
    shorts: [
      { id: "top", label: "Top header (search, menu)", x: 0, y: 0, w: 1, h: 0.06 },
      { id: "right", label: "Right action rail (like, dislike, comment, remix)", x: 0.85, y: 0.42, w: 0.15, h: 0.42 },
      { id: "bottom", label: "Bottom title, channel & subscribe bar", x: 0, y: 0.80, w: 0.85, h: 0.20 }
    ],
    reels: [
      { id: "top", label: "Top header", x: 0, y: 0, w: 1, h: 0.10 },
      { id: "right", label: "Right action rail", x: 0.86, y: 0.55, w: 0.14, h: 0.30 },
      { id: "bottom", label: "Bottom caption & audio bar", x: 0, y: 0.80, w: 1, h: 0.20 }
    ]
  };
  function rectsOverlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  // textBox: fractional rect {x,y,w,h}; platforms: array of keys
  function checkSafeZone(textBox, platforms) {
    var hits = [];
    (platforms || Object.keys(ZONES)).forEach(function (p) {
      (ZONES[p] || []).forEach(function (z) { if (rectsOverlap(textBox, z)) hits.push({ platform: p, zone: z.id, label: z.label }); });
    });
    var outOfFrame = textBox.x < 0 || textBox.y < 0 || textBox.x + textBox.w > 1.0001 || textBox.y + textBox.h > 1.0001;
    return { safe: hits.length === 0 && !outOfFrame, hits: hits, outOfFrame: outOfFrame };
  }
  // Suggested safe headline box (fractions) that avoids all zones for the chosen platforms
  function suggestedBox(platforms) {
    var top = 0.10, bottom = 0.78, right = 0.85;
    (platforms || Object.keys(ZONES)).forEach(function (p) {
      (ZONES[p] || []).forEach(function (z) {
        if (z.id === "top") top = Math.max(top, z.y + z.h + 0.02);
        if (z.id === "bottom") bottom = Math.min(bottom, z.y - 0.02);
        if (z.id === "right") right = Math.min(right, z.x - 0.02);
      });
    });
    return { x: 0.06, y: top, w: right - 0.06, h: bottom - top, centerY: (top + bottom) / 2 };
  }

  // ---------- captions ----------
  function parseTime(s) {
    var m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(String(s).trim());
    if (!m) return null;
    var h = m[1] ? parseInt(m[1], 10) : 0, mi = parseInt(m[2], 10), se = parseInt(m[3], 10);
    var ms = parseInt((m[4] + "00").slice(0, 3), 10);
    return ((h * 60 + mi) * 60 + se) * 1000 + ms;
  }
  function pad(n, l) { n = String(n); while (n.length < l) n = "0" + n; return n; }
  function fmtTime(ms, sep) {
    ms = Math.max(0, Math.round(ms));
    var h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, x = ms % 1000;
    return pad(h, 2) + ":" + pad(m, 2) + ":" + pad(s, 2) + (sep || ",") + pad(x, 3);
  }
  function parseCaptions(text) {
    var src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
    var isVtt = /^WEBVTT/.test(src);
    var blocks = src.split(/\n{2,}/);
    var cues = [], errors = [];
    blocks.forEach(function (b) {
      var lines = b.split("\n").filter(function (l, i) { return !(i === 0 && /^(WEBVTT|NOTE|STYLE|REGION)/.test(l.trim()) && b.split("\n").length === 1) ; });
      if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)/.test(lines[0].trim()) && !lines.some(function (l) { return l.indexOf("-->") >= 0; })) return;
      var ti = -1;
      for (var i = 0; i < lines.length; i++) if (lines[i].indexOf("-->") >= 0) { ti = i; break; }
      if (ti < 0) { if (lines.join("").trim() && !/^\d+$/.test(lines.join("").trim())) errors.push("Skipped block without timing: " + lines[0].slice(0, 40)); return; }
      var parts = lines[ti].split("-->");
      var start = parseTime(parts[0]), end = parseTime(parts[1]);
      if (start == null || end == null) { errors.push("Bad timestamp: " + lines[ti]); return; }
      var body = lines.slice(ti + 1).join("\n");
      cues.push({ start: start, end: end, text: body });
    });
    return { cues: cues, errors: errors, format: isVtt ? "vtt" : "srt" };
  }
  function stripTags(t) { return String(t).replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/\{\\[^}]*\}/g, ""); }
  function visibleLen(t) { return Array.from(String(t)).length; }
  function wrapLine(text, max) {
    var words = text.split(/\s+/).filter(Boolean), lines = [], cur = "";
    // CJK text without spaces: wrap by character
    if (words.length <= 1 && visibleLen(text) > max && /[\u3000-\u9fff\uff00-\uffef]/.test(text)) {
      var chars = Array.from(text.trim());
      for (var c = 0; c < chars.length; c += max) lines.push(chars.slice(c, c + max).join(""));
      return lines;
    }
    words.forEach(function (w) {
      if (!cur) cur = w;
      else if (visibleLen(cur + " " + w) <= max) cur += " " + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function cleanCaptions(text, opts) {
    opts = opts || {};
    var maxChars = opts.maxChars || 32, maxLines = opts.maxLines || 2, minGap = opts.minGap == null ? 40 : opts.minGap;
    var strip = opts.stripTags !== false;
    var parsed = parseCaptions(text);
    var log = parsed.errors.slice();
    var cues = parsed.cues.map(function (c) { return { start: c.start, end: c.end, text: strip ? stripTags(c.text) : c.text }; });
    // normalize whitespace
    cues.forEach(function (c) { c.text = c.text.split("\n").map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean).join("\n"); });
    var before = cues.length;
    cues = cues.filter(function (c) { return c.text.length > 0; });
    if (before - cues.length) log.push("Removed " + (before - cues.length) + " empty cue(s).");
    cues.forEach(function (c) { if (c.end <= c.start) { log.push("Fixed non-positive duration at " + fmtTime(c.start) + "."); c.end = c.start + 1000; } });
    cues.sort(function (a, b) { return a.start - b.start || a.end - b.end; });
    // merge exact duplicate consecutive cues
    var merged = [];
    cues.forEach(function (c) {
      var p = merged[merged.length - 1];
      if (p && p.text === c.text && c.start <= p.end + minGap) { p.end = Math.max(p.end, c.end); log.push("Merged duplicate cue \"" + c.text.slice(0, 30) + "\"."); }
      else merged.push(c);
    });
    cues = merged;
    var overlaps = 0;
    for (var i = 0; i < cues.length - 1; i++) {
      var a = cues[i], b = cues[i + 1];
      if (a.end > b.start - minGap) {
        overlaps++;
        var newEnd = b.start - minGap;
        if (newEnd - a.start >= 300) a.end = newEnd;
        else { a.end = Math.max(a.start + 300, newEnd); b.start = a.end + minGap; if (b.end <= b.start) b.end = b.start + 500; }
      }
    }
    if (overlaps) log.push("Resolved " + overlaps + " overlapping / too-close timestamp pair(s).");
    var rewrapped = 0, tooLong = 0;
    var out = [];
    cues.forEach(function (c) {
      var flat = c.text.replace(/\n/g, " ");
      var lines = wrapLine(flat, maxChars);
      if (lines.join("\n") !== c.text) rewrapped++;
      if (lines.length <= maxLines) { out.push({ start: c.start, end: c.end, text: lines.join("\n") }); return; }
      // split long cues into several sequential cues, time proportional to text length
      tooLong++;
      var groups = [];
      for (var k = 0; k < lines.length; k += maxLines) groups.push(lines.slice(k, k + maxLines));
      var total = groups.reduce(function (t, g) { return t + g.join(" ").length; }, 0) || 1;
      var t0 = c.start, dur = c.end - c.start;
      groups.forEach(function (g, gi) {
        var share = dur * g.join(" ").length / total;
        var t1 = gi === groups.length - 1 ? c.end : Math.round(t0 + share);
        out.push({ start: Math.round(t0), end: t1, text: g.join("\n") });
        t0 = t1;
      });
    });
    if (rewrapped) log.push("Re-flowed " + rewrapped + " cue(s) to max " + maxChars + " characters per line.");
    if (tooLong) log.push("Split " + tooLong + " cue(s) longer than " + maxLines + " lines.");
    // final pass: ensure no overlap introduced by minimum durations
    for (i = 0; i < out.length - 1; i++) if (out[i].end > out[i + 1].start) out[i].end = out[i + 1].start;
    out = out.filter(function (c) { return c.end > c.start; });
    if (!log.length) log.push("No problems found.");
    return { cues: out, log: log, inputCount: parsed.cues.length, outputCount: out.length, format: parsed.format };
  }
  function toSrt(cues) {
    return cues.map(function (c, i) { return (i + 1) + "\n" + fmtTime(c.start, ",") + " --> " + fmtTime(c.end, ",") + "\n" + c.text; }).join("\n\n") + (cues.length ? "\n" : "");
  }
  function toVtt(cues) {
    return "WEBVTT\n\n" + cues.map(function (c) { return fmtTime(c.start, ".") + " --> " + fmtTime(c.end, ".") + "\n" + c.text; }).join("\n\n") + (cues.length ? "\n" : "");
  }
  var SAMPLE_SRT = "1\n00:00:00,000 --> 00:00:03,200\nWait for the satisfying part at the end of this oddly long caption line\n\n2\n00:00:02,800 --> 00:00:05,000\n<i>Second caption overlaps the first one</i>\n\n3\n00:00:05,000 --> 00:00:05,000\nZero duration cue\n\n3\n00:00:06,000 --> 00:00:08,500\nSecond caption overlaps the first one\n\n5\n00:00:09,000 --> 00:00:12,000\n\n";

  var api = { ZONES: ZONES, rectsOverlap: rectsOverlap, checkSafeZone: checkSafeZone, suggestedBox: suggestedBox, parseTime: parseTime, fmtTime: fmtTime, parseCaptions: parseCaptions, cleanCaptions: cleanCaptions, toSrt: toSrt, toVtt: toVtt, wrapLine: wrapLine, SAMPLE_SRT: SAMPLE_SRT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ShortsTools = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
