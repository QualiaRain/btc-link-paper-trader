// Tests for research/fastsim-stress.mjs on synthetic data only. Without a stress option it must give exactly what
// research/fastsim.mjs gives; with one, it must change only what the option names. No candle store is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from './fastsim.mjs';
import {PATCHES, patchedSource, simulate as stressed} from './fastsim-stress.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {DAY, PROTOCOL, prepareWindow, protocolWindows} from './windows.mjs';

const SMALL = Object.freeze({...PROTOCOL, windowDays: 2, windowCount: 4, designCount: 2, minValidDesignWindows: 1,
  minValidConfirmationWindows: 1});
const market = syntheticMarket({seed: 23, start: PROTOCOL.from - DAY, minutes: 10 * 1440,
  BTC: {missing: 0.01, gapRate: 0, longGapRate: 0, volatility: 0.004}, LINK: {missing: 0.02, gapRate: 0, longGapRate: 0, volatility: 0.006}});
const windows = protocolWindows(SMALL).map(w => prepareWindow(market, w, SMALL)).filter(p => p.valid);
const pick = (family, every) => familySettings(family).filter((s, i) => i % every === 0);
const settings = [...pick('P', 37), ...pick('H', 41), ...pick('R', 29), ...pick('X', 43), ...pick('L', 31),
  familySettings('R').find(s => s.id === 'R-h5-l10-b160-s0')];
const nominee = settings.at(-1);

test('without a stress option the patched simulator is research/fastsim.mjs, result for result', () => {
  assert.ok(windows.length >= 2 && settings.length > 40);
  for (const p of windows) for (const s of settings) for (const costs of Object.values(COSTS)) {
    assert.deepEqual(stressed(market, p, s, costs), simulate(market, p, s, costs), `${s.id}`);
    assert.deepEqual(stressed(market, p, s, costs, {detail: true}), simulate(market, p, s, costs, {detail: true}), `${s.id} detail`);
  }
});

test('every patch matches research/fastsim.mjs exactly once, or the import fails', () => {
  const source = readFileSync(new URL('./fastsim.mjs', import.meta.url), 'utf8');
  assert.ok(PATCHES.length >= 8);
  assert.doesNotThrow(() => patchedSource(source));
  for (const [from] of PATCHES) {
    assert.throws(() => patchedSource(source.replace(from, '')), /found 0/);
    assert.throws(() => patchedSource(source.replace(from, from + from)), /found 2/);
  }
});

test('stress options that restate the defaults change nothing; each real option changes only fills', () => {
  const half = COSTS.default.halfSpreadBps / 10000, close = p => (a, i, side) => p.close[a ? 'LINK' : 'BTC'][i] * (side === 'buy' ? 1 + half : 1 - half);
  for (const p of windows) {
    const base = simulate(market, p, nominee, COSTS.default);
    for (const stress of [{}, {delay: 0}, {feeBps: COSTS.default.feeBps}, {price: close(p)}, {trades: []}]) {
      const {skippedFills, ...rest} = stressed(market, p, nominee, COSTS.default, {stress});
      assert.equal(skippedFills, 0);
      assert.deepEqual(rest, base);
    }
    // A wider fill, a higher fee per fill: the same fills, a lower return.
    for (const stress of [{feeBps: 40}, {price: (a, i, side) => close(p)(a, i, side) * (side === 'buy' ? 1.002 : 0.998)}]) {
      const run = stressed(market, p, nominee, COSTS.default, {stress});
      assert.equal(run.fills, base.fills);
      if (base.fills) assert.ok(run.returnPct < base.returnPct);
    }
  }
});

test('a delay moves every decision trade by that many frames, and the completion frame still closes', () => {
  let compared = 0;
  for (const p of windows) {
    const now = [], late = [];
    stressed(market, p, nominee, COSTS.default, {stress: {trades: now}});
    const run = stressed(market, p, nominee, COSTS.default, {stress: {delay: 1, trades: late}});
    const last = p.shared - 1, decided = now.filter(t => t.i !== last), closing = late.filter(t => t.i === last);
    // With the five-minute grid every delayed frame is before the next decision and the last frame here.
    assert.equal(run.skippedFills, 0);
    assert.deepEqual(late.filter(t => t.i !== last).map(t => [t.side, t.a, t.i]), decided.map(t => [t.side, t.a, t.i + 1]));
    assert.ok(closing.every(t => t.side === 'sell'));
    compared += decided.length;
  }
  assert.ok(compared > 0);
});

test('hold-through, a stop loss, a detail run and a bad delay are refused', () => {
  const p = windows[0], hold = familySettings('H')[0], stop = familySettings('R').find(s => s.stopLossBps > 0);
  assert.throws(() => stressed(market, p, hold, COSTS.default, {stress: {delay: 1}}), /no hold-through, stop loss or detail/);
  assert.throws(() => stressed(market, p, stop, COSTS.default, {stress: {feeBps: 9}}), /no hold-through, stop loss or detail/);
  assert.throws(() => stressed(market, p, nominee, COSTS.default, {detail: true, stress: {}}), /no hold-through, stop loss or detail/);
  assert.throws(() => stressed(market, p, nominee, COSTS.default, {stress: {delay: 0.5}}), /whole number/);
  // A refusal leaves no stress behind for the next call.
  assert.deepEqual(stressed(market, p, nominee, COSTS.default), simulate(market, p, nominee, COSTS.default));
});
