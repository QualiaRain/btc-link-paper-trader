#!/usr/bin/env node
// Fill-stress and concentration values for the proposal in research/HOLDOUT_R_AMENDMENTS_PROPOSED.md: setting
// R-h5-l10-b160-s0 on the exploration's confirmation windows (50 to 73) with
//   - trades made one or two shared frames late, or at the next minute's open (delay);
//   - the same trades filled at a fixed half-spread of 3 to 40 bps, or at half the minute's high-low range;
//   - the same trades charged 40 or 90 bps per fill, and the fee per fill at which their mean reaches zero;
//   - the rule rerun at fees of 40 to 90 bps (the fee then changes which trades are taken);
//   - its round trips grouped into episodes, and the share of the net from the largest trades.
// Simulator: research/fastsim-stress.mjs (research/fastsim.mjs with opt-in fill options). Reads the exploration
// candle store only (bucket starts before 2025-09-30, through research/dataset.mjs); nothing held out. Diagnostics on
// seen data: they say how much the exploration's result depends on its fill model, not whether the rule works.
// node: built-ins only.
//
//   node research/heldout-r-stress-values.mjs --data <exploration store> [--write]
//
// --write puts the result in research/results/holdout-r-stress-values.json.
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {DEFAULT_DIR, MINUTE as STORE_MINUTE, ROW_BYTES, assertBucketAllowed, loadSeries, manifestPath, monthPaths,
  readManifest, sha256Hex, storeCompleteness} from './dataset.mjs';
import {simulate} from './fastsim.mjs';
import {simulate as stressed} from './fastsim-stress.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {confirmationP, mean} from './stats.mjs';
import {ASSETS, PROTOCOL, prepareWindow, protocolWindows} from './windows.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const OUT_FILE = 'research/results/holdout-r-stress-values.json';
export const EXPLORATION_FILE = 'research/results/exploration.json';
export const SETTING_ID = 'R-h5-l10-b160-s0';
export const HALF_SPREADS = Object.freeze([3, 10, 20, 30, 40]);
export const FIXED_FEES = Object.freeze([40, 90]);
export const RULE_FEES = Object.freeze([40, 50, 60, 70, 80, 90]);
export const EPISODE_GAP_MS = 60 * 60000;     // a buy within 60 minutes of the asset's previous buy joins its episode
export const DEEP_FALL_PCT = -6;              // an episode whose deepest entry fall is 6% or more
export const TOP_TRADES = 10;
const BPS = 1e-4;

const setting = familySettings('R').find(s => s.id === SETTING_ID);
if (!setting) throw new Error(`${SETTING_ID} is not a setting of research/settings.mjs`);
const costsWith = (feeBps, halfSpreadBps) => ({feeBps, slippageBps: COSTS.default.slippageBps, halfSpreadBps});
const summary = xs => { const {n, mean: m, p} = confirmationP(Float64Array.from(xs)); return {n, mean: m, p}; };

// Open, high and low of one asset, row for row with loadSeries (which verifies every month and keeps time and close
// only). Each month's bytes are checked against the manifest, and every bucket against the exploration bounds.
export function loadExtras(dir, asset, series) {
  const manifest = readManifest(dir);
  const months = Object.entries(manifest.assets[asset].months).filter(([, e]) => e.complete === true).sort(([a], [b]) => (a < b ? -1 : 1));
  const open = new Float64Array(series.time.length), high = new Float64Array(series.time.length), low = new Float64Array(series.time.length);
  let row = 0;
  for (const [month, entry] of months) {
    const bytes = readFileSync(monthPaths(dir, asset, month).candles);
    if (sha256Hex(bytes) !== entry.sha256) throw new Error(`${asset} ${month}: candle file SHA-256 disagrees with the manifest`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let r = 0; r < bytes.length / ROW_BYTES; r++, row++) {
      const at = r * ROW_BYTES, time = view.getFloat64(at, true);
      assertBucketAllowed(time - STORE_MINUTE, `${asset} ${month} row ${r}`);
      if (time !== series.time[row] || view.getFloat64(at + 32, true) !== series.close[row]) throw new Error(`${asset}: rows do not line up at ${row}`);
      low[row] = view.getFloat64(at + 8, true); high[row] = view.getFloat64(at + 16, true); open[row] = view.getFloat64(at + 24, true);
    }
  }
  if (row !== series.time.length) throw new Error(`${asset}: ${row} rows read, the series has ${series.time.length}`);
  return {open, high, low};
}

