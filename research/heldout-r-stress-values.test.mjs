// Tests for research/heldout-r-stress-values.mjs on synthetic data only, with a scaled-down copy of the protocol's
// windows, and a check that research/HOLDOUT_R_AMENDMENTS_PROPOSED.md quotes the script's committed output. No candle
// store is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from './fastsim.mjs';
import {EPISODE_GAP_MS, HALF_SPREADS, OUT_FILE, SETTING_ID, breakEven, episodes, stressValues} from './heldout-r-stress-values.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {confirmationP} from './stats.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {DAY, PROTOCOL, prepareWindow, protocolWindows} from './windows.mjs';

const SMALL = Object.freeze({...PROTOCOL, windowDays: 2, windowCount: 6, designCount: 2, minValidDesignWindows: 1,
  minValidConfirmationWindows: 2});
const market = syntheticMarket({seed: 11, start: PROTOCOL.from - DAY, minutes: 14 * 1440,
  BTC: {missing: 0, gapRate: 0, longGapRate: 0, volatility: 0.004}, LINK: {missing: 0, gapRate: 0, longGapRate: 0, volatility: 0.006}});
// Made-up open, high and low around each close.
const extras = Object.fromEntries(['BTC', 'LINK'].map(asset => {
  const close = market[asset].close;
  return [asset, {open: close.map((c, i) => (i ? close[i - 1] : c)), high: close.map(c => c * 1.002), low: close.map(c => c * 0.998)}];
}));
const setting = familySettings('R').find(s => s.id === SETTING_ID);
const values = stressValues(market, extras, SMALL);

test('the base run is the exploration simulator\'s, and its round trips add up to each window\'s return', () => {
  const windows = protocolWindows(SMALL).filter(w => w.set === 'confirmation');
  assert.deepEqual(values.windows, {first: 2, last: 5, count: 4, valid: 4});
  values.perWindow.forEach((row, k) => assert.equal(row.r, simulate(market, prepareWindow(market, windows[k], SMALL), setting, COSTS.default).returnPct));
  assert.equal(values.base.mean, confirmationP(Float64Array.from(values.perWindow.map(row => row.r))).mean);
  assert.equal(values.stressDefaultMatchesBase.maxAbsoluteDifference, 0);
  assert.ok(values.base.fills > 0);
  assert.equal(values.roundTrips.count * 2, values.base.fills);
  assert.ok(values.roundTrips.maxGapToWindowReturn < 1e-9);
});

test('fill stress: 3 bps is the base, wider spreads and higher fees cost more on the same fills', () => {
  assert.deepEqual(values.halfSpread.map(row => row.bps), [...HALF_SPREADS]);
  assert.equal(values.halfSpread[0].mean, values.base.mean);
  for (let k = 1; k < values.halfSpread.length; k++) assert.ok(values.halfSpread[k].mean < values.halfSpread[k - 1].mean);
  assert.ok(values.halfSpread.every(row => row.fills === values.base.fills));
  assert.ok(values.fixedFee[1].mean < values.fixedFee[0].mean);
  assert.equal(values.rangeLinked.fills, values.base.fills);
  // The rule rerun at a fee: the fee changes which trades are taken.
  assert.equal(values.ruleFee[0].mean, confirmationP(Float64Array.from(protocolWindows(SMALL).filter(w => w.set === 'confirmation')
    .map(w => simulate(market, prepareWindow(market, w, SMALL), setting, {feeBps: 40, slippageBps: 2, halfSpreadBps: 3}).returnPct))).mean);
});

test('the break-even search and the episode grouping', () => {
  assert.ok(Math.abs(breakEven(fee => 10 - fee / 4) - 40) < 1e-9);
  assert.equal(breakEven(() => -1), null);
  const at = minutes => Date.UTC(2024, 0, 1) + minutes * 60000;
  const trips = [{asset: 'LINK', entry: at(0), netPct: 1, fallPct: -3}, {asset: 'LINK', entry: at(59), netPct: -0.5, fallPct: -7},
    {asset: 'BTC', entry: at(30), netPct: 0.2, fallPct: -2}, {asset: 'LINK', entry: at(59 + 60), netPct: 0.1, fallPct: -1}];
  assert.equal(EPISODE_GAP_MS, 3600000);
  assert.deepEqual(episodes(trips).map(e => [e.asset, e.trips, e.netPct, e.deepestFallPct]),
    [['LINK', 2, 0.5, -7], ['BTC', 1, 0.2, -2], ['LINK', 1, 0.1, -1]]);
});

