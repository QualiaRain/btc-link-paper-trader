// The answer sheet for research/diagnostics/variant-sim.mjs and research/diagnostics/repricer.mjs.
//
// 1. With every variant option off, the variant IS research/fastsim.mjs: the same result objects, bit for bit, on
//    synthetic markets, for settings drawn from all five families (hold-through and stop losses included).
// 2. The trade log changes nothing, and the repricer replays a logged run to the same final value exactly.
// 3. Hand-computed synthetic cases for the delay, the next open, the extra and range-linked half-spreads, the phase
//    offset and the repricer's fee and spread.
//
// Synthetic data only; nothing here reads the candle store. Simulated cash only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MINUTE, ASSETS, prepareWindow, assertSeries} from '../windows.mjs';
import * as committed from '../fastsim.mjs';
import * as variant from './variant-sim.mjs';
import {tradeGroups, reprice, breakEven} from './repricer.mjs';
import {familySettings, FAMILIES, COSTS} from '../settings.mjs';
import {mulberry32, syntheticMarket, sampleMarket} from '../synthetic.mjs';

const START = Date.UTC(2022, 2, 1);
const MARKETS = [
  {name: 'bundled sample', market: sampleMarket()},
  {name: 'light gaps', market: syntheticMarket({seed: 11, start: START, minutes: 4000,
    BTC: {missing: 0.004, gapRate: 0.0005, longGapRate: 0}, LINK: {missing: 0.008, gapRate: 0.001, longGapRate: 0}})},
  {name: 'heavy LINK gaps', market: syntheticMarket({seed: 22, start: START, minutes: 4000,
    LINK: {missing: 0.12, gapRate: 0.012, gapMinutes: 25, longGapRate: 0.0006, longGapHours: 2}})},
  {name: 'jumps and trends', market: syntheticMarket({seed: 33, start: START, minutes: 4000, correlation: 0.85,
    BTC: {regimeDrift: 0.00015, jumpRate: 0.004, volatility: 0.002}, LINK: {regimeDrift: 0.0002, jumpRate: 0.006, volatility: 0.003}})},
];
const GRID = Object.fromEntries(FAMILIES.map(family => [family, familySettings(family)]));
const COST_LIST = [COSTS.default, COSTS.fee10, COSTS.fee40, {feeBps: 0, slippageBps: 0, halfSpreadBps: 0}];

// Random windows inside a market: a start minute and an end minute, both minute closes.
function windowsOf(market, random, count) {
  const first = Math.min(market.BTC.time[0], market.LINK.time[0]), last = Math.max(market.BTC.time.at(-1), market.LINK.time.at(-1));
  const minutes = (last - first) / MINUTE, out = [];
  for (let k = 0; k < count; k++) {
    const start = first + Math.floor(random() * minutes * 0.6) * MINUTE;
    const end = Math.min(last, start + (120 + Math.floor(random() * minutes * 0.6)) * MINUTE);
    out.push({start, end});
  }
  return out;
}
// Settings from every family, half of them "lively" (short horizon, small buffer) so that runs trade.
function settingsOf(random, count) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const family = FAMILIES[k % FAMILIES.length], grid = GRID[family];
    const lively = grid.filter(s => s.bufferBps <= 20 && s.horizonMs <= 15 * MINUTE);
    const pool = k % 2 && lively.length ? lively : grid;
    out.push(pool[Math.floor(random() * pool.length)]);
  }
  return out;
}

test('all variant options off: the variant gives exactly what research/fastsim.mjs gives (all families, detail on and off)', () => {
  const random = mulberry32(20261212);
  let runs = 0, traded = 0, refused = 0;
  for (const {name, market} of MARKETS) {
    for (const window of windowsOf(market, random, 6)) {
      const prepared = prepareWindow(market, window);
      const settings = settingsOf(random, 30);
      for (const [s, setting] of settings.entries()) {
        const costs = COST_LIST[s % COST_LIST.length];
        const plain = committed.simulate(market, prepared, setting, costs);
        assert.deepEqual(variant.simulate(market, prepared, setting, costs), plain, `${name} ${setting.id}`);
        assert.deepEqual(variant.simulate(market, prepared, setting, costs, {}), plain, `${name} ${setting.id} {}`);
        assert.deepEqual(variant.simulate(market, prepared, setting, costs, {detail: true}),
          committed.simulate(market, prepared, setting, costs, {detail: true}), `${name} ${setting.id} detail`);
        // Explicit zero options are "off" too.
        assert.deepEqual(variant.simulate(market, prepared, setting, costs,
          {delayFrames: 0, fillPrice: 'close', extraHalfSpreadBps: 0, rangeHalfSpread: null, phaseMinutes: 0}), plain);
        runs++; if (plain.valid && plain.fills) traded++; if (!plain.valid) refused++;
      }
      assert.deepEqual(variant.simulateGrid(market, prepared, settings, COSTS.default),
        committed.simulateGrid(market, prepared, settings, COSTS.default), `${name} grid`);
    }
  }
  // The comparison is only worth something if the cases trade and some are refused.
  assert.ok(runs >= 600 && traded >= 150 && refused >= 1, `runs ${runs}, traded ${traded}, refused ${refused}`);
});