// Fill-price functions for research/fastsim-stress.mjs on one prepared window (a: 0 BTC, 1 LINK; i: shared frame).
const atClose = (prepared, half) => (a, i, side) => prepared.close[ASSETS[a]][i] * (side === 'buy' ? 1 + half(a, i) : 1 - half(a, i));
const fixedHalf = bps => () => bps * BPS;
// Half the minute's high-low range, as a share of its close, and never below the default 3 bps.
const rangeHalf = (market, extras, prepared) => (a, i) => {
  const asset = ASSETS[a], row = prepared.index[asset][i];
  return Math.max(COSTS.default.halfSpreadBps * BPS, (extras[asset].high[row] - extras[asset].low[row]) / (2 * market[asset].close[row]));
};
// The next minute's open at the default half-spread; the completion frame still closes at its close.
const atOpen = (extras, prepared) => (a, i, side) => {
  const asset = ASSETS[a], half = COSTS.default.halfSpreadBps * BPS;
  const price = i === prepared.shared - 1 ? prepared.close[asset][i] : extras[asset].open[prepared.index[asset][i]];
  return price * (side === 'buy' ? 1 + half : 1 - half);
};

// The base run's round trips: entry and exit frame, the fall over the lookback at entry, and the net as a percent of
// the starting cash (the round trips of a window add up to its return).
function roundTrips(market, prepared, window) {
  const trades = [], open = [null, null], run = stressed(market, prepared, setting, COSTS.default, {stress: {trades}});
  const initial = setting.initialCash ?? 1000, out = [];
  for (const t of trades) {
    if (t.side === 'buy') { open[t.a] = t; continue; }
    const buy = open[t.a], asset = ASSETS[t.a], row = prepared.index[asset][buy.i], close = market[asset].close;
    open[t.a] = null;
    out.push({window: window.index, asset, entry: prepared.times[buy.i], exit: prepared.times[t.i],
      fallPct: 100 * (close[row] / close[row - setting.lookback] - 1), netPct: 100 * (t.proceeds - buy.total) / initial});
  }
  if (open[0] || open[1]) throw new Error(`window ${window.index}: a position is still open at the end`);
  return {run, trips: out};
}

// Same-asset buys within EPISODE_GAP_MS of the asset's previous buy form one episode.
export function episodes(trips) {
  const list = [], last = {};
  for (const trip of [...trips].sort((x, y) => x.entry - y.entry)) {
    const previous = last[trip.asset];
    const episode = previous && trip.entry - previous.at < EPISODE_GAP_MS ? previous.episode
      : (list.push({asset: trip.asset, start: trip.entry, trips: 0, netPct: 0, deepestFallPct: Infinity}), list.at(-1));
    episode.trips++; episode.netPct += trip.netPct; episode.deepestFallPct = Math.min(episode.deepestFallPct, trip.fallPct);
    last[trip.asset] = {at: trip.entry, episode};
  }
  return list;
}

// Bisection for the fee per fill at which the mean of `meanAt(fee)` reaches zero (meanAt decreasing).
export function breakEven(meanAt, low = 0, high = 200, steps = 40) {
  if (!(meanAt(low) > 0) || !(meanAt(high) < 0)) return null;
  for (let k = 0; k < steps; k++) { const mid = (low + high) / 2; if (meanAt(mid) > 0) low = mid; else high = mid; }
  return (low + high) / 2;
}

