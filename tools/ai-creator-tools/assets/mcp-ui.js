(function () {
  "use strict";
  var cfg = document.getElementById("cfg");
  var SAFE = JSON.stringify({ mcpServers: {
    filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2025.8.21", "/home/you/projects/my-app"] },
    memory: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@0.6.2"], env: { MEMORY_API_KEY: "${MEMORY_API_KEY}" } },
    remote: { url: "https://mcp.example.com/sse", headers: { Authorization: "Bearer ${REMOTE_MCP_TOKEN}" } }
  } }, null, 2);
  var ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
  function render() {
    var score = document.getElementById("score"), grade = document.getElementById("grade"), bar = document.getElementById("bar");
    var findingsEl = document.getElementById("findings"), diff = document.getElementById("out-diff"), hard = document.getElementById("out-hard");
    if (!cfg.value.trim()) { score.textContent = "–"; grade.textContent = "Paste a config or load the sample."; bar.style.width = "0"; findingsEl.innerHTML = ""; diff.textContent = ""; hard.textContent = ""; document.getElementById("count").textContent = ""; return; }
    var r = McpLint.lint(cfg.value);
    if (!r.ok) { score.textContent = "–"; grade.innerHTML = '<span class="bad">' + HubUI.esc(r.error) + "</span>"; bar.style.width = "0"; findingsEl.innerHTML = ""; diff.textContent = ""; hard.textContent = ""; return; }
    score.textContent = r.risk;
    grade.textContent = r.grade;
    var color = r.risk < 25 ? "var(--ok)" : r.risk < 50 ? "var(--warn)" : "var(--danger)";
    score.style.color = color; bar.style.background = color; bar.style.width = r.risk + "%";
    document.getElementById("count").textContent = r.servers + " server(s), " + r.findings.length + " finding(s)";
    var fs = r.findings.slice().sort(function (a, b) { return ORDER[a.severity] - ORDER[b.severity]; });
    findingsEl.innerHTML = fs.length ? "<table><thead><tr><th>Severity</th><th>Server</th><th>Finding</th></tr></thead><tbody>" + fs.map(function (f) {
      return "<tr><td><span class=\"badge sev-" + f.severity + "\">" + f.severity + "</span></td><td>" + HubUI.esc(f.server) + "</td><td>" + HubUI.esc(f.message) + (f.fix ? '<br><span class="small">Fix: ' + HubUI.esc(f.fix) + "</span>" : "") + "</td></tr>";
    }).join("") + "</tbody></table>" : '<p class="ok">No risky patterns found. ✓</p>';
    var changed = r.diff.split("\n").some(function (l) { return /^[-+]/.test(l); });
    diff.innerHTML = changed ? r.diff.split("\n").map(function (l) {
      var c = l.charAt(0) === "+" ? "ok" : l.charAt(0) === "-" ? "bad" : "";
      return '<span class="' + c + '">' + HubUI.esc(l) + "</span>";
    }).join("\n") : HubUI.esc("No automatic changes needed." + (r.findings.length ? " Review the findings above." : ""));
    hard.textContent = r.hardened;
  }
  cfg.addEventListener("input", render);
  document.getElementById("sample").addEventListener("click", function () { cfg.value = McpLint.SAMPLE; render(); });
  document.getElementById("safe").addEventListener("click", function () { cfg.value = SAFE; render(); });
  document.getElementById("clear").addEventListener("click", function () { cfg.value = ""; render(); });
  cfg.value = McpLint.SAMPLE; render();
})();
