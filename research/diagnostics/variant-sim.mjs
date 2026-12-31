// VARIANT of research/fastsim.mjs for post-run diagnostics (research/diagnostics/run.mjs). Simulated cash only.
// It is a copy of research/fastsim.mjs as it was before that file's `delayed` option was added (PR #19), with a few
// additions, each marked "VARIANT". With every variant option off it gives exactly what research/fastsim.mjs gives
// (research/diagnostics/variant-sim.test.mjs checks this on synthetic markets). The variants are NOT engine rules
// and no engine checks them; their answer sheet is the hand-computed cases in
// research/diagnostics/variant-sim.test.mjs. For a one-frame delay that file also compares the result with
// research/fastsim.mjs's `delayed` option. Nothing the study or the held-out code runs imports this file. The
// variant options (see simulate() at the end):
//   delayFrames         a decision's trades are made k shared frames later (the one-minute delay of the superseded
//                       research/HELDOUT_CONTRACT.md, robustness check 2, generalised to k frames).
//   fillPrice           'close' (default) or 'open': with a delay, decision fills use the fill frame's open.
//   extraHalfSpreadBps  added to the half-spread at every fill; the buy test still sees the costs object only, so
//                       the trade set is the one the costs object gives.
//   rangeHalfSpread     {minBps}: the half-spread at a fill is max(minBps, (high - low) / (2 close)) of that
//                       asset's candle at the fill frame; the buy test is unchanged.
//                       With either half-spread variant and detail, an open position is marked at the frame's
//                       close less the variant's half-spread there, as a sale at that close would be filled.
//   phaseMinutes        the window is replayed from m minutes after its nominal start, which moves the decision
//                       grid (a replay's grid starts at its first frame).
//   candles             {BTC, LINK: {open, high, low}} aligned to the market's rows; needed for 'open' and range.
//   trades              an array; every fill of the paper account is pushed to it.
//
// What follows is research/fastsim.mjs's own header.
//
// Fast simulator for the settings search (research/PROTOCOL.md, "Simulation"). Simulated cash only.
//
// It reproduces a date-range replay of the unmodified engine (engine.js ingest; frames as replay.js builds them)
// for one window, and the protocol's four hypothetical rule changes. The answer sheet is the engine itself:
// research/fastsim.test.mjs. Arithmetic is written in the engine's operation order so the comparisons that decide
// trades (buy test, stop loss, fill thresholds) see the same doubles.
//
// What makes it fast: every frame of a replay is a valid frame, forecasts never affect the ledger, and the
// decision cadence depends only on frame times and the horizon. So per (window, horizon, forecast rule, costs)
// the decision schedule, each decision's expectedNetRatio and each forecast's outcome are computed once (`plan`),
// and each setting then walks decisions only, visiting other frames just while a stop loss could fire.
//
// Where PROTOCOL.md could be read two ways, its "Readings" decide. Readings 1 to 5 are cited below at the line that
// implements each; Reading 7 (low-coverage windows) is the caller's, see refusal().
import {MINUTE, DAY, lowerBound, prepareWindow} from '../windows.mjs';   // VARIANT: path, prepareWindow

const MAX_OUTCOME_LATENESS_MS = 30000;     // engine default, fixed by the protocol
const SPAN_TOLERANCE_MS = 60 * MINUTE;       // long lookback: the past observation may be this much older
const FIXED = ['maxQuoteAgeMs', 'maxOutcomeLatenessMs', 'maxDrawdownBps', 'dailyLossBps', 'cashYieldBps'];
// Outcome of the forecast a scheduled decision issues for one asset. NONE: the engine skips that decision
// (insufficient history or horizon past the session end), so there is no forecast and nothing to buy.
const NONE = 0, EXPIRED = 1, HIT = 2, MISS = 3, FLAT = 4;

const finite = x => typeof x === 'number' && Number.isFinite(x);
const fail = message => { throw new Error(message); };