// Every value, on a market of {BTC, LINK} series, their open/high/low, and a protocol's confirmation windows. A
// window's validity is the exploration's: coverage, then the setting's own refusal at default costs.
export function stressValues(market, extras, protocol = PROTOCOL) {
  const windows = protocolWindows(protocol).filter(w => w.set === 'confirmation');
  const prepared = windows.map(w => prepareWindow(market, w, protocol));
  const valid = windows.map((w, k) => prepared[k].valid && simulate(market, prepared[k], setting, COSTS.default).valid);
  const series = run => windows.map((w, k) => {
    if (!valid[k]) return {r: NaN, fills: 0, skipped: 0};
    const result = run(prepared[k], w);
    return {r: result.returnPct, fills: result.fills, skipped: result.skippedFills ?? 0};
  });
  const describe = rows => ({...summary(rows.map(x => x.r)), fills: rows.reduce((s, x) => s + x.fills, 0),
    windowsWithoutFills: windows.filter((w, k) => valid[k] && rows[k].fills === 0).length,
    skippedDecisions: rows.reduce((s, x) => s + x.skipped, 0)});
  const variant = (stress, costs = COSTS.default) => (p => stressed(market, p, setting, costs, {stress}));

  const base = series(p => simulate(market, p, setting, COSTS.default));
  const plain = series(variant({}));
  const sameAsBase = Math.max(0, ...base.map((x, k) => (valid[k] ? Math.abs(x.r - plain[k].r) : 0)));

  const delay = {
    oneFrame: describe(series(variant({delay: 1}))),
    nextOpen: describe(series(p => stressed(market, p, setting, COSTS.default, {stress: {delay: 1, price: atOpen(extras, p)}}))),
    twoFrames: describe(series(variant({delay: 2}))),
    oneFrameFills20: describe(series(p => stressed(market, p, setting, COSTS.default, {stress: {delay: 1, price: atClose(p, fixedHalf(20))}}))),
    oneFrameCosts20: describe(series(variant({delay: 1}, costsWith(COSTS.default.feeBps, 20)))),
  };
  const halfSpread = HALF_SPREADS.map(bps => ({bps, ...describe(series(p => stressed(market, p, setting, COSTS.default,
    {stress: {price: atClose(p, fixedHalf(bps))}})))}));
  const rangeLinked = describe(series(p => stressed(market, p, setting, COSTS.default, {stress: {price: atClose(p, rangeHalf(market, extras, p))}})));
  const fixedFee = FIXED_FEES.map(bps => ({bps, ...describe(series(variant({feeBps: bps})))}));
  const meanAtFee = bps => mean(series(variant({feeBps: bps})).filter((x, k) => valid[k]).map(x => x.r));
  const ruleFee = RULE_FEES.map(bps => ({bps, ...describe(series(p => simulate(market, p, setting, costsWith(bps, COSTS.default.halfSpreadBps))))}));

  const trips = [];
  let tripSumGap = 0;
  windows.forEach((w, k) => {
    if (!valid[k]) return;
    const {run, trips: own} = roundTrips(market, prepared[k], w);
    tripSumGap = Math.max(tripSumGap, Math.abs(own.reduce((s, t) => s + t.netPct, 0) - run.returnPct));
    trips.push(...own);
  });
  const net = trips.reduce((s, t) => s + t.netPct, 0), groups = episodes(trips), deep = groups.filter(e => e.deepestFallPct <= DEEP_FALL_PCT);
  const top = [...trips].sort((x, y) => y.netPct - x.netPct).slice(0, TOP_TRADES);
  return {setting: SETTING_ID, windows: {first: windows[0].index, last: windows.at(-1).index, count: windows.length,
      valid: valid.filter(Boolean).length}, costs: COSTS.default,
    base: describe(base), stressDefaultMatchesBase: {maxAbsoluteDifference: sameAsBase},
    delay, halfSpread, rangeLinked, fixedFee,
    fixedFeeBreakEvenBps: breakEven(meanAtFee), ruleFee,
    roundTrips: {count: trips.length, byAsset: Object.fromEntries(ASSETS.map(a => [a, trips.filter(t => t.asset === a).length])),
      netPct: net, maxGapToWindowReturn: tripSumGap},
    topTrades: {count: TOP_TRADES, netPct: top.reduce((s, t) => s + t.netPct, 0), shareOfNet: top.reduce((s, t) => s + t.netPct, 0) / net},
    episodes: {rule: `same asset, each buy within ${EPISODE_GAP_MS / 60000} minutes of that asset's previous buy`,
      count: groups.length, positive: groups.filter(e => e.netPct > 0).length,
      deep: {fallPctAtMost: DEEP_FALL_PCT, count: deep.length, netPct: deep.reduce((s, e) => s + e.netPct, 0),
        shareOfNet: deep.reduce((s, e) => s + e.netPct, 0) / net},
      list: groups.map(e => ({...e, start: new Date(e.start).toISOString()}))},
    perWindow: windows.map((w, k) => ({index: w.index, valid: valid[k], r: base[k].r, fills: base[k].fills}))};
}

