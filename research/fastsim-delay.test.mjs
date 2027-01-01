// Hand-computed answers for the one-minute delay of research/fastsim.mjs (options.delayed). No engine has a delay, so
// these cases are its answer sheet. The option was written for the 14-window held-out contract
// (research/HELDOUT_CONTRACT.md, robustness check 2), which was never frozen or run and whose code has been removed;
// research/diagnostics still compares its own delay with this one. These tests were moved unchanged from that
// contract's test file. Synthetic prices only; nothing here reaches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from './fastsim.mjs';
import {MINUTE, prepareWindow} from './windows.mjs';

const SETTING = {horizonMs: 300000, lookback: 10, bufferBps: 160, stopLossBps: 0, holdThrough: false, reversal: true, btcLed: false,
  allocationFraction: 0.5, initialCash: 1000};
const COSTS = {feeBps: 2, slippageBps: 2, halfSpreadBps: 3};

// One-minute frames from `start` through `start + last` minutes, with 60 warmup minutes before, BTC flat at 50,000
// (its reversed forecast never clears the buffer) and LINK at `link(j)` for frame j (20 in the warmup).
function delayMarket({last, link, skip = []}) {
  const start = Date.parse('2026-01-21T00:00:00Z'), series = {BTC: {time: [], close: []}, LINK: {time: [], close: []}};
  for (let j = -60; j <= last; j++) {
    if (skip.includes(j)) continue;
    const t = start + j * MINUTE;
    series.BTC.time.push(t); series.BTC.close.push(50000);
    series.LINK.time.push(t); series.LINK.close.push(j < 0 ? 20 : link(j));
  }
  const market = Object.fromEntries(Object.entries(series).map(([a, s]) => [a, {time: Float64Array.from(s.time), close: Float64Array.from(s.close)}]));
  return {market, prepared: prepareWindow(market, {start, end: start + last * MINUTE})};
}
// The engine's fills, written out: a buy of `dollars` (capped by cash) and a sale of everything held, at close p.
const fee = 0.0002, slip = 0.0002, half = 0.0003;
const buyAt = (account, p, dollars) => {
  const total = Math.min(dollars, account.cash), notional = total / (1 + fee);
  account.cash -= total; account.qty += notional / (p * (1 + half) * (1 + slip));
};
const sellAt = (account, p) => {
  const notional = account.qty * p * (1 - half) * (1 - slip);
  account.cash += notional - notional * fee; account.qty = 0;
};

test('one-minute delay: consecutive buys are sold and re-bought at the fill frame, sized from cash after the sells', () => {
  // Decisions at frames 0, 5, 10, 15, 20, 25. LINK falls 10% by frame 10 and 15% by frame 15 against the price ten
  // rows earlier (each clipped at 3% per horizon: a reversed forecast of +3% clears 160 bps), so decisions 10 and 15
  // buy; decision 20 does not (a fall of 2.8%, a reversed forecast of 1.4%).
  const prices = {10: 18, 11: 18.5, 12: 18.5, 13: 18.5, 14: 18.5, 15: 17, 16: 17.5, 17: 17.5, 18: 17.5, 19: 17.5, 20: 17.5};
  const {market, prepared} = delayMarket({last: 30, link: j => prices[j] ?? (j < 10 ? 20 : 19)});
  const delayed = simulate(market, prepared, SETTING, COSTS, {delayed: true});
  // By hand: buy 500 at frame 11 (18.5); at frame 16 sell (17.5) and buy half the cash then held (17.5); at frame 21
  // sell (19). Nothing is held at the close-out.
  const account = {cash: 1000, qty: 0};
  buyAt(account, 18.5, account.cash * 0.5);
  sellAt(account, 17.5); buyAt(account, 17.5, account.cash * 0.5);
  sellAt(account, 19);
  assert.equal(delayed.fills, 4);
  assert.ok(Math.abs(delayed.finalValue - account.cash) <= 1e-9 * account.cash, `${delayed.finalValue} against ${account.cash}`);
  // Sized at the decision frame instead (cash 500 there, the position still open), the answer would differ.
  const atDecision = {cash: 1000, qty: 0};
  buyAt(atDecision, 18.5, 500);
  const budget = atDecision.cash * 0.5;
  sellAt(atDecision, 17.5); buyAt(atDecision, 17.5, budget);
  sellAt(atDecision, 19);
  assert.ok(Math.abs(delayed.finalValue - atDecision.cash) > 1e-6);
  // Without the delay the same decisions trade at frames 10, 15 and 20.
  const now = simulate(market, prepared, SETTING, COSTS);
  const prompt = {cash: 1000, qty: 0};
  buyAt(prompt, 18, 500); sellAt(prompt, 17); buyAt(prompt, 17, prompt.cash * 0.5); sellAt(prompt, 17.5);
  assert.equal(now.fills, 4);
  assert.ok(Math.abs(now.finalValue - prompt.cash) <= 1e-9 * prompt.cash);
});

test('one-minute delay: a gap that makes the fill frame the next decision frame lapses the trades', () => {
  // Minutes 11 to 14 are missing, so the shared minute after decision 10 is minute 15, the next decision frame.
  // Decision 15 sees no fall (20 against 20 ten rows back), so nothing is ever traded with the delay.
  const {market, prepared} = delayMarket({last: 30, link: j => (j === 10 ? 18 : 20), skip: [11, 12, 13, 14]});
  const delayed = simulate(market, prepared, SETTING, COSTS, {delayed: true});
  assert.equal(delayed.fills, 0);
  assert.equal(delayed.finalValue, 1000);
  const now = simulate(market, prepared, SETTING, COSTS);
  assert.equal(now.fills, 2, 'without the delay decision 10 buys and decision 15 sells');
});

