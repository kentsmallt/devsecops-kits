(function () {
  "use strict";
  var ids = ["name", "url", "description", "details", "pages", "contact", "sameAs"];
  function val(id) { var el = document.getElementById(id); return el ? el.value : ""; }
  function render() {
    var policies = {};
    document.querySelectorAll("select[data-crawler]").forEach(function (s) { policies[s.getAttribute("data-crawler")] = s.value; });
    var input = { policies: policies };
    ids.forEach(function (id) { input[id] = val(id); });
    var out = LlmsGen.generateAll(input);
    document.getElementById("out-llms").textContent = out.llms;
    document.getElementById("out-robots").textContent = out.robots;
    document.getElementById("out-jsonld").textContent = out.jsonld;
    var u = LlmsGen.normUrl(input.url);
    var ok = false; try { ok = !!new URL(u).hostname.includes("."); } catch (e) {}
    document.getElementById("status").textContent = ok ? "" : "Enter a valid site URL (e.g. https://example.com).";
  }
  ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener("input", render); });
  document.querySelectorAll("select[data-crawler]").forEach(function (s) { s.addEventListener("change", render); });
  render();
})();