// The base returns and the fee 10 and fee 40 reruns against what the exploration recorded for the nominee.
export function reproduction(values, market, exploration, protocol = PROTOCOL) {
  const recorded = exploration.nominees.find(n => n.id === SETTING_ID).confirmation.perWindow;
  const windows = new Map(protocolWindows(protocol).map(w => [w.index, w]));
  let max = 0;
  for (const row of recorded) {
    const ours = values.perWindow.find(x => x.index === row.index), p = prepareWindow(market, windows.get(row.index), protocol);
    max = Math.max(max, Math.abs(ours.r - row.r),
      Math.abs(simulate(market, p, setting, COSTS.fee10).returnPct - row.rFee10), Math.abs(simulate(market, p, setting, COSTS.fee40).returnPct - row.rFee40));
  }
  return {windowsCompared: recorded.length, maxAbsoluteDifference: max};
}

// How many of the store's candle files are byte for byte those the exploration recorded (its manifest's sha256).
export function candleFilesMatch(dir, exploration) {
  const ours = readManifest(dir), theirs = exploration.data?.manifest;
  let months = 0, matching = 0;
  for (const asset of ASSETS) for (const [month, entry] of Object.entries(ours.assets[asset].months)) {
    months++;
    if (theirs?.assets?.[asset]?.months?.[month]?.sha256 === entry.sha256) matching++;
  }
  return {months, matching};
}

const replacer = (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value);

export function main(argv) {
  const {values: args} = parseArgs({args: argv, strict: true, options: {data: {type: 'string'}, write: {type: 'boolean'}}});
  const dir = args.data ?? DEFAULT_DIR, store = storeCompleteness(dir);
  if (!store.complete || !store.sourceIsExchange) throw new Error(`${dir} is not the complete exploration store from the exchange`);
  const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dir, asset)]));
  const extras = Object.fromEntries(ASSETS.map(asset => [asset, loadExtras(dir, asset, market[asset])]));
  const values = stressValues(market, extras);
  const exploration = JSON.parse(readFileSync(join(REPOSITORY, EXPLORATION_FILE), 'utf8'));
  const record = {format: 'paper-trail-holdout-r-stress-values-v1', script: 'research/heldout-r-stress-values.mjs',
    simulator: 'research/fastsim-stress.mjs (research/fastsim.mjs with opt-in fill options)',
    data: {manifestSha256: sha256Hex(readFileSync(manifestPath(dir))), complete: store.complete, source: store.source,
      explorationManifestSha256: exploration.data?.manifestSha256 ?? null,
      // The manifest also records each month's receipts and fetch time, so a fresh fetch of the same candles has
      // another manifest hash. This counts the candle files themselves.
      candleFilesMatchingExploration: candleFilesMatch(dir, exploration)},
    reproducesExploration: reproduction(values, market, exploration), ...values};
  const text = JSON.stringify(record, replacer, 2) + '\n';
  if (args.write) writeFileSync(join(REPOSITORY, OUT_FILE), text);
  process.stdout.write(text);
  return record;
}

let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(`heldout-r-stress-values: ${error.message}`); process.exitCode = 1; }
}