test('the trade log changes no number, and the repricer replays a logged run to the same final value exactly', () => {
  const random = mulberry32(7);
  let checked = 0, fills = 0;
  for (const {market} of MARKETS) {
    for (const window of windowsOf(market, random, 5)) {
      const prepared = prepareWindow(market, window);
      const settings = settingsOf(random, 40).filter(s => !s.holdThrough && s.stopLossBps === 0);
      for (const [s, setting] of settings.entries()) {
        const costs = COST_LIST[s % COST_LIST.length], trades = [];
        const plain = committed.simulate(market, prepared, setting, costs);
        const logged = variant.simulate(market, prepared, setting, costs, {trades});
        if (!plain.valid) { assert.deepEqual(logged, plain); continue; }
        const {variant: extra, ...rest} = logged;
        assert.deepEqual(rest, plain, setting.id);
        assert.deepEqual(extra, {skippedTrades: 0, scoreStart: prepared.scoreStart});
        assert.equal(trades.length, plain.fills);
        const closes = [prepared.close.BTC, prepared.close.LINK];
        const replay = reprice(tradeGroups(trades, prepared.shared - 1), (a, i) => closes[a][i], costs);
        assert.equal(replay.finalValue, plain.finalValue, `${setting.id}: replay ${replay.finalValue} vs ${plain.finalValue}`);
        assert.equal(replay.fills, plain.fills);
        // The round trips add up to the window's return (to rounding).
        const net = replay.roundTrips.reduce((sum, t) => sum + (t.proceeds - t.spent), 0);
        assert.ok(Math.abs(net - (plain.finalValue - 1000)) < 1e-9, `${net} vs ${plain.finalValue - 1000}`);
        // Repricing at a wider half-spread equals the variant's extra half-spread on the same trades.
        const extraBps = 17, wide = [];
        const widened = variant.simulate(market, prepared, setting, costs, {extraHalfSpreadBps: extraBps, trades: wide});
        const rewide = reprice(tradeGroups(trades, prepared.shared - 1), (a, i) => closes[a][i],
          {...costs, halfSpreadBps: costs.halfSpreadBps + extraBps});
        assert.equal(rewide.finalValue, widened.finalValue);
        assert.equal(wide.length, trades.length, 'the extra half-spread does not change the trade set');
        checked++; fills += plain.fills;
      }
    }
  }
  assert.ok(checked >= 100 && fills >= 500, `checked ${checked}, fills ${fills}`);
});

// ---------------------------------------------------------------------------------------------------------------
// Hand-computed cases. One window of 16 shared minutes (frames 0..15) after two warmup minutes. BTC stays at 100 so
// it never buys. LINK falls at frame 5, so the reversed rule with a 5-minute horizon and a lookback of 1 buys LINK at
// the decision on frame 5 and the next decision (frame 10) sells it. Decisions are at frames 0, 5 and 10; frame 15
// is the last frame. Costs are the protocol default: fee 2, slippage 2, half-spread 3 bps.
const T0 = Date.UTC(2023, 0, 2, 12, 0);
const LINK = [10, 10, 10, 10, 10, 9.8, 9.9, 10, 10, 10, 10.2, 10.2, 10.2, 10.2, 10.2, 10.2];
const SETTING = Object.freeze({horizonMs: 5 * MINUTE, lookback: 1, bufferBps: 0, stopLossBps: 0, reversal: true});
const DEFAULT = COSTS.default;
function handMarket(link = LINK, {skip = []} = {}) {
  const times = [], btc = [], linkCloses = [];
  for (let m = -2; m < link.length; m++) {
    if (skip.includes(m)) continue;
    times.push(T0 + m * MINUTE); btc.push(100); linkCloses.push(link[Math.max(0, m)]);
  }
  const series = closes => assertSeries({time: Float64Array.from(times), close: Float64Array.from(closes)});
  return {BTC: series(btc), LINK: series(linkCloses)};
}
const WINDOW = {start: T0, end: T0 + (LINK.length - 1) * MINUTE};
// One round trip of LINK: buy with the decision's budget (half of 1000) at entry price e with half-spread hIn, sell
// at exit price x with half-spread hOut; fee f per fill, slippage 2 bps. Returns the final value.
const roundTrip = (e, x, {hIn = 0.0003, hOut = 0.0003, f = 0.0002} = {}) =>
  500 + (500 / (1 + f)) / (e * (1 + hIn) * 1.0002) * (x * (1 - hOut) * 0.9998) * (1 - f);
const close = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) <= 1e-12 * expected, `${label}: ${actual} vs ${expected}`);

test('hand case: the base run buys at the frame-5 close and sells at the frame-10 close', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW), trades = [];
  assert.equal(prepared.shared, 16);
  const run = variant.simulate(market, prepared, SETTING, DEFAULT, {trades});
  assert.equal(run.decisions, 3);
  assert.deepEqual(trades.map(t => [t.side, t.a, t.i, t.decision]), [['buy', 1, 5, 5], ['sell', 1, 10, 10]]);
  close(run.finalValue, roundTrip(9.8, 10.2), 'base');
  assert.equal(run.finalValue, committed.simulate(market, prepared, SETTING, DEFAULT).finalValue);
});