// Same ranges as engine.js createAccount, so nothing is simulated that the engine would refuse to configure.
function readSetting(setting) {
  if (!setting || typeof setting !== 'object') fail('Invalid setting');
  for (const key of FIXED) if (setting[key] !== undefined) fail(`${key} is fixed by the protocol and cannot be set`);
  const {horizonMs, bufferBps, stopLossBps, holdThrough = false, reversal = false, btcLed = false,
    allocationFraction = 0.5, initialCash = 1000} = setting;
  const lookback = setting.lookback ?? undefined, spanMs = setting.spanMs ?? undefined;   // null means not given
  if (!finite(horizonMs) || horizonMs <= 0 || horizonMs > 31 * DAY) fail('Invalid horizonMs');
  if ((lookback === undefined) === (spanMs === undefined)) fail('Give exactly one of lookback or spanMs');
  if (spanMs === undefined && (!Number.isInteger(lookback) || lookback < 1 || lookback > 240))
    fail('lookback must be an integer from 1 to 240');
  if (spanMs !== undefined && (!Number.isSafeInteger(spanMs) || spanMs <= 0)) fail('spanMs must be a positive integer');
  if (!finite(bufferBps) || bufferBps < 0 || bufferBps > 1000) fail('Invalid bufferBps');
  if (!finite(stopLossBps) || stopLossBps < 0 || stopLossBps > 9999) fail('stopLossBps must be between 0 and 9999');
  if (!finite(allocationFraction) || allocationFraction < 0 || allocationFraction > 0.5)
    fail('allocationFraction must be between 0 and 0.5');
  if (!finite(initialCash) || initialCash <= 0 || initialCash > 1e9) fail('Invalid initialCash');
  if (typeof holdThrough !== 'boolean' || typeof reversal !== 'boolean' || typeof btcLed !== 'boolean')
    fail('holdThrough, reversal and btcLed must be booleans');
  return {horizonMs, lookback, spanMs, bufferBps, stopLossBps, holdThrough, reversal, btcLed, allocationFraction,
    initialCash};
}

function readCosts(costs) {
  if (!costs || typeof costs !== 'object') fail('Invalid costs');
  for (const key of FIXED) if (costs[key] !== undefined) fail(`${key} is fixed by the protocol and cannot be set`);
  for (const key of ['feeBps', 'slippageBps', 'halfSpreadBps'])
    if (!finite(costs[key]) || costs[key] < 0 || costs[key] > 1000) fail(`Invalid ${key}`);
  // engine prices(): s = slippageBps/10000, f = feeBps/10000; replay.js: half = halfSpreadBps/10000.
  return {fee: costs.feeBps / 10000, slip: costs.slippageBps / 10000, half: costs.halfSpreadBps / 10000,
    halfBps: costs.halfSpreadBps};   // VARIANT: halfBps, for extraHalfSpreadBps
}

// VARIANT: the variant options, checked. OFF is every option off: run() is then research/fastsim.mjs's run().
const OFF = Object.freeze({on: false, delayFrames: 0, fillPrice: 'close', extraHalfSpreadBps: 0, rangeHalfSpread: null,
  phaseMinutes: 0, candles: null, trades: null});
const VARIANT_KEYS = ['detail', 'delayFrames', 'fillPrice', 'extraHalfSpreadBps', 'rangeHalfSpread', 'phaseMinutes',
  'candles', 'trades'];
function readVariant(options, s) {
  const o = options ?? {};
  for (const key of Object.keys(o)) if (!VARIANT_KEYS.includes(key)) fail(`Unknown option: ${key}`);
  const {delayFrames = 0, fillPrice = 'close', extraHalfSpreadBps = 0, rangeHalfSpread = null, phaseMinutes = 0,
    candles = null, trades = null} = o;
  if (!Number.isInteger(delayFrames) || delayFrames < 0 || delayFrames > 60) fail('delayFrames must be an integer from 0 to 60');
  if (fillPrice !== 'close' && fillPrice !== 'open') fail("fillPrice must be 'close' or 'open'");
  if (fillPrice === 'open' && delayFrames < 1) fail("fillPrice 'open' needs a delay: a frame's open is before its close, when the decision is made");
  if (!finite(extraHalfSpreadBps) || extraHalfSpreadBps < 0 || extraHalfSpreadBps > 1000) fail('Invalid extraHalfSpreadBps');
  if (rangeHalfSpread !== null && !(finite(rangeHalfSpread?.minBps) && rangeHalfSpread.minBps >= 0 && rangeHalfSpread.minBps <= 1000))
    fail('rangeHalfSpread must be null or {minBps}');
  if (rangeHalfSpread !== null && extraHalfSpreadBps) fail('Give extraHalfSpreadBps or rangeHalfSpread, not both');
  if (!Number.isInteger(phaseMinutes) || phaseMinutes < 0 || phaseMinutes > 1440) fail('phaseMinutes must be an integer from 0 to 1440');
  if ((fillPrice === 'open' || rangeHalfSpread !== null) && !candles) fail('fillPrice open and rangeHalfSpread need candles');
  if (trades !== null && !Array.isArray(trades)) fail('trades must be an array');
  const on = delayFrames > 0 || fillPrice !== 'close' || extraHalfSpreadBps > 0 || rangeHalfSpread !== null ||
    phaseMinutes > 0 || trades !== null;
  if (on && (s.holdThrough || s.stopLossBps !== 0)) fail('The variants are defined only without hold-through and without a stop loss');
  return {on, delayFrames, fillPrice, extraHalfSpreadBps, rangeHalfSpread, phaseMinutes, candles, trades};
}