test('the Measured stress values in the proposal are the committed output of this script', () => {
  const root = new URL('..', import.meta.url);
  const v = JSON.parse(readFileSync(new URL(OUT_FILE, root), 'utf8'));
  const text = readFileSync(new URL('research/HOLDOUT_R_AMENDMENTS_PROPOSED.md', root), 'utf8');
  const signed = x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(3)}%`;
  const p = x => (x < 0.1 || x > 0.99 ? x.toFixed(4) : x.toFixed(3));
  const has = fragment => assert.ok(text.includes(fragment), fragment);
  assert.deepEqual(v.reproducesExploration, {windowsCompared: 24, maxAbsoluteDifference: 0});
  assert.deepEqual(v.stressDefaultMatchesBase, {maxAbsoluteDifference: 0});
  assert.deepEqual(v.windows, {first: 50, last: 73, count: 24, valid: 24});
  assert.deepEqual(v.data.candleFilesMatchingExploration, {months: 138, matching: 138});
  has(`| One-minute delay (close of the next shared frame) | ${signed(v.delay.oneFrame.mean)} | ${p(v.delay.oneFrame.p)} |`);
  has(`| Fill at the next minute's open | ${signed(v.delay.nextOpen.mean)} | ${p(v.delay.nextOpen.p)} |`);
  has(`| Two-minute delay | ${signed(v.delay.twoFrames.mean)} | ${p(v.delay.twoFrames.p)} |`);
  const h20 = v.halfSpread.find(row => row.bps === 20);
  has(`| Same trades, fills at a 20 bps half-spread | ${signed(h20.mean)} | ${p(h20.p)} |`);
  has(`| Delay, then the same trades filled at a 20 bps half-spread | ${signed(v.delay.oneFrameFills20.mean)} | ${p(v.delay.oneFrameFills20.p)} |`);
  has(`| Delay, with the rule deciding at a 20 bps half-spread (${v.delay.oneFrameCosts20.fills} fills) | ${signed(v.delay.oneFrameCosts20.mean)} | ${p(v.delay.oneFrameCosts20.p)} |`);
  const zero = v.ruleFee.filter(row => row.fills === 0).map(row => row.bps);
  assert.deepEqual(zero, [70, 80, 90]);
  has(`fees of ${zero[0]} bps and more give no fills at all`);
  has(`| Fee per fill at which the mean reaches zero | about ${Math.round(v.fixedFeeBreakEvenBps)} bps |`);
  for (const row of v.fixedFee) has(`| ${row.bps} bps per fill | ${signed(row.mean)} per window (p ${p(row.p)}) |`);
  has(`| Half-spread ${v.halfSpread.map(r => r.bps).join(' / ')} bps | ${v.halfSpread.map(r => signed(r.mean).replace('%', '')).join(' / ')}% (p ${v.halfSpread.map(r => p(r.p)).join(' / ')}) |`);
  has(`| Half-spread = half the minute's high-low range, at least 3 bps | ${signed(v.rangeLinked.mean)} (p ${p(v.rangeLinked.p)}) |`);
  has(`${v.roundTrips.count} round trips: ${v.roundTrips.byAsset.LINK} LINK, ${v.roundTrips.byAsset.BTC} BTC`);
  has(`| ${v.episodes.positive} of ${v.episodes.count} episodes positive |`);
  has(`| Falls of 6% or more: ${v.episodes.deep.count} episodes, ${Math.round(100 * v.episodes.deep.shareOfNet)}% of the net |`);
  has(`| Top ${v.topTrades.count} trades: ${Math.round(100 * v.topTrades.shareOfNet)}% of the net |`);
  // The same values where the closing section quotes them.
  has(`All ${v.data.candleFilesMatchingExploration.matching} candle files match`);
  has(`The mean stays positive with a one-minute delay: ${signed(v.delay.oneFrame.mean)}, p ${p(v.delay.oneFrame.p)}`);
  has(`break even near ${Math.round(v.fixedFeeBreakEvenBps)} bps per fill, and lose ${signed(-v.fixedFee[1].mean).slice(1)} per window at 90 bps`);
  has(`with a range-linked half-spread they lose ${signed(-v.rangeLinked.mean).slice(1)}`);
  has(`The top ${v.topTrades.count} of ${v.roundTrips.count} round trips make ${Math.round(100 * v.topTrades.shareOfNet)}% of the net`);
  // A7 quotes two values in full, beside PR #17's.
  has(`${v.fixedFeeBreakEvenBps} bps in\n  \`stress-values.json\``);
  has(`${v.episodes.deep.shareOfNet} in \`stress-values.json\``);
});