test('hand case: a delay of k frames fills at the close k shared frames later', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  for (const [k, entry, exit] of [[1, 9.9, 10.2], [2, 10, 10.2], [4, 10, 10.2]]) {
    const trades = [], run = variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: k, trades});
    assert.deepEqual(trades.map(t => [t.side, t.i, t.decision]), [['buy', 5 + k, 5], ['sell', 10 + k, 10]], `delay ${k}`);
    close(run.finalValue, roundTrip(entry, exit), `delay ${k}`);
    assert.equal(run.variant.skippedTrades, 0);
  }
  // Delay 5: the fill frame is the next decision frame (10), so the decision's trades are not made.
  const none = variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 5});
  assert.deepEqual([none.fills, none.finalValue, none.variant.skippedTrades], [0, 1000, 1]);
});

test('hand case: a delayed decision whose fill frame is the last frame, or at the next decision after a gap, trades nothing', () => {
  // LINK falls at frame 10 instead: the decision on frame 10 buys; with a delay of 5 its fill frame is frame 15,
  // the window's last frame, so nothing is bought.
  const late = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9.8, 9.9, 10, 10, 10, 10];
  const market = handMarket(late), prepared = prepareWindow(market, WINDOW);
  assert.equal(committed.simulate(market, prepared, SETTING, DEFAULT).fills, 2);
  const run = variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 5});
  assert.deepEqual([run.fills, run.finalValue, run.variant.skippedTrades], [0, 1000, 1]);
  // Minutes 6 to 9 missing: frame 6 is minute 10, the next decision frame, so a one-frame delay skips the buy;
  // the decision on minute 10 has nothing to sell and does not buy, so the run ends flat.
  const gapped = handMarket(LINK, {skip: [6, 7, 8, 9]}), gp = prepareWindow(gapped, WINDOW);
  assert.equal(gp.shared, 12);
  const g = variant.simulate(gapped, gp, SETTING, DEFAULT, {delayFrames: 1});
  assert.deepEqual([g.fills, g.finalValue, g.variant.skippedTrades], [0, 1000, 1]);
});

test('hand case: with a delay and detail, exposure and drawdown count a position only from its fill frame', () => {
  // LINK falls at frame 10: the decision on frame 10 buys, and the close-out at frame 15 sells. Exposure is the
  // share of the 16 frames after whose processing LINK is held: from the fill frame f = 10 + k to frame 14.
  const late = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9.8, 9.9, 10, 10, 10, 10];
  const lm = handMarket(late), lp = prepareWindow(lm, WINDOW);
  for (const [k, held] of [[0, 5], [1, 4], [2, 3], [4, 1]]) {
    const trades = [], run = variant.simulate(lm, lp, SETTING, DEFAULT, {delayFrames: k, detail: true, trades});
    assert.deepEqual(trades.map(t => [t.side, t.i]), [['buy', 10 + k], ['sell', 15]], `delay ${k}`);
    assert.equal(run.exposure.LINK, held / 16, `delay ${k}: LINK held after ${held} frames`);
    assert.equal(run.exposure.BTC, 0);
  }
  // Base market, delay 2: LINK is bought at the frame-7 close (10) and sold at the frame-12 close (10.2). Frames 0
  // to 6 are worth 1000; the lowest point is frame 7, the position marked at its exit value right after the buy.
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  const run = variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 2, detail: true});
  const qty = (500 / 1.0002) / (10 * 1.0003 * 1.0002), low = 500 + qty * 10 * 0.9997 * 0.9998 * 0.9998;
  close(run.maxDrawdownPct, 100 * (1000 - low) / 1000, 'delay 2 drawdown');
  assert.equal(run.exposure.LINK, 5 / 16);   // held after frames 7 to 11
  // Detail changes no other number.
  const {maxDrawdownPct, exposure, ...rest} = run;
  assert.deepEqual(rest, variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 2}));
});

test('skippedTrades counts only decisions with something to trade, and is the same with detail on or off', () => {
  // Hand case: delay 5 on the base market. The frame-5 decision buys, but its fill frame is the next decision, so
  // it counts. The frame-0 and frame-10 decisions hold nothing and pass no buy test, so they do not count.
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  for (const detail of [false, true])
    assert.equal(variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 5, detail}).variant.skippedTrades, 1, `detail ${detail}`);
  // Synthetic markets: every delay from 1 to 4, detail on and off give the same result apart from the detail fields.
  const random = mulberry32(1797);
  let compared = 0, skipped = 0;
  for (const {name, market: m} of MARKETS) {
    for (const window of windowsOf(m, random, 3)) {
      const p = prepareWindow(m, window);
      for (const setting of settingsOf(random, 16).filter(s => !s.holdThrough && s.stopLossBps === 0)) {
        for (const k of [1, 2, 3, 4]) {
          const off = variant.simulate(m, p, setting, DEFAULT, {delayFrames: k});
          const on = variant.simulate(m, p, setting, DEFAULT, {delayFrames: k, detail: true});
          if (!off.valid) { assert.deepEqual(on, off); continue; }
          const {maxDrawdownPct, exposure, ...rest} = on;
          assert.deepEqual(rest, off, `${name} ${setting.id} delay ${k}`);
          compared++; skipped += off.variant.skippedTrades;
        }
      }
    }
  }
  assert.ok(compared >= 100 && skipped >= 1, `compared ${compared}, skipped ${skipped}`);
});