// VARIANT: one candle field per scored frame of a prepared window, from rows aligned to the market's series.
function frameValues(prepared, candles, asset, field) {
  const source = candles?.[asset]?.[field], rows = prepared.index[asset];
  if (!(source instanceof Float64Array)) fail(`candles.${asset}.${field} is missing`);
  return Float64Array.from(rows, row => source[row]);
}
// VARIANT: max(minBps, (high - low) / (2 close)) per scored frame, close being the frame's quote mid.
function rangeHalves(prepared, candles, asset, minBps) {
  const high = frameValues(prepared, candles, asset, 'high'), low = frameValues(prepared, candles, asset, 'low');
  const close = prepared.close[asset], floor = minBps / 10000;
  return Float64Array.from(close, (mid, i) => Math.max(floor, (high[i] - low[i]) / (2 * mid)));
}

// Why a run does not exist for this setting, or null. The protocol's 90% coverage floor is NOT applied here: it
// makes a window invalid for every setting (prepared.valid). Reading 7 has the caller drop such a window for every
// setting before any statistic is computed; this file computes none and runs any window with two frames.
function refusal(market, prepared, s) {
  if (prepared.shared < 2) return 'fewer than 2 shared minutes';   // no scored span: the engine needs durationMs > 0
  if (prepared.scoreEnd - prepared.scoreStart > 366 * DAY) fail('durationMs exceeds supported maximum');
  if (s.spanMs !== undefined) return null;   // Reading 1: "Family L has no such refusal"
  // Reading 1: "A window is run as if the app replayed [first shared minute, last shared minute]: each asset keeps
  // rows from max(60, 2 x lookback + 10) minutes before the first shared minute, and the run is refused unless each
  // asset has lookback + 1 rows at or before it" (app.js start() and replay.js; the first shared minute is itself
  // one of the rows). Reading 4: under BTC-led the refusal "still applies to each asset's own series".
  // The app's two other range refusals cannot bind on a window that passes the coverage floor: a scored span
  // shorter than one horizon (90% of 28 days is 36,288 shared minutes; the longest horizon is 1,440) and a range
  // over 31 days (a window is 28).
  const first = prepared.scoreStart - Math.max(60, 2 * s.lookback + 10) * MINUTE;
  for (const asset of ['BTC', 'LINK'])
    if (prepared.index[asset][0] - lowerBound(market[asset].time, first) + 1 < s.lookback + 1) return 'insufficient warmup';
  return null;
}

// Scratch reused across calls (everything here is synchronous): the decision schedule and, per asset and
// decision, the engine's expectedNetRatio and the outcome class of the forecast that decision issues.
let capacity = 0, schedule = null, decisions = 0;
const ratio = [null, null], outcome = [null, null];
const issued = new Int32Array(10);   // forecasts per asset and outcome class if no decision were lost to a stop
const lost = new Int32Array(10);     // forecasts never issued because the asset was stopped on the decision frame
const qty = new Float64Array(2), basis = new Float64Array(2), buys = new Int32Array(2), stopped = new Uint8Array(2);

