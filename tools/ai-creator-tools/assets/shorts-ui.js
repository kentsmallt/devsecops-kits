(function () {
  "use strict";
  var cv = document.getElementById("preview"), ctx = cv.getContext("2d");
  var W = cv.width, H = cv.height;
  var img = null;
  var COLORS = { tiktok: "rgba(255,64,129,", shorts: "rgba(255,193,7,", reels: "rgba(129,140,248," };
  var NAMES = { tiktok: "TikTok", shorts: "Shorts", reels: "Reels" };
  function $(id) { return document.getElementById(id); }
  function platforms() { return Array.prototype.map.call(document.querySelectorAll(".plat:checked"), function (c) { return c.value; }); }
  function wrap(text, maxW, size) {
    ctx.font = "800 " + size + "px system-ui, sans-serif";
    var words = text.split(/\s+/).filter(Boolean), lines = [], cur = "";
    if (words.length <= 1 && /[\u3000-\u9fff]/.test(text)) words = Array.from(text);
    var sep = words.length && Array.from(text).length === words.length && /[\u3000-\u9fff]/.test(text) ? "" : " ";
    words.forEach(function (w) {
      var t = cur ? cur + sep + w : w;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function headlineBox() {
    var size = +$("hs").value, text = $("headline").value || " ";
    var lines = wrap(text, W * 0.8, size);
    ctx.font = "800 " + size + "px system-ui, sans-serif";
    var tw = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; }));
    var lh = size * 1.2, th = lh * lines.length, pad = size * 0.3;
    var cx = (+$("hx").value / 100) * W, cy = (+$("hy").value / 100) * H;
    return { lines: lines, size: size, lh: lh, cx: cx, cy: cy, x: cx - tw / 2 - pad, y: cy - th / 2 - pad, w: tw + pad * 2, h: th + pad * 2 };
  }
  function drawPlaceholder() {
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#1e3a8a"); g.addColorStop(0.5, "#0f766e"); g.addColorStop(1, "#581c87");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,.12)";
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.45, W * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.font = "500 22px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Upload a frame to preview", W / 2, H * 0.45);
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (img) {
      var s = Math.max(W / img.width, H / img.height), dw = img.width * s, dh = img.height * s;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else drawPlaceholder();
    // frame border hint for non 9:16 uploads
    var plats = platforms();
    plats.forEach(function (p, pi) {
      ShortsTools.ZONES[p].forEach(function (z) {
        ctx.fillStyle = COLORS[p] + "0.32)"; ctx.fillRect(z.x * W, z.y * H, z.w * W, z.h * H);
        ctx.strokeStyle = COLORS[p] + "0.9)"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.strokeRect(z.x * W, z.y * H, z.w * W, z.h * H); ctx.setLineDash([]);
        if (z.id !== "right") {
          ctx.fillStyle = "#fff"; ctx.font = "600 18px system-ui, sans-serif"; ctx.textAlign = "left";
          var ly = z.id === "top" ? z.y * H + z.h * H - 10 - pi * 22 : z.y * H + 24 + pi * 22;
          ctx.fillText(NAMES[p] + ": " + z.label, 12, ly);
        }
      });
    });
    var b = headlineBox();
    var res = ShortsTools.checkSafeZone({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H }, plats);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    b.lines.forEach(function (l, i) {
      var y = b.cy - (b.lines.length * b.lh) / 2 + b.lh * (i + 0.5);
      ctx.lineWidth = b.size * 0.16; ctx.strokeStyle = "rgba(0,0,0,.85)"; ctx.lineJoin = "round";
      ctx.font = "800 " + b.size + "px system-ui, sans-serif";
      ctx.strokeText(l, b.cx, y); ctx.fillStyle = "#fff"; ctx.fillText(l, b.cx, y);
    });
    ctx.strokeStyle = res.safe ? "#34d399" : "#fb7185"; ctx.lineWidth = 4; ctx.strokeRect(b.x, b.y, b.w, b.h);
    var out = $("zone-result");
    if (!plats.length) out.innerHTML = "Select at least one platform overlay.";
    else if (res.safe) out.innerHTML = '<span class="ok"><strong>✓ Safe:</strong> the headline is outside all selected UI danger zones.</span>';
    else out.innerHTML = '<span class="bad"><strong>✗ Covered by UI:</strong></span> ' + HubUI.esc(res.hits.map(function (h) { return NAMES[h.platform] + " " + h.label; }).concat(res.outOfFrame ? ["headline extends outside the frame"] : []).join("; "));
    $("hxv").textContent = $("hx").value + "%"; $("hyv").textContent = $("hy").value + "%"; $("hsv").textContent = b.size + "px";
  }
  ["hx", "hy", "hs", "headline"].forEach(function (id) { $(id).addEventListener("input", draw); });
  document.querySelectorAll(".plat").forEach(function (c) { c.addEventListener("change", draw); });
  function loadFile(file) {
    if (!file || !/^image\//.test(file.type)) return;
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () { img = im; draw(); URL.revokeObjectURL(url); };
    im.src = url;
  }
  $("img").addEventListener("change", function (e) { loadFile(e.target.files[0]); });
  var stage = cv.parentElement;
  ["dragover", "dragenter"].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); }); });
  stage.addEventListener("drop", function (e) { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
  // drag headline
  var dragging = false;
  function pos(e) { var r = cv.getBoundingClientRect(); var p = e.touches ? e.touches[0] : e; return { x: (p.clientX - r.left) / r.width * 100, y: (p.clientY - r.top) / r.height * 100 }; }
  function move(e) { if (!dragging) return; e.preventDefault(); var p = pos(e); $("hx").value = Math.round(Math.min(100, Math.max(0, p.x))); $("hy").value = Math.round(Math.min(100, Math.max(0, p.y))); draw(); }
  cv.addEventListener("pointerdown", function (e) { dragging = true; cv.setPointerCapture(e.pointerId); move(e); });
  cv.addEventListener("pointermove", move);
  cv.addEventListener("pointerup", function () { dragging = false; });
  $("snap").addEventListener("click", function () {
    var sb = ShortsTools.suggestedBox(platforms());
    $("hx").value = Math.round((sb.x + sb.w / 2) * 100);
    // iterate vertical to fit box inside safe band
    $("hy").value = Math.round(sb.centerY * 100); draw();
    var b = headlineBox();
    var top = sb.y * H, bot = (sb.y + sb.h) * H;
    if (b.h > bot - top) { $("hs").value = Math.max(24, Math.floor(+$("hs").value * (bot - top) / b.h)); draw(); b = headlineBox(); }
    if (b.y < top) $("hy").value = Math.round((top + b.h / 2) / H * 100);
    if (b.y + b.h > bot) $("hy").value = Math.round((bot - b.h / 2) / H * 100);
    draw();
  });
  $("dlpng").addEventListener("click", function () {
    cv.toBlob(function (blob) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "safezone-preview.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500); }, "image/png");
  });
  draw();

  // captions
  var last = null;
  function clean() {
    var txt = $("srt").value;
    if (!txt.trim()) { $("srtout").textContent = ""; $("srtlog").innerHTML = ""; last = null; return; }
    last = ShortsTools.cleanCaptions(txt, { maxChars: +$("maxchars").value || 32, maxLines: +$("maxlines").value || 2, minGap: +$("mingap").value || 0, stripTags: $("striptags").checked });
    $("srtout").textContent = ShortsTools.toSrt(last.cues);
    $("srtlog").innerHTML = '<li>Input cues: ' + last.inputCount + " → output cues: " + last.outputCount + "</li>" + last.log.map(function (l) { return "<li>" + HubUI.esc(l) + "</li>"; }).join("");
  }
  ["srt", "maxchars", "maxlines", "mingap"].forEach(function (id) { $(id).addEventListener("input", clean); });
  $("striptags").addEventListener("change", clean);
  $("srtsample").addEventListener("click", function () { $("srt").value = ShortsTools.SAMPLE_SRT; clean(); });
  $("srtfile").addEventListener("change", function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { $("srt").value = r.result; clean(); }; r.readAsText(f); });
  $("dlsrt").addEventListener("click", function () { if (last) HubUI.download("captions.clean.srt", ShortsTools.toSrt(last.cues)); });
  $("dlvtt").addEventListener("click", function () { if (last) HubUI.download("captions.clean.vtt", ShortsTools.toVtt(last.cues), "text/vtt"); });
  $("srt").value = ShortsTools.SAMPLE_SRT; clean();
})();