test('a one-frame delay is the one-minute delay of research/fastsim.mjs (delayed: true), bit for bit', () => {
  // research/fastsim.mjs carries the one-minute delay of research/HELDOUT_CONTRACT.md as an option of its own
  // (PR #19). Both delays were written from the same draft of that contract, and their code is almost the same line
  // for line. So this test shows that the two stay equal for k = 1, with detail on and off. It does not show that
  // either is right: a mistake they share would pass. The evidence that the delay is right is the hand-computed cases.
  const random = mulberry32(19);
  let compared = 0, traded = 0, skipped = 0;
  for (const {name, market: m} of MARKETS) {
    for (const window of windowsOf(m, random, 6)) {
      const p = prepareWindow(m, window);
      for (const [s, setting] of settingsOf(random, 60).filter(x => !x.holdThrough && x.stopLossBps === 0).entries()) {
        const costs = COST_LIST[s % COST_LIST.length];
        for (const detail of [false, true]) {
          const theirs = committed.simulate(m, p, setting, costs, {delayed: true, detail});
          const {variant: extra, ...ours} = variant.simulate(m, p, setting, costs, {delayFrames: 1, detail});
          assert.deepEqual(ours, theirs, `${name} ${setting.id} detail ${detail}`);
          if (detail) continue;
          compared++; if (theirs.valid && theirs.fills) traded++; if (extra?.skippedTrades) skipped++;
        }
      }
    }
  }
  // The comparison is only worth something if the runs trade and some delayed decisions are skipped.
  assert.ok(compared >= 150 && traded >= 40 && skipped >= 1, `compared ${compared}, traded ${traded}, skipped ${skipped}`);
});

test('hand case: the next open fills a one-frame delay at the open of the fill frame; the close-out stays at the close', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  const rows = market.LINK.time.length, open = new Float64Array(rows).fill(1), flat = new Float64Array(market.BTC.time.length).fill(100);
  // Row r of the series is frame r - 2 (two warmup rows). Frame 6 opens at 9.85, frame 11 at 10.15.
  open[2 + 6] = 9.85; open[2 + 11] = 10.15;
  const candles = {BTC: {open: flat, high: flat, low: flat}, LINK: {open, high: open, low: open}};
  const trades = [], run = variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: 1, fillPrice: 'open', candles, trades});
  assert.deepEqual(trades.map(t => [t.side, t.i]), [['buy', 6], ['sell', 11]]);
  close(run.finalValue, roundTrip(9.85, 10.15), 'next open');
  // A position still open at the completion frame is sold at that frame's close: LINK falls at frame 10, so the
  // delayed buy fills at the open of frame 11 (9.7) and the close-out sells at the frame-15 close (10).
  const late = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9.8, 9.9, 10, 10, 10, 10];
  const lm = handMarket(late), lp = prepareWindow(lm, WINDOW), lopen = new Float64Array(lm.LINK.time.length).fill(1);
  lopen[2 + 11] = 9.7;
  const lt = [], lr = variant.simulate(lm, lp, SETTING, DEFAULT, {delayFrames: 1, fillPrice: 'open', trades: lt,
    candles: {BTC: candles.BTC, LINK: {open: lopen, high: lopen, low: lopen}}});
  assert.deepEqual(lt.map(t => [t.side, t.i, t.decision]), [['buy', 11, 10], ['sell', 15, 15]]);
  close(lr.finalValue, roundTrip(9.7, 10), 'close-out at the close');
  assert.throws(() => variant.simulate(market, prepared, SETTING, DEFAULT, {fillPrice: 'open', candles}), /needs a delay/);
});

test('hand case: an extra half-spread widens every fill and leaves the buy test alone', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  const run = variant.simulate(market, prepared, SETTING, DEFAULT, {extraHalfSpreadBps: 17});
  assert.equal(run.fills, 2);
  close(run.finalValue, roundTrip(9.8, 10.2, {hIn: 0.002, hOut: 0.002}), 'half-spread 20 bps');
  // 400 bps a side is more than the bounce: the same trades now lose.
  const wide = variant.simulate(market, prepared, SETTING, DEFAULT, {extraHalfSpreadBps: 397});
  assert.equal(wide.fills, 2);
  close(wide.finalValue, roundTrip(9.8, 10.2, {hIn: 0.04, hOut: 0.04}), 'half-spread 400 bps');
  assert.ok(wide.finalValue < 1000);
});

test('hand case: the range-linked half-spread is max(floor, (high - low) / (2 close)) of the fill minute', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  const rows = market.LINK.time.length, high = Float64Array.from(market.LINK.close), low = Float64Array.from(market.LINK.close);
  high[2 + 5] = 9.9; low[2 + 5] = 9.7;          // entry minute: (9.9 - 9.7) / (2 x 9.8) = 102 bps
  // exit minute: high = low, so the 3 bps floor applies
  const flat = new Float64Array(market.BTC.time.length).fill(100);
  const candles = {BTC: {open: flat, high: flat, low: flat}, LINK: {open: high, high, low}};
  const run = variant.simulate(market, prepared, SETTING, DEFAULT, {rangeHalfSpread: {minBps: 3}, candles});
  assert.equal(rows, 18);
  close(run.finalValue, roundTrip(9.8, 10.2, {hIn: (9.9 - 9.7) / (2 * 9.8), hOut: 0.0003}), 'range-linked');
});

