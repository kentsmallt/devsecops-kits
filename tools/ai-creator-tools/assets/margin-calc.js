/* Ecommerce unit economics + competitor price-drop simulator core (client + Node) */
(function (root) {
  "use strict";
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : (d || 0); }

  // Per-order economics at a given selling price.
  // inputs: price, cogs, feePct, feeFixed, shipping (merchant-paid), adMode 'cpa'|'roas', cpa, roas,
  //         refundRatePct, refundLossPct (share of a refunded order's cost that is unrecoverable, default 100 of COGS+shipping kept lost + fees)
  function unitEconomics(inp, priceOverride) {
    var price = priceOverride == null ? num(inp.price) : num(priceOverride);
    var cogs = num(inp.cogs), ship = num(inp.shipping);
    var feePct = num(inp.feePct) / 100, feeFixed = num(inp.feeFixed);
    var refund = Math.min(100, Math.max(0, num(inp.refundRatePct))) / 100;
    var fees = price * feePct + feeFixed;
    var ad;
    if (inp.adMode === "roas") { var roas = num(inp.roas); ad = roas > 0 ? price / roas : 0; }
    else ad = num(inp.cpa);
    // Expected refund cost: refunded orders return revenue, but payment fees, outbound shipping and
    // (optionally) COGS are lost. Model: expected loss = refundRate * (price + lostCosts).
    var refundKeepCost = inp.refundKeepsCogs === false ? 0 : cogs;
    var refundCost = refund * (price - 0 + 0) ; // revenue reversed
    var grossProfit = price - cogs - fees - ship;
    var contribution = grossProfit - ad;
    // net after refunds: (1-refund) of orders keep contribution; refunded orders lose fees + shipping + cogs (if not restockable) + ad
    var lostPerRefund = fees + ship + refundKeepCost + ad;
    var expectedProfit = (1 - refund) * contribution - refund * lostPerRefund;
    var netMargin = price > 0 ? expectedProfit / price : 0;
    var breakEvenRoas = grossProfit > 0 ? price / grossProfit : Infinity;
    var maxCpa = grossProfit;
    return {
      price: price, revenue: price, cogs: cogs, fees: fees, shipping: ship, adCost: ad,
      grossProfit: grossProfit, contribution: contribution, expectedProfit: expectedProfit,
      netMarginPct: netMargin * 100, refundRate: refund, breakEvenRoas: breakEvenRoas, maxCpa: maxCpa,
      markup: cogs > 0 ? price / cogs : Infinity
    };
  }

  // Competitor drop simulation.
  // Matching: price becomes price*(1-drop). Assume demand change via elasticity (optional) for monthly view.
  // Bundling: keep headline price but add a bundle item costing bundleCogs; give bundle discount bundleDiscountPct;
  //           assume bundling keeps conversion (units unchanged) — user-adjustable.
  function simulate(inp) {
    var base = unitEconomics(inp);
    var drop = Math.min(90, Math.max(0, num(inp.dropPct))) / 100;
    var matchedPrice = base.price * (1 - drop);
    var match = unitEconomics(inp, matchedPrice);
    var bCogs = num(inp.bundleCogs), bDisc = Math.min(90, Math.max(0, num(inp.bundleDiscountPct))) / 100;
    var bundlePrice = base.price * (1 - bDisc);
    var bundleInp = Object.assign({}, inp, { cogs: num(inp.cogs) + bCogs });
    var bundle = unitEconomics(bundleInp, bundlePrice);
    var units = Math.max(0, num(inp.monthlyUnits, 0));
    var elasticity = num(inp.elasticity, 0); // e.g. -2 means 10% price cut -> +20% units
    function unitsAfter(pctChange) { return units * Math.max(0, 1 + elasticity * pctChange); }
    var matchUnits = unitsAfter(-drop);
    var bundleUnits = unitsAfter(-bDisc);
    return {
      base: base, dropPct: drop * 100,
      match: match, matchUnits: matchUnits, matchMonthly: match.expectedProfit * matchUnits,
      bundle: bundle, bundlePrice: bundlePrice, bundleUnits: bundleUnits, bundleMonthly: bundle.expectedProfit * bundleUnits,
      baseMonthly: base.expectedProfit * units,
      matchDeltaPerOrder: match.expectedProfit - base.expectedProfit,
      bundleDeltaPerOrder: bundle.expectedProfit - base.expectedProfit,
      recommendation: bundle.expectedProfit >= match.expectedProfit ? "bundle" : "match"
    };
  }
  // Price needed to reach a target net margin (after ads & refunds), solved numerically (monotonic)
  function priceForMargin(inp, targetPct) {
    var lo = 0.01, hi = Math.max(1, num(inp.cogs) * 50 + 1000);
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (unitEconomics(inp, mid).netMarginPct < targetPct) lo = mid; else hi = mid;
    }
    return hi;
  }
  var api = { unitEconomics: unitEconomics, simulate: simulate, priceForMargin: priceForMargin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MarginCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