test('one-minute delay: a decision on the frame before the last lapses; the close-out stays on the last frame', () => {
  // A decision whose horizon passes the session end is skipped by the engine, so the frame before the last can
  // decide only across a gap: minutes 11 to 14 are missing and minute 15 is the last frame. Decision 10's target
  // (minute 15) is the session end, so it decides and buys; its fill frame is the last frame, so with the delay
  // nothing is traded.
  const {market, prepared} = delayMarket({last: 15, link: j => (j === 10 ? 18 : 20), skip: [11, 12, 13, 14]});
  assert.equal(prepared.times.length - 2, prepared.times.indexOf(prepared.scoreStart + 10 * MINUTE), 'minute 10 is the frame before the last');
  const delayed = simulate(market, prepared, SETTING, COSTS, {delayed: true});
  assert.equal(delayed.fills, 0);
  assert.equal(delayed.finalValue, 1000);
  const now = simulate(market, prepared, SETTING, COSTS);
  assert.equal(now.fills, 2, 'without the delay decision 10 buys and the close-out sells at the last frame');
});

test('one-minute delay is refused with a stop loss or with hold-through', () => {
  const {market, prepared} = delayMarket({last: 11, link: () => 20});
  assert.throws(() => simulate(market, prepared, {...SETTING, stopLossBps: 100}, COSTS, {delayed: true}), /only without hold-through and without a stop loss/);
  assert.throws(() => simulate(market, prepared, {...SETTING, holdThrough: true}, COSTS, {delayed: true}), /only without hold-through/);
});

test('one-minute delay: BTC and LINK bought at one decision share one budget sized after the sells; time in market counts from the fill', () => {
  const start = Date.parse('2026-01-21T00:00:00Z'), last = 15;
  const btcPrice = j => (j < 10 ? 50000 : j === 10 ? 45000 : 46000), linkPrice = j => (j < 10 ? 20 : j === 10 ? 18 : 18.5);
  const series = {BTC: {time: [], close: []}, LINK: {time: [], close: []}};
  for (let j = -60; j <= last; j++) {
    const t = start + j * MINUTE;
    series.BTC.time.push(t); series.BTC.close.push(btcPrice(j)); series.LINK.time.push(t); series.LINK.close.push(linkPrice(j));
  }
  const market = Object.fromEntries(Object.entries(series).map(([a, s]) => [a, {time: Float64Array.from(s.time), close: Float64Array.from(s.close)}]));
  const prepared = prepareWindow(market, {start, end: start + last * MINUTE});
  const result = simulate(market, prepared, SETTING, COSTS, {delayed: true, detail: true});
  // Decision 10 buys both; the fill frame 11 sizes one budget (0.5 x 1000) for both; the close-out sells at 15.
  const account = {cash: 1000, qty: 0};
  buyAt(account, 46000, 500);
  const btcQty = account.qty; account.qty = 0;
  buyAt(account, 18.5, 500);
  const linkQty = account.qty;
  account.qty = btcQty; sellAt(account, 46000); account.qty = linkQty; sellAt(account, 18.5);
  assert.equal(result.fills, 4);
  assert.ok(Math.abs(result.finalValue - account.cash) <= 1e-9 * account.cash, `${result.finalValue} against ${account.cash}`);
  // Held after frames 11 to 14 (the close-out frame 15 sells): 4 of 16 frames, not 5 (frame 10 is before the fill).
  assert.equal(result.exposure.BTC, 4 / 16);
  assert.equal(result.exposure.LINK, 4 / 16);
});

// Added on 2026-12-31. The five cases above keep the price flat from each fill frame on, so a delay of two minutes
// would give the same five answers. Here the frame after each fill frame has another price, and only a delay of
// exactly one frame fits.
test('one-minute delay: the fill is at the very next frame, not one later', () => {
  // The decisions of the first case: 10 and 15 buy, 20 does not. The fills are at frames 11, 16 and 21.
  const prices = {10: 18, 11: 18.5, 12: 18.6, 13: 18.6, 14: 18.6, 15: 17, 16: 17.4, 17: 17.5, 18: 17.5, 19: 17.5, 20: 17.5, 21: 19};
  const {market, prepared} = delayMarket({last: 30, link: j => prices[j] ?? (j < 10 ? 20 : 19.2)});
  const delayed = simulate(market, prepared, SETTING, COSTS, {delayed: true});
  // By hand: buy 500 at frame 11 (18.5); at frame 16 sell (17.4) and buy half the cash then held (17.4); at frame 21
  // sell (19).
  const account = {cash: 1000, qty: 0};
  buyAt(account, 18.5, account.cash * 0.5);
  sellAt(account, 17.4); buyAt(account, 17.4, account.cash * 0.5);
  sellAt(account, 19);
  assert.equal(delayed.fills, 4);
  assert.ok(Math.abs(delayed.finalValue - account.cash) <= 1e-9 * account.cash, `${delayed.finalValue} against ${account.cash}`);
  // One frame later still (18.6, 17.5 and 19.2), the answer would differ.
  const late = {cash: 1000, qty: 0};
  buyAt(late, 18.6, late.cash * 0.5);
  sellAt(late, 17.5); buyAt(late, 17.5, late.cash * 0.5);
  sellAt(late, 19.2);
  assert.ok(Math.abs(delayed.finalValue - late.cash) > 1e-6);
});