test('hand case: with a half-spread variant and detail, an open position is marked at that half-spread', () => {
  // LINK is bought at the frame-5 close (9.8), is at 9 on frame 6 and is sold at the frame-10 close (10.2). The
  // account is lowest on frame 6, at what a sale there would fetch: 9 less the half-spread, slippage and the fee.
  // The drawdown is measured from the 1000 the account started with.
  const dip = [10, 10, 10, 10, 10, 9.8, 9, 10, 10, 10, 10.2, 10.2, 10.2, 10.2, 10.2, 10.2];
  const market = handMarket(dip), prepared = prepareWindow(market, WINDOW);
  const drawdown = (qty, bid) => 100 * (1000 - (500 + qty * bid * 0.9998 * 0.9998)) / 1000;
  // No variant: the default 3 bps, which is research/fastsim.mjs's own mark.
  const base = variant.simulate(market, prepared, SETTING, DEFAULT, {detail: true});
  close(base.maxDrawdownPct, drawdown((500 / 1.0002) / (9.8 * 1.0003 * 1.0002), 9 * 0.9997), 'default half-spread');
  assert.equal(base.maxDrawdownPct, committed.simulate(market, prepared, SETTING, DEFAULT, {detail: true}).maxDrawdownPct);
  // 400 bps a side (3 + 397): 7.648%. Marking at the default 3 bps would give 5.896%.
  const trades = [], wide = variant.simulate(market, prepared, SETTING, DEFAULT, {extraHalfSpreadBps: 397, detail: true, trades});
  assert.deepEqual(trades.map(t => [t.side, t.i]), [['buy', 5], ['sell', 10]]);
  const qty = (500 / 1.0002) / (9.8 * 1.04 * 1.0002);
  close(wide.maxDrawdownPct, drawdown(qty, 9 * 0.96), 'half-spread 400 bps');
  assert.equal(wide.maxDrawdownPct.toFixed(3), '7.648');
  assert.equal(drawdown(qty, 9 * 0.9997).toFixed(3), '5.896');
  // Range-linked: frame 6 trades between 8.55 and 9.45, so its half-spread is 0.9 / (2 x 9), 5%. The entry minute's
  // is (9.9 - 9.7) / (2 x 9.8). Every other minute has the 3 bps floor.
  const high = Float64Array.from(market.LINK.close), low = Float64Array.from(market.LINK.close);
  high[2 + 5] = 9.9; low[2 + 5] = 9.7; high[2 + 6] = 9.45; low[2 + 6] = 8.55;
  const flat = new Float64Array(market.BTC.time.length).fill(100);
  const candles = {BTC: {open: flat, high: flat, low: flat}, LINK: {open: high, high, low}};
  const ranged = variant.simulate(market, prepared, SETTING, DEFAULT, {rangeHalfSpread: {minBps: 3}, candles, detail: true});
  close(ranged.maxDrawdownPct, drawdown((500 / 1.0002) / (9.8 * (1 + 0.2 / 19.6) * 1.0002), 9 * (1 - 0.9 / 18)), 'range-linked');
  // Detail changes no other number, and the position is held after the same five frames.
  for (const [run, options] of [[wide, {extraHalfSpreadBps: 397}], [ranged, {rangeHalfSpread: {minBps: 3}, candles}]]) {
    const {maxDrawdownPct, exposure, ...rest} = run;
    assert.deepEqual(rest, variant.simulate(market, prepared, SETTING, DEFAULT, options));
    assert.deepEqual(exposure, {BTC: 0, LINK: 5 / 16});
  }
});

// An independent reading of a run: replay its fill log frame by frame and mark what is held at the frame's close less
// the half-spread halfAt gives there, slippage and the exit fee. Returns the drawdown. `marks` is only for asking
// what another marking price would have given. p must be the window the run used (the shifted one with a phase).
function drawdownFromLog(p, trades, halfAt, marks = [p.close.BTC, p.close.LINK]) {
  const fee = DEFAULT.feeBps / 10000, slip = DEFAULT.slippageBps / 10000, held = [0, 0];
  let cash = 1000, peak = 1000, worst = 0, next = 0;
  for (let i = 0; i < p.shared; i++) {
    for (; next < trades.length && trades[next].i === i; next++) {
      const t = trades[next];
      if (t.side === 'buy') { cash -= t.total; held[t.a] += t.qty; } else { cash += t.proceeds; held[t.a] = 0; }
    }
    const value = cash + [0, 1].reduce((sum, a) => sum + held[a] * marks[a][i] * (1 - halfAt(a, i)) * (1 - slip) * (1 - fee), 0);
    peak = Math.max(peak, value); worst = Math.max(worst, 100 * (peak - value) / peak);
  }
  assert.equal(next, trades.length, 'every fill was replayed');
  return worst;
}

