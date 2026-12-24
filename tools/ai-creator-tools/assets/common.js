/* Shared copy/download helpers */
(function () {
  "use strict";
  function textOf(id) { var el = document.getElementById(id); return el ? el.textContent : ""; }
  window.HubUI = {
    download: function (filename, text, type) {
      var blob = new Blob([text], { type: type || "text/plain;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    },
    copy: function (text, btn) {
      function done() { if (btn) { var t = btn.textContent; btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = t; }, 1200); } }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
      function fallback() { var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) {} ta.remove(); }
    },
    esc: function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button[data-copy],button[data-dl]");
    if (!b) return;
    if (b.hasAttribute("data-copy")) HubUI.copy(textOf(b.getAttribute("data-copy")), b);
    else HubUI.download(b.getAttribute("data-file") || "download.txt", textOf(b.getAttribute("data-dl")));
  });
})();
