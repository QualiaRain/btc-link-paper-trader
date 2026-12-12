// Fixed-trade-set repricer for post-run diagnostics (research/diagnostics/run.mjs). Simulated cash only.
//
// A run of research/diagnostics/variant-sim.mjs with a `trades` array logs every fill. For a setting without
// hold-through and without a stop loss, which trades happen is decided by the buy tests alone, so the same trade
// set can be priced again at other costs or other prices without asking the rule again. reprice() replays the
// logged fills in the engine's order (at each decision: sell everything held, size the budget once from the cash,
// then BTC and LINK; at the completion frame: sell everything) with the arithmetic of research/fastsim.mjs, so at
// the logged costs and prices it returns the run's own final value exactly
// (research/diagnostics/variant-sim.test.mjs checks this).
//
// Nothing here reads market data or trades.

// The fills of one run grouped into the steps that move cash: one group per decision that traded (its sells, then
// its buys) and one for the completion close-out. `trades` is the array variant-sim.mjs filled; `lastFrame` is the
// window's last frame (prepared.shared - 1). Returns [{frame, closeOut, sells: [a], buys: [a]}] in fill order.
export function tradeGroups(trades, lastFrame) {
  const groups = [];
  for (const t of trades) {
    const closeOut = t.decision === lastFrame;
    let group = groups.at(-1);
    if (!group || group.decision !== t.decision || group.frame !== t.i) {
      group = {decision: t.decision, frame: t.i, closeOut, sells: [], buys: []};
      groups.push(group);
    }
    if (t.side === 'sell') {
      if (group.buys.length) throw new Error('A sell after a buy in one decision: not a run without hold-through');
      group.sells.push(t.a);
    } else {
      if (closeOut) throw new Error('A buy at the completion frame');
      group.buys.push(t.a);
    }
  }
  return groups.map(({frame, closeOut, sells, buys}) => ({frame, closeOut, sells, buys}));
}

// Replay `groups` (tradeGroups) at other costs or prices.
//   priceAt(a, frame)  the price the fill starts from (the close, in the run), a = 0 BTC, 1 LINK.
//   costs              {feeBps, slippageBps, halfSpreadBps}, applied at every fill as research/fastsim.mjs does.
//   options            {allocationFraction = 0.5, initialCash = 1000, halfAt = null}; halfAt(a, frame), when
//                      given, is the half-spread of that fill (a fraction, not bps) in place of halfSpreadBps.
// Returns {finalValue, returnPct, fills, roundTrips: [{a, entry, exit, spent, proceeds}]} with entry and exit the
// fill frames; proceeds is after the exit fee, spent includes the entry fee.
export function reprice(groups, priceAt, costs, {allocationFraction = 0.5, initialCash = 1000, halfAt = null} = {}) {
  for (const key of ['feeBps', 'slippageBps', 'halfSpreadBps'])
    if (!Number.isFinite(costs?.[key]) || costs[key] < 0 || costs[key] > 1000) throw new Error(`Invalid ${key}`);
  const fee = costs.feeBps / 10000, slip = costs.slippageBps / 10000, half = costs.halfSpreadBps / 10000;
  const feeDown = 1 - fee, feeUp = 1 + fee, sellSlip = 1 - slip, buySlip = 1 + slip;
  const sellFactor = 1 - half, buyFactor = 1 + half;
  let cash = initialCash, fills = 0;
  const qty = [0, 0], open = [null, null], roundTrips = [];
  for (const {frame, closeOut, sells, buys} of groups) {
    for (const a of sells) {
      if (!(qty[a] > 1e-14)) throw new Error(`A logged sell of asset ${a} at frame ${frame} with nothing held`);
      const exit = halfAt ? priceAt(a, frame) * (1 - halfAt(a, frame)) * sellSlip : priceAt(a, frame) * sellFactor * sellSlip;
      const notional = qty[a] * exit, cost = notional * fee;
      cash = Math.max(0, cash + (notional - cost));
      roundTrips.push({...open[a], exit: frame, proceeds: notional - cost});
      qty[a] = 0; open[a] = null; fills++;
    }
    if (closeOut) continue;
    const budget = cash * allocationFraction;
    for (const a of buys) {
      const total = Math.min(budget, cash);
      if (!(total > 1e-10)) throw new Error(`A logged buy of asset ${a} at frame ${frame} without cash`);
      const notional = total / feeUp;
      cash = Math.max(0, cash - total);
      const unit = halfAt ? priceAt(a, frame) * (1 + halfAt(a, frame)) * buySlip : priceAt(a, frame) * buyFactor * buySlip;
      qty[a] += notional / unit;
      open[a] = {a, entry: frame, spent: total};
      fills++;
    }
  }
  if (qty[0] > 0 || qty[1] > 0) throw new Error('The logged trades leave a position open');
  // research/fastsim.mjs: finalValue = cash + the value of what is held, which is nothing after the close-out.
  const finalValue = cash + (qty[0] * 0 * feeDown + qty[1] * 0 * feeDown);
  return {finalValue, returnPct: 100 * (finalValue / initialCash - 1), fills, roundTrips};
}

// The value x in [lo, hi] at which f(x) crosses 0, by bisection: f(lo) > 0 >= f(hi) is required. Returns
// {value, lo, hi, iterations} with value the midpoint of the last bracket.
export function breakEven(f, lo, hi, iterations = 50) {
  if (!(f(lo) > 0) || f(hi) > 0) throw new Error(`No sign change on [${lo}, ${hi}]`);
  for (let k = 0; k < iterations; k++) {
    const middle = (lo + hi) / 2;
    if (f(middle) > 0) lo = middle; else hi = middle;
  }
  return {value: (lo + hi) / 2, lo, hi, iterations};
}