test('with a half-spread variant, the drawdown is the one the fill log gives when positions are marked at that half-spread', () => {
  const random = mulberry32(5104);
  let compared = 0, held = 0, deeper = 0;
  for (const {name, market: m} of MARKETS) {
    // Candles for the range-linked variant: every other minute trades 0.4% either side of its close.
    const swing = (c, row) => (row % 2 ? c * 0.004 : 0);
    const candles = Object.fromEntries(ASSETS.map(asset => [asset, {open: m[asset].close,
      high: Float64Array.from(m[asset].close, (c, row) => c + swing(c, row)), low: Float64Array.from(m[asset].close, (c, row) => c - swing(c, row))}]));
    for (const window of windowsOf(m, random, 3)) {
      const p = prepareWindow(m, window);
      const rangeHalf = (a, i) => {
        const row = p.index[ASSETS[a]][i], c = m[ASSETS[a]].close[row];
        return Math.max(0.0003, (candles[ASSETS[a]].high[row] - candles[ASSETS[a]].low[row]) / (2 * c));
      };
      for (const setting of settingsOf(random, 16).filter(s => !s.holdThrough && s.stopLossBps === 0)) {
        const plain = variant.simulate(m, p, setting, DEFAULT, {detail: true});
        for (const [options, halfAt] of [[{extraHalfSpreadBps: 17}, () => 0.002], [{extraHalfSpreadBps: 397}, () => 0.04],
          [{rangeHalfSpread: {minBps: 3}, candles}, rangeHalf]]) {
          const label = `${name} ${setting.id} ${Object.keys(options)[0]} ${options.extraHalfSpreadBps ?? ''}`;
          const off = variant.simulate(m, p, setting, DEFAULT, options), trades = [];
          const on = variant.simulate(m, p, setting, DEFAULT, {...options, detail: true, trades});
          if (!off.valid) { assert.deepEqual(on, off); continue; }
          const {maxDrawdownPct, exposure, ...rest} = on;
          assert.deepEqual(rest, off, `${label}: detail changes no other number`);
          assert.deepEqual(exposure, plain.exposure, `${label}: the trade set is the same, so the exposure is`);
          const expected = drawdownFromLog(p, trades, halfAt);
          assert.ok(Math.abs(maxDrawdownPct - expected) <= 1e-9, `${label}: ${maxDrawdownPct} vs ${expected}`);
          compared++; if (trades.length) held++; if (maxDrawdownPct > plain.maxDrawdownPct + 1e-9) deeper++;
        }
      }
    }
  }
  // The comparison is only worth something if positions were held and the wider half-spread showed in the marks.
  assert.ok(compared >= 100 && held >= 30 && deeper >= 10, `compared ${compared}, held ${held}, deeper ${deeper}`);
});

test('hand case: with a half-spread variant and a delay, the next open or a phase offset, the mark is the close less that half-spread', () => {
  // LINK falls to 9.8 at frame 5, so the decision there buys. With a delay of 1 the buy fills on frame 6 (close 9.9)
  // and the frame-10 decision's sell fills on frame 11 (10.2). The account is lowest on frame 7 (close 9).
  const dip = [10, 10, 10, 10, 10, 9.8, 9.9, 9, 10, 10, 10.2, 10.2, 10.2, 10.2, 10.2, 10.2];
  const market = handMarket(dip), prepared = prepareWindow(market, WINDOW);
  // Bought at price e with half-spread hIn, marked at 9 with half-spread h: the drop from the starting 1000.
  const drawdown = (e, hIn, h) =>
    100 * (1000 - (500 + (500 / 1.0002) / (e * (1 + hIn) * 1.0002) * 9 * (1 - h) * 0.9998 * 0.9998)) / 1000;
  const rows = market.LINK.time.length, flat = new Float64Array(market.BTC.time.length).fill(100);
  // Frame 6 opens at 9.85 and frame 7 at 8.6, below its close. Frame 6 trades between 9.801 and 9.999 (half-spread
  // 0.198 / 19.8, 1%) and frame 7 between 8.55 and 9.45 (0.9 / 18, 5%). Every other minute has the 3 bps floor.
  const open = Float64Array.from(market.LINK.close), high = Float64Array.from(open), low = Float64Array.from(open);
  open[2 + 6] = 9.85; open[2 + 7] = 8.6;
  high[2 + 6] = 9.999; low[2 + 6] = 9.801; high[2 + 7] = 9.45; low[2 + 7] = 8.55;
  const candles = {BTC: {open: flat, high: flat, low: flat}, LINK: {open, high, low}};
  assert.equal(rows, 18);
  const extra = {extraHalfSpreadBps: 397}, range = {rangeHalfSpread: {minBps: 3}, candles};   // 397 + 3 = 400 bps
  const check = (options, fills, expected, label) => {
    const trades = [], run = variant.simulate(market, prepared, SETTING, DEFAULT, {...options, detail: true, trades});
    assert.deepEqual(trades.map(t => [t.side, t.a, t.i]), fills, label);
    close(run.maxDrawdownPct, expected, label);
    return run;
  };
  const delayed = [['buy', 1, 6], ['sell', 1, 11]];
  const run = check({...extra, delayFrames: 1}, delayed, drawdown(9.9, 0.04, 0.04), 'delay 1, 400 bps');
  assert.equal(run.exposure.LINK, 5 / 16);   // held after frames 6 to 10
  // 8.076%; marking at the default 3 bps would give 6.342%.
  assert.equal(run.maxDrawdownPct.toFixed(3), '8.076');
  assert.equal(drawdown(9.9, 0.04, 0.0003).toFixed(3), '6.342');
  check({...range, delayFrames: 1}, delayed, drawdown(9.9, 0.01, 0.05), 'delay 1, range-linked');
  // Bought at frame 6's open; still marked at frame 7's close (9), not at its open (8.6).
  check({...extra, delayFrames: 1, fillPrice: 'open', candles}, delayed, drawdown(9.85, 0.04, 0.04), 'next open, 400 bps');
  check({...range, delayFrames: 1, fillPrice: 'open'}, delayed, drawdown(9.85, 0.01, 0.05), 'next open, range-linked');
  // Phase 5: the run starts at minute 5, so its frame 0 is minute 5 (the buy, at 9.8) and frame 5 is minute 10 (the
  // sell). The low is minute 7 again, frame 2 of the run, and its half-spread is minute 7's own.
  const shifted = [['buy', 1, 0], ['sell', 1, 5]];
  check({...extra, phaseMinutes: 5}, shifted, drawdown(9.8, 0.04, 0.04), 'phase 5, 400 bps');
  check({...range, phaseMinutes: 5}, shifted, drawdown(9.8, 0.0003, 0.05), 'phase 5, range-linked');
});

