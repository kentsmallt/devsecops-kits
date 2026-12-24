(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function v(id) { return parseFloat($(id).value) || 0; }
  function money(n) { return (n < 0 ? "-" : "") + "$" + Math.abs(n).toFixed(2); }
  function pct(n) { return isFinite(n) ? n.toFixed(1) + "%" : "–"; }
  function inputs() {
    return { price: v("price"), cogs: v("cogs"), feePct: v("feePct"), feeFixed: v("feeFixed"), shipping: v("shipping"),
      adMode: $("adMode").value, cpa: v("cpa"), roas: v("roas"), refundRatePct: v("refund"), refundKeepsCogs: $("keepcogs").checked,
      dropPct: v("drop"), bundleCogs: v("bundleCogs"), bundleDiscountPct: v("bundleDisc"), monthlyUnits: v("units"), elasticity: v("elasticity") };
  }
  function render() {
    var inp = inputs(), s = MarginCalc.simulate(inp), b = s.base;
    $("profit").textContent = money(b.expectedProfit);
    $("profit").style.color = b.expectedProfit >= 0 ? "var(--ok)" : "var(--danger)";
    $("margin").textContent = pct(b.netMarginPct);
    $("margin").style.color = b.netMarginPct >= 0 ? "var(--ok)" : "var(--danger)";
    var rows = [["Selling price", money(b.price)], ["COGS", "−" + money(b.cogs)], ["Payment fees", "−" + money(b.fees)], ["Shipping", "−" + money(b.shipping)],
      ["Gross profit (before ads)", money(b.grossProfit)], ["Ad cost (" + (inp.adMode === "roas" ? "ROAS " + inp.roas : "CPA") + ")", "−" + money(b.adCost)],
      ["Contribution after ads", money(b.contribution)], ["Expected profit after " + pct(inp.refundRatePct) + " refunds", money(b.expectedProfit)],
      ["Break-even ROAS", isFinite(b.breakEvenRoas) ? b.breakEvenRoas.toFixed(2) : "n/a"], ["Max affordable CPA (before refunds)", money(b.maxCpa)],
      ["Price for 20% net margin", money(MarginCalc.priceForMargin(inp, 20))], ["Monthly expected profit (" + inp.monthlyUnits + " orders)", money(s.baseMonthly)]];
    $("breakdown").innerHTML = rows.map(function (r) { return "<tr><td>" + r[0] + "</td><td>" + r[1] + "</td></tr>"; }).join("");
    var bundleLabel = "Bundle" + (inp.bundleDiscountPct ? " (−" + inp.bundleDiscountPct + "%)" : " (same price)");
    var head = "<thead><tr><th></th><th>Current</th><th>Match −" + s.dropPct + "%</th><th>" + bundleLabel + "</th></tr></thead>";
    var body = [["Price", b.price, s.match.price, s.bundle.price, money], ["Profit per order", b.expectedProfit, s.match.expectedProfit, s.bundle.expectedProfit, money],
      ["Net margin", b.netMarginPct, s.match.netMarginPct, s.bundle.netMarginPct, pct], ["Change per order", 0, s.matchDeltaPerOrder, s.bundleDeltaPerOrder, money],
      ["Est. monthly orders", inp.monthlyUnits, s.matchUnits, s.bundleUnits, function (n) { return n.toFixed(0); }],
      ["Monthly profit", s.baseMonthly, s.matchMonthly, s.bundleMonthly, money]];
    $("scenario").innerHTML = head + "<tbody>" + body.map(function (r) { return "<tr><td>" + r[0] + "</td><td>" + r[4](r[1]) + "</td><td>" + r[4](r[2]) + "</td><td>" + r[4](r[3]) + "</td></tr>"; }).join("") + "</tbody>";
    var best = s.bundleMonthly >= s.matchMonthly ? "bundle" : "match";
    var diff = Math.abs(s.bundleMonthly - s.matchMonthly);
    var msg = s.dropPct === 0 ? "Set a competitor price drop to compare responses." :
      (best === "bundle" ? "Bundling keeps about <strong>" + money(diff) + "/month</strong> more profit than matching the " + s.dropPct + "% drop." : "Matching the drop comes out about <strong>" + money(diff) + "/month</strong> ahead of this bundle.") +
      (Math.min(s.match.expectedProfit, s.bundle.expectedProfit) < 0 ? ' <span class="bad">Warning: at least one option loses money per order.</span>' : "");
    $("reco").innerHTML = msg;
    $("dropv").textContent = s.dropPct;
    $("cpa").disabled = inp.adMode === "roas"; $("roas").disabled = inp.adMode !== "roas";
  }
  $("gateway").addEventListener("change", function () {
    var g = this.value; if (g === "custom") return;
    var p = g.split("|"); $("feePct").value = p[0]; $("feeFixed").value = p[1]; render();
  });
  ["feePct", "feeFixed"].forEach(function (id) { $(id).addEventListener("input", function () { $("gateway").value = "custom"; }); });
  document.querySelectorAll("main input, main select").forEach(function (el) { el.addEventListener("input", render); el.addEventListener("change", render); });
  render();
})();