function plan(market, prepared, s, c) {
  const n = prepared.shared, times = prepared.times, horizon = s.horizonMs;
  if (n > capacity) {
    capacity = n; schedule = new Int32Array(n);
    for (let a = 0; a < 2; a++) { ratio[a] = new Float64Array(n); outcome[a] = new Uint8Array(n); }
  }
  // Decision cadence (engine ingest): the first frame, then the first frame at least horizonMs after the last
  // decision. endsAt is the last frame's time, so the last frame completes the run and never decides (Reading 2:
  // "The session ends at the window's last shared minute").
  let count = 0, lastDecisionAt = 0;
  for (let i = 0; i < n - 1; i++)
    if (count === 0 || times[i] - lastDecisionAt >= horizon) { schedule[count++] = i; lastDecisionAt = times[i]; }
  decisions = count;
  planAsset(market, prepared, s, c, 0, 'BTC');
  planAsset(market, prepared, s, c, 1, 'LINK');
}

function planAsset(market, prepared, s, c, a, asset) {
  const n = prepared.shared, times = prepared.times, endsAt = times[n - 1], horizon = s.horizonMs;
  const mid = prepared.close[asset], ratios = ratio[a], outcomes = outcome[a];
  // BTC-led: LINK's drift is BTC's drift at the same frame, from BTC's own history. Anchor and quotes stay LINK's.
  // Reading 4: "BTC's forecast is unavailable" means BTC's drift cannot be computed from BTC's history, which is
  // `usable` below read on BTC's rows; then LINK's decision is skipped.
  const source = s.btcLed ? 'BTC' : asset;
  const clock = market[source].time, price = market[source].close, row = prepared.index[source];
  const long = s.spanMs !== undefined;
  // replay.js: history is the last lookback+1 rows of the series kept from scoreStart - warmupMinutes (Reading 1).
  const oldest = long ? 0 : lowerBound(clock, prepared.scoreStart - Math.max(60, 2 * s.lookback + 10) * MINUTE);
  const sellFactor = (1 - c.half), sellSlip = (1 - c.slip), buyFactor = (1 + c.half), buySlip = (1 + c.slip);
  const feeDown = 1 - c.fee, feeUp = 1 + c.fee;
  issued.fill(0, a * 5, a * 5 + 5);
  let past = -1;
  for (let k = 0; k < decisions; k++) {
    const i = schedule[k], time = times[i], last = row[i], targetAt = time + horizon;
    let usable;
    if (long) {
      // Long lookback: the latest observation at or before time - span, if at most 60 minutes older than that
      // (Reading 5: exactly 60 minutes is included). Without one the decision is skipped (Reading 1).
      const wanted = time - s.spanMs;
      if (k === 0) past = lowerBound(clock, wanted + 1) - 1;
      else while (past + 1 < clock.length && clock[past + 1] <= wanted) past++;
      usable = past >= 0 && wanted - clock[past] <= SPAN_TOLERANCE_MS;
    } else {
      past = last - s.lookback;
      usable = past >= oldest;
    }
    // engine: no prediction -> 'Insufficient ... history'; targetAt > endsAt -> 'Horizon extends past session end'.
    // Reading 2: when the window's nominal last minute is missing for an asset the end is earlier, and "decisions
    // whose horizon would pass it are skipped as the engine skips them". Only the end's time is read, no price.
    if (!usable || targetAt > endsAt) { ratios[k] = NaN; outcomes[k] = NONE; continue; }
    // engine prediction(): drift over the real elapsed time, clipped to +-3% per horizon.
    const elapsed = clock[last] - clock[past];
    let drift = Math.max(-.03, Math.min(.03, Math.log(price[last] / price[past]) * horizon / elapsed));
    if (s.reversal) drift = -drift;   // Reversal: prediction = anchor * exp(-drift)
    const anchor = mid[i], prediction = anchor * Math.exp(drift);
    // engine ingest: expectedNetRatio=(prediction/anchor)*(p.sell/p.buy)*(1-p.fee)/(1+p.fee), with
    // p.sell = bid*(1-s), p.buy = ask*(1+s), bid = mid*(1-half), ask = mid*(1+half).
    ratios[k] = (prediction / anchor) * ((anchor * sellFactor * sellSlip) / (anchor * buyFactor * buySlip)) * feeDown / feeUp;
    // engine settle(): resolved by the first frame at or after the target, which is the next decision frame or
    // the completion frame; more than maxOutcomeLatenessMs late means expired. Direction as in forecastCounts.
    const j = k + 1 < decisions ? schedule[k + 1] : n - 1;
    let result = EXPIRED;
    if (times[j] - targetAt <= MAX_OUTCOME_LATENESS_MS) {
      const eps = 1e-12 * Math.max(1, anchor), predicted = prediction - anchor, observed = mid[j] - anchor;
      result = Math.abs(predicted) <= eps || Math.abs(observed) <= eps ? FLAT
        : Math.sign(predicted) === Math.sign(observed) ? HIT : MISS;
    }
    outcomes[k] = result; issued[a * 5 + result]++;
  }
}