test('with a half-spread variant and a delay, the next open or a phase offset, the drawdown is the one the fill log gives', () => {
  // The same replay as above, for the options that move a fill away from its decision's frame and close. It catches a
  // mark that goes back to the default half-spread when one of them is on, and a mark at the open when fills are.
  // The log is not taken on trust: each fill's frame and price are checked against the candles first.
  const TIMINGS = [{delayFrames: 1}, {delayFrames: 3}, {delayFrames: 1, fillPrice: 'open'}, {delayFrames: 2, fillPrice: 'open'},
    {phaseMinutes: 2}, {phaseMinutes: 3, delayFrames: 1, fillPrice: 'open'}];
  const random = mulberry32(71314), slip = DEFAULT.slippageBps / 10000;
  const seen = new Map();   // per timing and half-spread: runs compared, and runs in which a wrong mark would show
  for (const {name, market: m} of MARKETS) {
    // Candles: the open is 0.3% above or below the close, and every other minute has a range of 0.4% either side of
    // its close (the others 0.3%), so opens differ from closes and half-spreads differ from one frame to the next.
    const candles = Object.fromEntries(ASSETS.map(asset => [asset, {
      open: Float64Array.from(m[asset].close, (c, row) => c * (row % 3 ? 1.003 : 0.997)),
      high: Float64Array.from(m[asset].close, (c, row) => c * (row % 2 ? 1.004 : 1.003)),
      low: Float64Array.from(m[asset].close, (c, row) => c * (row % 2 ? 0.996 : 0.997))}]));
    for (const window of windowsOf(m, random, 3)) {
      const nominal = prepareWindow(m, window);
      const settings = settingsOf(random, 24).filter(s => !s.holdThrough && s.stopLossBps === 0);
      for (const timing of TIMINGS) {
        // With a phase offset the run's frames are those of the window that starts m minutes later.
        const p = prepareWindow(m, {start: window.start + (timing.phaseMinutes ?? 0) * MINUTE, end: window.end});
        const closes = [p.close.BTC, p.close.LINK], candle = (a, i, field) => candles[ASSETS[a]][field][p.index[ASSETS[a]][i]];
        const opens = [0, 1].map(a => Float64Array.from(closes[a], (c, i) => candle(a, i, 'open')));
        const rangeHalf = (a, i) => Math.max(0.0003, (candle(a, i, 'high') - candle(a, i, 'low')) / (2 * closes[a][i]));
        for (const setting of settings) {
          const plain = variant.simulate(m, nominal, setting, DEFAULT, {...timing, candles, detail: true});
          for (const [kind, spread, halfAt] of [['extra', {extraHalfSpreadBps: 47}, () => 0.005], ['range', {rangeHalfSpread: {minBps: 3}}, rangeHalf]]) {
            const label = `${name} ${setting.id} ${JSON.stringify(timing)} ${kind}`;
            const options = {...timing, ...spread, candles}, trades = [];
            const off = variant.simulate(m, nominal, setting, DEFAULT, options);
            const on = variant.simulate(m, nominal, setting, DEFAULT, {...options, detail: true, trades});
            if (!off.valid) { assert.deepEqual(on, off); continue; }
            const {maxDrawdownPct, exposure, ...rest} = on;
            assert.deepEqual(rest, off, `${label}: detail changes no other number`);
            assert.deepEqual(exposure, plain.exposure, `${label}: the trade set is the same, so the exposure is`);
            assert.equal(on.variant.scoreStart, p.scoreStart, `${label}: the run's window is the shifted one`);
            for (const t of trades) {
              const closeOut = t.i === p.shared - 1, side = t.side === 'buy' ? 1 : -1;
              assert.equal(t.i, closeOut ? t.decision : t.decision + (timing.delayFrames ?? 0), `${label}: fill frame`);
              const mid = (timing.fillPrice === 'open' && !closeOut ? opens : closes)[t.a][t.i];
              close(t.price, mid * (1 + side * halfAt(t.a, t.i)) * (1 + side * slip), `${label}: fill price`);
            }
            const expected = drawdownFromLog(p, trades, halfAt);
            assert.ok(Math.abs(maxDrawdownPct - expected) <= 1e-9, `${label}: ${maxDrawdownPct} vs ${expected}`);
            const key = `${JSON.stringify(timing)} ${kind}`, count = seen.get(key) ?? {compared: 0, half: 0, open: 0};
            const differs = other => Math.abs(other - expected) > 1e-6;
            count.compared++;
            if (differs(drawdownFromLog(p, trades, () => 0.0003))) count.half++;
            if (differs(drawdownFromLog(p, trades, halfAt, opens))) count.open++;
            seen.set(key, count);
          }
        }
      }
    }
  }
  // Every combination must have runs in which a mark at the default half-spread, or at the open, gives another
  // drawdown. Without them the comparison above would pass whatever the mark did.
  assert.equal(seen.size, TIMINGS.length * 2);
  for (const [key, {compared, half, open}] of seen)
    assert.ok(compared >= 40 && half >= 10 && open >= 10, `${key}: compared ${compared}, half-spread ${half}, open ${open}`);
});