function run(prepared, s, c, detail, v = OFF) {   // VARIANT: v
  const n = prepared.shared, mids = [prepared.close.BTC, prepared.close.LINK];
  // VARIANT: the fill price and half-spread of a fill of asset a at frame i. With v off they are the close and
  // c.half, the same doubles as below. The close-out at the completion frame is at the close (the engine closes at
  // the session's last quote); the half-spread variants apply to every fill, the close-out included.
  const fillMid = v.fillPrice === 'open' ? [frameValues(prepared, v.candles, 'BTC', 'open'), frameValues(prepared, v.candles, 'LINK', 'open')] : mids;
  const range = v.rangeHalfSpread ? [rangeHalves(prepared, v.candles, 'BTC', v.rangeHalfSpread.minBps),
    rangeHalves(prepared, v.candles, 'LINK', v.rangeHalfSpread.minBps)] : null;
  const fixedHalf = v.extraHalfSpreadBps ? (c.halfBps + v.extraHalfSpreadBps) / 10000 : c.half;
  const halfAt = range ? (a, i) => range[a][i] : () => fixedHalf;
  const priceAt = (a, i) => (i === n - 1 ? mids[a][i] : fillMid[a][i]);
  let skippedTrades = 0;
  const fee = c.fee, feeDown = 1 - fee, feeUp = 1 + fee;
  const sellFactor = 1 - c.half, sellSlip = 1 - c.slip, buyFactor = 1 + c.half, buySlip = 1 + c.slip;
  const required = 1 + s.bufferBps / 10000;                      // engine: buy iff expectedNetRatio > this
  const stopOn = s.stopLossBps !== 0, stopLine = 1 - s.stopLossBps / 10000;
  const allocation = s.allocationFraction, initial = s.initialCash;
  let cash = initial, fills = 0, fees = 0, stops = 0, peak = initial, maxDrawdown = 0, heldBTC = 0, heldLINK = 0;
  qty.fill(0); basis.fill(0); buys.fill(0); lost.fill(0); stopped.fill(0);

  // engine prices().sell and liquidation(): what a position is worth after slippage and the exit fee.
  const exitPrice = (a, i) => mids[a][i] * sellFactor * sellSlip;
  const fillExit = (a, i) => (v.on ? priceAt(a, i) * (1 - halfAt(a, i)) * sellSlip : exitPrice(a, i));   // VARIANT
  const netValue = i => cash + (qty[0] * exitPrice(0, i) * feeDown + qty[1] * exitPrice(1, i) * feeDown);
  // VARIANT: the value an equity point marks. With a half-spread variant a sale at frame i is filled at that
  // variant's half-spread (fillExit), so an open position is marked at the frame's close less that half-spread.
  // Without one it is netValue, as in research/fastsim.mjs. Only mark() reads it: no trade and no final value does.
  const markExit = (a, i) => mids[a][i] * (1 - halfAt(a, i)) * sellSlip;
  const markValue = v.extraHalfSpreadBps || range
    ? i => cash + (qty[0] * markExit(0, i) * feeDown + qty[1] * markExit(1, i) * feeDown) : netValue;
  // engine fill(..., 'sell', Number.MAX_VALUE, ...): the whole position; positions of 1e-14 or less do not trade.
  const sell = (a, i) => {
    if (!(qty[a] > 1e-14)) return;
    const notional = qty[a] * fillExit(a, i), cost = notional * fee;   // VARIANT: fillExit
    cash = Math.max(0, cash + (notional - cost));
    v.trades?.push({side: 'sell', a, i, decision: decisionFrame, qty: qty[a], price: notional / qty[a], proceeds: notional - cost, fee: cost});   // VARIANT
    qty[a] = 0; basis[a] = 0; fills++; fees += cost;
  };
  // engine fill(..., 'buy', dollars, ...): spend is fee-inclusive, capped by cash; dust orders do not trade.
  const buy = (a, i, dollars) => {
    const total = Math.min(dollars, cash);
    if (!(total > 1e-10)) return;
    const notional = total / feeUp;
    cash = Math.max(0, cash - total);
    // VARIANT: the fill price and half-spread; with v off, mids[a][i] * buyFactor * buySlip as in research/fastsim.mjs.
    const unit = v.on ? priceAt(a, i) * (1 + halfAt(a, i)) * buySlip : mids[a][i] * buyFactor * buySlip;
    qty[a] += notional / unit; basis[a] += total;
    v.trades?.push({side: 'buy', a, i, decision: decisionFrame, qty: notional / unit, price: unit, total, fee: total - notional});   // VARIANT
    if (qty[a] < 1e-14) { qty[a] = 0; basis[a] = 0; }
    fills++; fees += total - notional; buys[a]++;
  };
  // engine stopPositions(): exit value at or below the fee-inclusive cost basis less the stop, on any frame.
  const stopOut = (a, i) => {
    if (!(qty[a] > 0 && basis[a] > 0 && qty[a] * exitPrice(a, i) * feeDown <= basis[a] * stopLine)) return 0;
    stops++; sell(a, i);
    return 1;
  };
  // engine mark() and getSummary(): one equity point per frame, drawdown from a peak that starts at initialCash.
  const mark = i => {
    const value = markValue(i);   // VARIANT: markValue
    peak = Math.max(peak, value); maxDrawdown = Math.max(maxDrawdown, 100 * (peak - value) / peak);
    if (qty[0] > 0) heldBTC++;
    if (qty[1] > 0) heldLINK++;
  };
  // The engine's buy test for one asset at decision k. A stopped asset is skipped before any forecast is made
  // ('Stop loss: no same-frame reentry'), so the forecast planned for it is never issued. Only the asset's own
  // stop counts (Reading 4: "A BTC stop-out on that frame does not skip LINK").
  const wantsBuy = (a, k) => {
    const planned = outcome[a][k];
    if (stopped[a]) { if (planned) lost[a * 5 + planned]++; return false; }
    return planned !== NONE && ratio[a][k] > required;
  };

  const ratioBTC = ratio[0], ratioLINK = ratio[1];
  let decisionFrame = -1;   // VARIANT: the decision frame of the trades being made, for the trade log
  for (let k = 0; k < decisions; k++) {
    // Most decisions at short horizons change nothing: no position, no stop on this frame, and neither buy test
    // passes (a skipped decision has ratio NaN). Only the detail marks would need this frame.
    const active = qty[0] > 0 || qty[1] > 0 || stopped[0] || stopped[1] || ratioBTC[k] > required || ratioLINK[k] > required;
    if (!detail && !active) continue;
    const i = schedule[k];
    decisionFrame = i;   // VARIANT
    let scanFrom = i + 1;   // VARIANT: the first frame the scan below marks
    if (v.delayFrames > 0) {
      // VARIANT: a delay of k frames (the one-minute delay of the superseded research/HELDOUT_CONTRACT.md,
      // robustness check 2, generalised to k frames). The buy tests are this decision's, unchanged; its trades are
      // made at the fill frame f = i + k, the k-th next shared frame whatever the gaps, in the engine's order there
      // (sell everything, size the budget from the cash after those sells, then BTC and LINK at f's prices). When f
      // is the window's last frame, or at or after the next decision frame, the trades are not made: positions stay
      // until that decision's own trades or the close-out. Frames i to f - 1 are marked with the positions before
      // the delayed trades; the scan below marks f on, after them.
      // skippedTrades counts only decisions that had something to trade (a held position or a passing buy test),
      // so it is the same with detail on or off (stops are refused with any variant, so stopped is always 0 here).
      const f = i + v.delayFrames, next = k + 1 < decisions ? schedule[k + 1] : n - 1;
      if (f < n - 1 && f < next) {
        if (detail) { for (let j = i; j < f; j++) mark(j); scanFrom = f; }
        sell(0, f); sell(1, f);
        const budget = cash * allocation;
        if (wantsBuy(0, k)) buy(0, f, budget);
        if (wantsBuy(1, k)) buy(1, f, budget);
      } else {
        if (detail) mark(i);
        if (active) skippedTrades++;
      }
    } else if (!s.holdThrough) {
      // engine ingest: close everything, size the budget once from cash, then BTC and LINK in order.
      sell(0, i); sell(1, i);
      const budget = cash * allocation;
      if (wantsBuy(0, k)) buy(0, i, budget);
      if (wantsBuy(1, k)) buy(1, i, budget);
    } else {
      // Hold-through (PROTOCOL.md): E is net liquidation value before any decision trade; sell held assets whose
      // test says cash (a skipped decision counts as cash); keep held assets whose test says buy; buy unheld
      // ones with min(allocationFraction x E, available cash), which is what the engine's buy fill does.
      // Reading 3: E is read here, after this frame's stop-loss sales (made when the scan below reached this
      // frame) and before the decision's own sells. "Held" is quantity above zero; an asset whose test says buy
      // is not touched by the sells, so its quantity at its buy line is its quantity where E was read. A kept
      // position keeps qty and basis as they are. A same-frame stop-out is a skipped decision (wantsBuy).
      // "Available cash" is the cash on hand at that asset's buy (buy() caps the order by it).
      const btc = wantsBuy(0, k), link = wantsBuy(1, k), budget = allocation * netValue(i);
      if (!btc) sell(0, i);
      if (!link) sell(1, i);
      if (btc && !(qty[0] > 0)) buy(0, i, budget);
      if (link && !(qty[1] > 0)) buy(1, i, budget);
    }
    if (detail && !(v.delayFrames > 0)) mark(i);   // VARIANT: a delayed decision marked i above
    // Frames after this decision up to the next decision frame (or the completion frame): only a stop loss can
    // change the account there, so they are visited only while a stop could fire, or for the detail marks.
    const next = k + 1 < decisions ? schedule[k + 1] : n - 1;
    stopped[0] = stopped[1] = 0;
    if (detail || (stopOn && (qty[0] > 0 || qty[1] > 0))) {
      for (let j = i + 1; j <= next; j++) {
        if (stopOn) {
          const btc = stopOut(0, j), link = stopOut(1, j);
          if (j === next) { stopped[0] = btc; stopped[1] = link; }
          else if (!detail && !(qty[0] > 0 || qty[1] > 0)) break;
        }
        if (detail && j < next && j >= scanFrom) mark(j);   // VARIANT: j >= scanFrom
      }
    }
  }
  // Completion frame (time >= endsAt): stops were checked above, then the engine closes everything; no decision.
  decisionFrame = n - 1;   // VARIANT
  sell(0, n - 1); sell(1, n - 1);
  if (detail) mark(n - 1);

  const finalValue = netValue(n - 1), buyHoldValue = benchmark(mids, n, initial, c);
  const result = {valid: true, invalidReason: null, finalValue, returnPct: 100 * (finalValue / initial - 1),
    buyHoldValue, buyHoldReturnPct: 100 * (buyHoldValue / initial - 1), fills, fees, stops, decisions,
    perAsset: {BTC: assetCounts(0), LINK: assetCounts(1)}};
  if (detail) { result.maxDrawdownPct = maxDrawdown; result.exposure = {BTC: heldBTC / n, LINK: heldLINK / n}; }
  if (v.on) result.variant = {skippedTrades, scoreStart: prepared.scoreStart};   // VARIANT
  return result;
}