test('hand case: the phase offset replays the window from m minutes later, which moves the decision grid', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  // Phase 1: decisions at minutes 1, 6 and 11. At minute 6 LINK has risen from minute 5, so nothing is bought.
  const one = variant.simulate(market, prepared, SETTING, DEFAULT, {phaseMinutes: 1});
  assert.deepEqual([one.fills, one.finalValue, one.variant.scoreStart], [0, 1000, T0 + MINUTE]);
  // Phase 5: the grid lands on minutes 5 and 10 again, so the trades and the final value are the base run's.
  const five = variant.simulate(market, prepared, SETTING, DEFAULT, {phaseMinutes: 5});
  assert.equal(five.finalValue, committed.simulate(market, prepared, SETTING, DEFAULT).finalValue);
  assert.equal(five.fills, 2);
});

test('hand case: the repricer prices the same trades at another fee or half-spread', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW), trades = [];
  variant.simulate(market, prepared, SETTING, DEFAULT, {trades});
  const groups = tradeGroups(trades, prepared.shared - 1);
  assert.deepEqual(groups, [{frame: 5, closeOut: false, sells: [], buys: [1]}, {frame: 10, closeOut: false, sells: [1], buys: []}]);
  const mid = (a, i) => prepared.close[['BTC', 'LINK'][a]][i];
  close(reprice(groups, mid, {...DEFAULT, feeBps: 50}).finalValue, roundTrip(9.8, 10.2, {f: 0.005}), 'fee 50');
  close(reprice(groups, mid, {...DEFAULT, halfSpreadBps: 25}).finalValue, roundTrip(9.8, 10.2, {hIn: 0.0025, hOut: 0.0025}), 'half 25');
  // Other prices (another venue's closes, say): the same trade set at 9.7 in and 10.3 out.
  close(reprice(groups, (a, i) => (i === 5 ? 9.7 : 10.3), DEFAULT).finalValue, roundTrip(9.7, 10.3), 'other prices');
  const trip = reprice(groups, mid, DEFAULT).roundTrips;
  assert.deepEqual(trip.map(t => [t.a, t.entry, t.exit, t.spent]), [[1, 5, 10, 500]]);
  // Break-even fee: the fee at which this round trip returns exactly the 1000 it started with.
  const even = breakEven(f => reprice(groups, mid, {...DEFAULT, feeBps: f}).finalValue - 1000, 0, 500);
  close(reprice(groups, mid, {...DEFAULT, feeBps: even.value}).finalValue, 1000, 'at break-even');
  assert.ok(even.value > 150 && even.value < 200, `${even.value}`);
  assert.throws(() => breakEven(x => x, 0, 1), /No sign change/);
});

test('the variants refuse what they do not define', () => {
  const market = handMarket(), prepared = prepareWindow(market, WINDOW);
  const hold = {...SETTING, holdThrough: true}, stop = {...SETTING, stopLossBps: 100};
  assert.throws(() => variant.simulate(market, prepared, hold, DEFAULT, {delayFrames: 1}), /without hold-through and without a stop loss/);
  assert.throws(() => variant.simulate(market, prepared, stop, DEFAULT, {extraHalfSpreadBps: 5}), /without hold-through and without a stop loss/);
  assert.throws(() => variant.simulate(market, prepared, SETTING, DEFAULT, {delay: 1}), /Unknown option: delay/);
  assert.throws(() => variant.simulate(market, prepared, SETTING, DEFAULT, {rangeHalfSpread: {minBps: 3}}), /need candles/);
  assert.throws(() => variant.simulate(market, prepared, SETTING, DEFAULT, {delayFrames: -1}), /delayFrames/);
  // Off, hold-through and stops still run, exactly as research/fastsim.mjs.
  assert.deepEqual(variant.simulate(market, prepared, hold, DEFAULT), committed.simulate(market, prepared, hold, DEFAULT));
  assert.deepEqual(variant.simulate(market, prepared, stop, DEFAULT), committed.simulate(market, prepared, stop, DEFAULT));
  assert.ok(ASSETS.length === 2);
});