function assetCounts(a) {
  const count = kind => issued[a * 5 + kind] - lost[a * 5 + kind];
  const expired = count(EXPIRED), directionHits = count(HIT), directionMisses = count(MISS), directionFlat = count(FLAT);
  const settled = directionHits + directionMisses + directionFlat;
  return {forecasts: settled + expired, settled, expired, directionHits, directionMisses, directionFlat, buys: buys[a]};
}

// engine start(): the comparison account puts initialCash/2 into each asset at the first frame, with the same
// costs, and holds; its value is the net liquidation value at the last frame.
function benchmark(mids, n, initial, c) {
  const budget = initial / 2;
  let cash = initial, value = 0;
  for (let a = 0; a < 2; a++) {
    const total = Math.min(budget, cash);
    if (!(total > 1e-10)) continue;
    let size = total / (1 + c.fee) / (mids[a][0] * (1 + c.half) * (1 + c.slip));
    cash = Math.max(0, cash - total);
    if (size < 1e-14) size = 0;
    value += size * (mids[a][n - 1] * (1 - c.half) * (1 - c.slip)) * (1 - c.fee);
  }
  return cash + value;
}

// One window, one setting.
//   market   = {BTC: series, LINK: series}; prepared = prepareWindow(market, window) from ./windows.mjs.
//   setting  = {horizonMs, lookback (1..240 observations) OR spanMs (long lookback), bufferBps, stopLossBps,
//               holdThrough = false, reversal = false, btcLed = false, allocationFraction = 0.5, initialCash = 1000}.
//               Other keys are ignored, except the engine settings the protocol fixes, which throw.
//   costs    = {feeBps, slippageBps, halfSpreadBps}.
// Returns {valid: false, invalidReason} when no run exists for this setting: a lookback setting the app would
// refuse for lack of causal warmup ('insufficient warmup'), or a window without two frames ('fewer than 2 shared
// minutes'). The window-level coverage floor is prepared.valid and is left to the caller (Reading 7). A long
// lookback reads the market as far back as its span reaches; keeping those rows inside the exploration range is
// the loader's job (research/dataset.mjs), not this file's. Otherwise
//   {valid: true, invalidReason: null, finalValue, returnPct, buyHoldValue, buyHoldReturnPct, fills, fees, stops,
//    decisions, perAsset: {BTC, LINK: {forecasts, settled, expired, directionHits, directionMisses, directionFlat,
//    buys}}} and, with options.detail, maxDrawdownPct and exposure: {BTC, LINK}.
// fills and fees count every buy and sell of the paper account (not the comparison account); stops counts
// stop-loss events; decisions counts scheduled decision frames; buys counts buy fills; exposure is the share of
// scored frames after whose processing the asset is held.
//
// VARIANT options (see the top of this file): {delayFrames = 0, fillPrice = 'close', extraHalfSpreadBps = 0,
// rangeHalfSpread = null, phaseMinutes = 0, candles = null, trades = null}. With any of them on, the setting must
// have neither hold-through nor a stop loss, and the result carries variant: {skippedTrades, scoreStart}:
// skippedTrades counts delayed decisions that had something to trade (a held position or a passing buy test) and
// whose fill frame was the last frame or at or after the next decision; it does not depend on options.detail. With
// a delay and detail, the frames from the decision frame to the frame before the fill are marked with the positions
// held before the delayed trades, so exposure and maxDrawdownPct count a position only from its fill frame. With a
// half-spread variant and detail, an open position is marked at the frame's close less the variant's half-spread
// there, so maxDrawdownPct counts what a sale at that close would cost; no other number depends on the marks.
// phaseMinutes replays the window from prepared.start + m minutes (prepareWindow on the same end); the coverage
// floor stays the caller's, read on the unshifted window. trades receives one entry per fill:
// {side, a (0 BTC, 1 LINK), i (fill frame), decision (decision frame; the last frame for the close-out), qty,
// price (per unit, after half-spread and slippage, before the fee), total and fee (buy) or proceeds and fee (sell)}.
export function simulate(market, prepared, setting, costs, options = {detail: false}) {
  const s = readSetting(setting), c = readCosts(costs), v = readVariant(options, s);   // VARIANT: v
  if (v.phaseMinutes) prepared = prepareWindow(market, {start: prepared.start + v.phaseMinutes * MINUTE, end: prepared.end});   // VARIANT
  const reason = refusal(market, prepared, s);
  if (reason) return {valid: false, invalidReason: reason};
  plan(market, prepared, s, c);
  return run(prepared, s, c, options?.detail === true, v);   // VARIANT: v
}

// Many settings on one window: settings that share horizon, lookback/span, reversal and btcLed share one plan.
// Results are in input order and identical to simulate() without detail.
export function simulateGrid(market, prepared, settings, costs) {
  const c = readCosts(costs), groups = new Map(), results = new Array(settings.length);
  settings.forEach((setting, at) => {
    const s = readSetting(setting), key = `${s.horizonMs}|${s.lookback}|${s.spanMs}|${s.reversal}|${s.btcLed}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({s, at});
  });
  for (const group of groups.values()) {
    const reason = refusal(market, prepared, group[0].s);
    if (!reason) plan(market, prepared, group[0].s, c);
    for (const {s, at} of group) results[at] = reason ? {valid: false, invalidReason: reason} : run(prepared, s, c, false);
  }
  return results;
}
