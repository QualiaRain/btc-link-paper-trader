// Post-run diagnostics of the exploration nominee R-h5-l10-b160-s0 (research/results/exploration.json).
//
//   node research/diagnostics/run.mjs [--data .research-data] [--out research/results/diagnostics.json]
//     [--report research/DIAGNOSTICS.md] [--cross-venue research/results/cross-venue.json]
//   --out, --report and --cross-venue are read against the repository root when relative and used as given when
//   absolute; --data is read against the current directory, as research/dataset.mjs reads it.
//
// What this is: reruns of one setting on exploration data that was already seen, after the study's one look at the
// confirmation windows. They describe how the recorded number depends on the fill model, on the decision grid and
// on a few trades. They are not evidence of skill and cannot change the record's label. Simulated cash only.
//
// It reads the candle store and never fetches: like the study, it refuses a store that is not the complete
// exchange store (research/dataset.mjs storeCompleteness and receiptsFromExchange), and it has no option to run on
// anything else. Before any diagnostic it reruns the nominee with research/fastsim.mjs and requires what the record
// keeps to come back exactly: for design windows the default return r and fills (the record keeps no more there);
// for confirmation windows r, fills, the buy-and-hold return b, and the returns at feeBps 10 and feeBps 40.
// Protocol-mechanics reruns (other fees, the unreversed rule, zero-volume rows as missing) use research/fastsim.mjs
// itself; the rest use research/diagnostics/variant-sim.mjs and research/diagnostics/repricer.mjs. It writes
// diagnostics.json and renders DIAGNOSTICS.md (research/diagnostics/render.mjs); a cross-venue result
// (research/diagnostics/cross-venue.mjs) is included when one exists for the same trade set, and the comparison with
// PR #18's stress output (research/diagnostics/stress-crosscheck.mjs) when it still matches the new numbers.
import {existsSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MINUTE, ASSETS, protocolWindows, prepareWindow, assertSeries} from '../windows.mjs';
import {simulate} from '../fastsim.mjs';
import {confirmationP, mean} from '../stats.mjs';
import {DEFAULT_DIR, RESERVED_FROM, loadSeries, manifestPath, sha256Hex, storeCompleteness,
  receiptsFromExchange} from '../dataset.mjs';
import {familySettings, COSTS} from '../settings.mjs';
import {labelWithReading} from '../report.mjs';
import * as variant from './variant-sim.mjs';
import {tradeGroups, reprice, breakEven} from './repricer.mjs';
import {loadCandles} from './candles.mjs';
import {renderDiagnostics, crossVenueMatches} from './render.mjs';
import {OUT as STRESS_CHECK, stressCheckMatches} from './stress-crosscheck.mjs';

export const FORMAT = 'paper-trail-diagnostics-v1';
export const NOMINEE = 'R-h5-l10-b160-s0';
export const UNREVERSED = 'P-h5-l10-b160-s0';
const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
export const DEFAULTS = Object.freeze({data: DEFAULT_DIR, out: 'research/results/diagnostics.json',
  report: 'research/DIAGNOSTICS.md', crossVenue: 'research/results/cross-venue.json',
  record: 'research/results/exploration.json'});
// Every module that runs here, hashed into the output: the import graph of this file, read from the source files'
// relative imports (static `from '...'`, `import('...')` and `new URL('...')` of a .js or .mjs file). It is worked out,
// not written out, so that it stays the true graph when a module it reaches starts importing another one (for
// example research/dataset.mjs importing research/heldout-gate.mjs on the held-out branch).
// research/diagnostics/modules.test.mjs checks it against its own scan of the same files.
export function importGraph(entry, root = REPOSITORY) {
  const seen = new Set([entry]);
  for (const file of seen) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const [, specifier] of text.matchAll(/(?:from\s+|import\(|new URL\()'(\.{1,2}\/[^']+\.m?js)'/g))
      seen.add(join(dirname(file), specifier));
  }
  return [...seen];
}
export const MODULES = Object.freeze(importGraph('research/diagnostics/run.mjs'));
// The sweeps. Half-spread at fills in bps (3 is the protocol's default); fee per fill in bps.
export const HALF_SPREADS = Object.freeze([3, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60]);
export const PROTOCOL_FEES = Object.freeze([2, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
export const FIXED_FEES = Object.freeze([2, 10, 20, 30, 40, 50, 60, 90]);
export const RETAIL_FEE_BPS = 90;          // README: Coinbase Advanced's US entry taker fee, 0.90% per fill
export const PHASES = Object.freeze([0, 1, 2, 3, 4]);
export const EPISODE_GAP_MS = 60 * MINUTE; // a buy within 60 minutes of the previous buy of the same asset joins its episode
export const DEEP_FALL_PCT = -6;           // an episode is a deep fall when its deepest 10-observation fall is -6% or lower
export const TOP_TRADES = 10;
const INITIAL_CASH = 1000;                 // research/fastsim.mjs default initialCash; the nominee does not set it

const iso = t => new Date(t).toISOString();
const sum = xs => xs.reduce((a, b) => a + b, 0);

// The study's store rule, with no override: complete, the exchange's label, every receipt from the exchange.
export function checkStore(dir) {
  const completeness = storeCompleteness(dir), receipts = receiptsFromExchange(dir);
  const fromExchange = completeness.sourceIsExchange && receipts.elsewhere.length === 0;
  if (!completeness.complete || !fromExchange) {
    throw new Error('The diagnostics run only on the complete exchange store, as the study does (research/PROTOCOL.md, ' +
      `Data boundary). This store is not it: ${completeness.problems.length} asset-month problem(s)` +
      `${completeness.sourceIsExchange ? '' : ', a source label other than the exchange\'s'}` +
      `${receipts.elsewhere.length ? `, ${receipts.elsewhere.length} asset-month(s) with receipts from elsewhere` : ''}. ` +
      'Nothing is fetched here; there is no override.');
  }
  return {complete: true, fromExchange: true, receipts: receipts.receipts};
}

function loadMarket(dir) {
  const market = Object.fromEntries(ASSETS.map(asset => [asset, assertSeries(loadSeries(dir, asset), asset)]));
  for (const asset of ASSETS) if (market[asset].time.at(-1) > RESERVED_FROM)
    throw new Error(`${asset}: a close after ${iso(RESERVED_FROM)} is in the market; refused`);
  return market;
}

// Per-window returns of one run function over a set of windows, NaN where the window is below the coverage floor
// (validity read on the unshifted window, Reading 7) or refused for the setting, with the confirmation test.
function evaluate(windows, prepared, runOne) {
  const perWindow = [], r = [];
  for (const w of windows) {
    const p = prepared[w.index];
    if (!p.valid) { r.push(NaN); perWindow.push({index: w.index, r: null, fills: 0}); continue; }
    const run = runOne(w, p);
    const value = run.valid ? run.returnPct : NaN;
    r.push(value);
    perWindow.push({index: w.index, r: run.valid ? value : null, fills: run.valid ? run.fills : 0,
      ...(run.variant?.skippedTrades ? {skippedTrades: run.variant.skippedTrades} : {})});
  }
  return summary(r, perWindow);
}
function summary(r, perWindow) {
  const t = confirmationP(r);
  if (perWindow.every(w => w.fills === undefined))
    return {n: t.n, mean: t.mean, sd: t.sd, T: t.score, pT: t.pT, pResample: t.pResample, p: t.p, perWindow};
  return {n: t.n, mean: t.mean, sd: t.sd, T: t.score, pT: t.pT, pResample: t.pResample, p: t.p,
    fills: sum(perWindow.map(w => w.fills ?? 0)), zeroFillWindows: perWindow.filter(w => w.r !== null && w.fills === 0).map(w => w.index),
    skippedTrades: sum(perWindow.map(w => w.skippedTrades ?? 0)), perWindow};
}

// The decision frames of a window for a horizon: research/fastsim.mjs plan(): the first frame, then the first frame
// at least one horizon after the last decision; the last frame never decides.
function decisionTimes(p, horizonMs) {
  const out = [];
  let last = 0;
  for (let i = 0; i < p.shared - 1; i++) if (!out.length || p.times[i] - last >= horizonMs) { out.push(p.times[i]); last = p.times[i]; }
  return out;
}

export async function runDiagnostics(options = {}) {
  const {data = DEFAULTS.data, out = DEFAULTS.out, report = DEFAULTS.report, crossVenue = DEFAULTS.crossVenue,
    record: recordPath = DEFAULTS.record, log = () => {}} = options;
  const store = checkStore(data);
  const market = loadMarket(data), candles = loadCandles(data, market);
  const manifestSha256 = sha256Hex(readFileSync(manifestPath(data)));
  const record = JSON.parse(readFileSync(resolve(REPOSITORY, recordPath), 'utf8'));
  const nominee = record.nominees.find(n => n.id === NOMINEE);
  if (!nominee) throw new Error(`${recordPath} has no nominee ${NOMINEE}`);
  const R = familySettings('R').find(s => s.id === NOMINEE), P = familySettings('P').find(s => s.id === UNREVERSED);
  if (JSON.stringify(R) !== JSON.stringify(nominee.setting)) throw new Error('The recorded setting differs from research/settings.mjs');
  const windows = protocolWindows(), prepared = windows.map(w => prepareWindow(market, w));
  const sets = {design: windows.filter(w => w.set === 'design'), confirmation: windows.filter(w => w.set === 'confirmation')};
  log('store checked, market loaded');

  // 0. Reproduce the committed per-window numbers exactly.
  const recorded = new Map([...nominee.design.perWindow, ...nominee.confirmation.perWindow].map(w => [w.index, w]));
  let compared = 0, maxAbsDiff = 0;
  const problems = [], refused = [];
  for (const w of windows) {
    const p = prepared[w.index], rec = recorded.get(w.index);
    if (!p.valid) { if (rec && rec.r !== null) problems.push(`window ${w.index}: invalid here, recorded r ${rec.r}`); continue; }
    if (!rec) { problems.push(`window ${w.index}: valid here, absent from the record`); continue; }
    const at = simulate(market, p, R, COSTS.default);
    if (!at.valid) {
      // Refused for the setting (window 0: no warmup before the first minute of the range): recorded as r null.
      if (rec.r !== null || rec.fills !== 0) problems.push(`window ${w.index}: refused here (${at.invalidReason}), recorded r ${rec.r}`);
      refused.push({index: w.index, reason: at.invalidReason});
      continue;
    }
    const checks = [['r', at.returnPct, rec.r], ['fills', at.fills, rec.fills]];
    if (w.set === 'confirmation') {
      checks.push(['b', at.buyHoldReturnPct, rec.b], ['rFee10', simulate(market, p, R, COSTS.fee10).returnPct, rec.rFee10],
        ['rFee40', simulate(market, p, R, COSTS.fee40).returnPct, rec.rFee40]);
    }
    for (const [name, mine, theirs] of checks) {
      if (mine !== theirs) problems.push(`window ${w.index} ${name}: ${mine} here, ${theirs} recorded`);
      if (Number.isFinite(mine) && Number.isFinite(theirs)) maxAbsDiff = Math.max(maxAbsDiff, Math.abs(mine - theirs));
    }
    compared++;
  }
  if (problems.length) throw new Error(`The committed record is not reproduced exactly; no diagnostic is run. ${problems.slice(0, 5).join('; ')}`);
  const ran = set => sets[set].filter(w => prepared[w.index].valid && !refused.some(x => x.index === w.index)).length;
  // The store against the record's data: the manifest file differs between fetches (fetch times, receipts), so the
  // candle bytes are compared month by month through the SHA-256 the record keeps of each stored series.
  const storeManifest = JSON.parse(readFileSync(manifestPath(data), 'utf8'));
  let monthsCompared = 0, monthsDiffering = 0;
  for (const asset of ASSETS) for (const [month, entry] of Object.entries(record.data?.manifest?.assets?.[asset]?.months ?? {})) {
    monthsCompared++;
    const mine = storeManifest.assets[asset]?.months?.[month];
    if (!mine || mine.sha256 !== entry.sha256 || mine.rows !== entry.rows) monthsDiffering++;
  }
  const reproduction = {exact: true, windowsCompared: compared, design: ran('design'), confirmation: ran('confirmation'),
    refusedForSetting: refused, fields: ['r', 'fills', 'b (confirmation)',
      'rFee10 (confirmation)', 'rFee40 (confirmation)'], maxAbsDiff,
    recordManifestSha256: record.data?.manifestSha256 ?? null, storeManifestSha256: manifestSha256,
    sameManifest: record.data?.manifestSha256 === manifestSha256,
    candles: {monthsCompared, monthsDiffering, same: monthsCompared === 2 * 69 && monthsDiffering === 0}, recordCommit: record.code?.commit ?? null,
    label: nominee.confirmation.label, labelWithReading: labelWithReading(nominee.confirmation)};
  log('record reproduced exactly');

  const both = fn => ({confirmation: evaluate(sets.confirmation, prepared, fn), design: evaluate(sets.design, prepared, fn)});
  const committed = (setting, costs) => (w, p) => simulate(market, p, setting, costs);
  const varied = (options, setting = R, costs = COSTS.default) => (w, p) => variant.simulate(market, p, setting, costs, options);

  // 1. Baseline and the trade log (the variant with a trade log equals research/fastsim.mjs; checked per window).
  const baseline = {default: both(committed(R, COSTS.default)), fee10: both(committed(R, COSTS.fee10)),
    fee40: both(committed(R, COSTS.fee40))};
  const logs = new Map(), trades = {design: [], confirmation: []};
  // The largest |sum of a window's trade P&L - its return|, per set; the record keeps each set and all windows.
  let replayMaxDiff = 0;
  const sumMaxDiff = {confirmation: 0, design: 0};
  for (const w of windows) {
    const p = prepared[w.index];
    if (!p.valid) continue;
    const list = [], run = variant.simulate(market, p, R, COSTS.default, {trades: list});
    const plain = simulate(market, p, R, COSTS.default);
    if (!plain.valid) { if (run.valid) throw new Error(`window ${w.index}: refused by one simulator only`); continue; }
    if (run.finalValue !== plain.finalValue || run.fills !== plain.fills) throw new Error(`window ${w.index}: the trade-logged run differs`);
    const groups = tradeGroups(list, p.shared - 1), closes = [p.close.BTC, p.close.LINK];
    const replay = reprice(groups, (a, i) => closes[a][i], COSTS.default);
    replayMaxDiff = Math.max(replayMaxDiff, Math.abs(replay.finalValue - plain.finalValue));
    logs.set(w.index, {groups, list});
    const buys = list.filter(t => t.side === 'buy');
    replay.roundTrips.forEach((t, k) => {
      const asset = ASSETS[t.a], series = market[asset], decision = buys[k].decision;
      const row = p.index[asset][decision], past = row - R.lookback, entryRow = p.index[asset][t.entry], exitRow = p.index[asset][t.exit];
      trades[w.set].push({window: w.index, asset, entry: iso(p.times[t.entry]), exit: iso(p.times[t.exit]),
        entryClose: series.close[entryRow], exitClose: series.close[exitRow], spent: t.spent, proceeds: t.proceeds,
        pnlPct: 100 * (t.proceeds - t.spent) / INITIAL_CASH, fallPct: 100 * (series.close[row] / series.close[past] - 1),
        rows: {signal: [past, row], entry: entryRow, exit: exitRow}});
    });
    const net = sum(trades[w.set].filter(t => t.window === w.index).map(t => t.pnlPct));
    sumMaxDiff[w.set] = Math.max(sumMaxDiff[w.set], Math.abs(net - plain.returnPct));
  }
  log('baseline and trade log done');

  // 2. Latency.
  const latency = {
    sameFrame: baseline.default,
    delay1Close: both(varied({delayFrames: 1})),
    delay1Open: both(varied({delayFrames: 1, fillPrice: 'open', candles})),
    delay2Close: both(varied({delayFrames: 2})),
  };
  // 3. The unreversed rule (family P, same horizon, lookback, buffer and stop).
  const unreversed = {default: both(committed(P, COSTS.default))};
  // 4. Half-spread at fills, the trade set fixed (the buy test sees the protocol's 3 bps).
  const halfSpread = HALF_SPREADS.map(h => ({halfSpreadBps: h,
    ...both(varied(h === COSTS.default.halfSpreadBps ? {} : {extraHalfSpreadBps: h - COSTS.default.halfSpreadBps}))}));
  const rangeLinked = both(varied({rangeHalfSpread: {minBps: COSTS.default.halfSpreadBps}, candles}));
  log('latency and spreads done');

  // 5. Fees. Protocol mechanics: the costs object carries the fee, so the buy test re-decides.
  const protocolFees = PROTOCOL_FEES.map(f => ({feeBps: f, ...both(committed(R, {...COSTS.default, feeBps: f}))}));
  // Fixed trade set: the default-cost trades repriced (research/diagnostics/repricer.mjs).
  const repriced = (set, costs, source = logs) => {
    const r = [], perWindow = [];
    for (const w of sets[set]) {
      const p = prepared[w.index], entry = source.get(w.index);
      if (!p.valid || !entry) { r.push(NaN); perWindow.push({index: w.index, r: null, fills: 0}); continue; }
      const closes = [p.close.BTC, p.close.LINK], q = reprice(entry.groups, (a, i) => closes[a][i], costs);
      r.push(q.returnPct); perWindow.push({index: w.index, r: q.returnPct, fills: q.fills});
    }
    return summary(r, perWindow);
  };
  const fixedFees = FIXED_FEES.map(f => ({feeBps: f, confirmation: repriced('confirmation', {...COSTS.default, feeBps: f}),
    design: repriced('design', {...COSTS.default, feeBps: f})}));
  // The delay-1 trades, logged the same way, for the break-even with a one-minute delay.
  const delayLogs = new Map();
  for (const w of windows) {
    const p = prepared[w.index];
    if (!p.valid) continue;
    const list = [];
    if (!variant.simulate(market, p, R, COSTS.default, {delayFrames: 1, trades: list}).valid) continue;
    delayLogs.set(w.index, {groups: tradeGroups(list, p.shared - 1), list});
  }
  const meanAt = (set, costs, source) => repriced(set, costs, source).mean;
  const evenFor = (set, source) => ({
    feeBps: breakEven(f => meanAt(set, {...COSTS.default, feeBps: f}, source), 0, 500).value,
    halfSpreadBps: breakEven(h => meanAt(set, {...COSTS.default, halfSpreadBps: h}, source), 0, 500).value,
  });
  const fixedCheck = {repricedDefaultMaxDiff: replayMaxDiff,
    repricedHalf20VsVariant: Math.max(...repriced('confirmation', {...COSTS.default, halfSpreadBps: 20}).perWindow.map((w, k) =>
      Math.abs((w.r ?? 0) - (halfSpread.find(h => h.halfSpreadBps === 20).confirmation.perWindow[k].r ?? 0))))};
  const fees = {protocol: protocolFees, fixedTradeSet: fixedFees, retailFeeBps: RETAIL_FEE_BPS,
    retail: {confirmation: repriced('confirmation', {...COSTS.default, feeBps: RETAIL_FEE_BPS}),
      design: repriced('design', {...COSTS.default, feeBps: RETAIL_FEE_BPS})},
    breakEven: {sameFrame: {confirmation: evenFor('confirmation', logs), design: evenFor('design', logs)},
      delay1Close: {confirmation: evenFor('confirmation', delayLogs), design: evenFor('design', delayLogs)}},
    checks: fixedCheck};
  log('fees done');

  // 6. Decision-grid phase.
  const phases = PHASES.map(m => ({phaseMinutes: m, ...both(m ? varied({phaseMinutes: m}) : committed(R, COSTS.default))}));
  const phaseAverage = Object.fromEntries(Object.keys(sets).map(set => {
    const r = sets[set].map((w, k) => (prepared[w.index].valid ? mean(phases.map(ph => ph[set].perWindow[k].r ?? NaN)) : NaN));
    return [set, summary(r, sets[set].map((w, k) => ({index: w.index, r: Number.isNaN(r[k]) ? null : r[k]})))];
  }));

  // 7. Leaving windows out (confirmation). A left-out window is NaN in place, as Reading 7 treats an invalid
  // window: the windows either side of it are not an adjacent pair.
  const confR = baseline.default.confirmation.perWindow.map(w => w.r ?? NaN);
  const without = drop => confirmationP(confR.map((x, k) => (drop.includes(k) ? NaN : x)));
  const leaveOne = sets.confirmation.map((w, k) => { const t = without([k]); return {index: w.index, mean: t.mean, p: t.p}; });
  const ranked = confR.map((x, k) => [x, k]).filter(([x]) => x === x).sort((a, b) => b[0] - a[0]);
  const top2 = ranked.slice(0, 2).map(([, k]) => k), t2 = without(top2);
  const t2c = confirmationP(confR.filter((x, k) => !top2.includes(k)));   // the rest treated as consecutive windows
  const leaveOut = {leaveOne, worstMean: leaveOne.reduce((a, b) => (b.mean < a.mean ? b : a)),
    worstP: leaveOne.reduce((a, b) => (b.p > a.p ? b : a)),
    leaveTop2: {windows: top2.map(k => sets.confirmation[k].index), r: top2.map(k => confR[k]), n: t2.n, mean: t2.mean, p: t2.p,
      pT: t2.pT, pResample: t2.pResample, consecutive: {n: t2c.n, mean: t2c.mean, p: t2c.p, pT: t2c.pT, pResample: t2c.pResample}}};

  // 8. Zero-volume rows.
  const zero = {};
  for (const asset of ASSETS) {
    const c = candles[asset], s = market[asset];
    let rows = 0, flat = 0;
    for (let i = 0; i < s.time.length; i++) if (c.volume[i] === 0) {
      rows++;
      if (c.open[i] === c.high[i] && c.high[i] === c.low[i] && c.low[i] === s.close[i]) flat++;
    }
    zero[asset] = {rows, flat, ofRows: s.time.length};
  }
  const touches = list => {
    let fills = 0, signals = 0;
    for (const t of list) {
      const v = candles[t.asset].volume;
      if (v[t.rows.entry] === 0 || v[t.rows.exit] === 0) fills++;
      let any = false;
      for (let r = t.rows.signal[0]; r <= t.rows.signal[1]; r++) if (v[r] === 0) any = true;
      if (any) signals++;
    }
    return {trades: list.length, fillOnZeroVolumeRow: fills, signalSpanWithZeroVolumeRow: signals};
  };
  const dropZero = asset => {
    const keep = [];
    for (let i = 0; i < market[asset].time.length; i++) if (candles[asset].volume[i] !== 0) keep.push(i);
    return {time: Float64Array.from(keep, i => market[asset].time[i]), close: Float64Array.from(keep, i => market[asset].close[i])};
  };
  const nzMarket = {BTC: dropZero('BTC'), LINK: dropZero('LINK')}, nzPrepared = windows.map(w => prepareWindow(nzMarket, w));
  const nzEvaluate = set => evaluate(sets[set], nzPrepared, (w, p) => simulate(nzMarket, p, R, COSTS.default));
  let gridChanged = 0, baseDecisions = 0, keptDecisions = 0;
  for (const w of sets.confirmation) {
    const a = decisionTimes(prepared[w.index], R.horizonMs), b = new Set(decisionTimes(nzPrepared[w.index], R.horizonMs));
    baseDecisions += a.length; keptDecisions += a.filter(t => b.has(t)).length;
    if (a.length !== b.size || a.some(t => !b.has(t))) gridChanged++;
  }
  const zeroVolume = {rows: zero, touches: {confirmation: touches(trades.confirmation), design: touches(trades.design)},
    asMissing: {confirmation: nzEvaluate('confirmation'), design: nzEvaluate('design'),
      validWindows: {confirmation: sets.confirmation.filter(w => nzPrepared[w.index].valid).length,
        design: sets.design.filter(w => nzPrepared[w.index].valid).length},
      grid: {confirmationWindows: sets.confirmation.length, windowsWhoseGridChanged: gridChanged,
        baseDecisionMinutes: baseDecisions, keptDecisionMinutes: keptDecisions}}};
  log('phases, leave-out and zero volume done');

  // 9. Trades: asset split, concentration, episodes.
  const tradeSummary = list => {
    const net = sum(list.map(t => t.pnlPct)), sorted = [...list].sort((a, b) => b.pnlPct - a.pnlPct);
    const byAsset = Object.fromEntries(ASSETS.map(asset => {
      const mine = list.filter(t => t.asset === asset);
      return [asset, {trades: mine.length, pnlPct: sum(mine.map(t => t.pnlPct)), wins: mine.filter(t => t.pnlPct > 0).length}];
    }));
    return {trades: list.length, fills: 2 * list.length, netPct: net, wins: list.filter(t => t.pnlPct > 0).length, byAsset,
      top: {count: TOP_TRADES, pnlPct: sum(sorted.slice(0, TOP_TRADES).map(t => t.pnlPct)),
        share: sum(sorted.slice(0, TOP_TRADES).map(t => t.pnlPct)) / net},
      top1Share: sorted.length ? sorted[0].pnlPct / net : NaN, restAfterTopPct: sum(sorted.slice(TOP_TRADES).map(t => t.pnlPct))};
  };
  const episodesOf = list => {
    const eps = [], last = {};
    for (const t of [...list].sort((a, b) => Date.parse(a.entry) - Date.parse(b.entry))) {
      const at = Date.parse(t.entry), prev = last[t.asset];
      let e = prev && at - prev.at < EPISODE_GAP_MS ? prev.episode : null;
      if (!e) { e = {asset: t.asset, start: t.entry, windows: [], trades: 0, pnlPct: 0, deepestFallPct: Infinity}; eps.push(e); }
      e.trades++; e.pnlPct += t.pnlPct; e.deepestFallPct = Math.min(e.deepestFallPct, t.fallPct);
      if (!e.windows.includes(t.window)) e.windows.push(t.window);
      last[t.asset] = {at, episode: e};
    }
    const net = sum(eps.map(e => e.pnlPct)), deep = eps.filter(e => e.deepestFallPct <= DEEP_FALL_PCT);
    return {count: eps.length, positive: eps.filter(e => e.pnlPct > 0).length, windowsWithEpisodes: new Set(eps.map(e => e.windows[0])).size,
      deep: {count: deep.length, positive: deep.filter(e => e.pnlPct > 0).length, pnlPct: sum(deep.map(e => e.pnlPct)),
        share: sum(deep.map(e => e.pnlPct)) / net}, netPct: net, list: eps};
  };
  const tradesOut = Object.fromEntries(Object.keys(sets).map(set => [set, {summary: tradeSummary(trades[set]),
    episodes: episodesOf(trades[set])}]));
  const tradeSetSha256 = sha256Hex(JSON.stringify(trades.confirmation.map(t => [t.window, t.asset, t.entry, t.exit, t.spent, t.proceeds])));

  const results = {
    format: FORMAT,
    status: 'Diagnostics on exploration data already seen, run after the study. Not evidence of skill; they cannot ' +
      'change the record\'s label. Simulated cash only.',
    nominee: {id: NOMINEE, setting: R, unreversed: UNREVERSED},
    parameters: {costs: COSTS, halfSpreadsBps: HALF_SPREADS, protocolFeesBps: PROTOCOL_FEES, fixedFeesBps: FIXED_FEES,
      retailFeeBps: RETAIL_FEE_BPS, retailFeeSource: 'README.md: Coinbase Advanced\'s US entry taker fee, 0.90% per fill',
      phasesMinutes: PHASES, rangeHalfSpreadMinBps: COSTS.default.halfSpreadBps, episodeGapMinutes: EPISODE_GAP_MS / MINUTE,
      deepFallPct: DEEP_FALL_PCT, topTrades: TOP_TRADES, initialCash: INITIAL_CASH},
    data: {source: 'the complete exchange candle store (research/dataset.mjs), read-only', storeChecks: store,
      manifestSha256, rows: Object.fromEntries(ASSETS.map(a => [a, market[a].time.length])),
      firstClose: Object.fromEntries(ASSETS.map(a => [a, iso(market[a].time[0])])),
      lastClose: Object.fromEntries(ASSETS.map(a => [a, iso(market[a].time.at(-1))])),
      // A candle is stamped with its close; its bucket starts one minute earlier (research/dataset.mjs).
      firstBucketStart: Object.fromEntries(ASSETS.map(a => [a, iso(market[a].time[0] - MINUTE)])),
      lastBucketStart: Object.fromEntries(ASSETS.map(a => [a, iso(market[a].time.at(-1) - MINUTE)]))},
    code: {modules: MODULES.map(file => ({file, sha256: sha256Hex(readFileSync(join(REPOSITORY, file)))}))},
    conventions: {
      pValue: 'research/stats.mjs confirmationP (the study\'s confirmation p-value: the larger of Student\'s t and the ' +
        'studentized resample on the score T, 10,000 resamples, seed 20261118).',
      invalidWindows: 'A window below the coverage floor (read on the unshifted window) is NaN in place, as Reading 7 says.',
      tradePnl: 'A trade\'s P&L is (proceeds after the exit fee - spend including the entry fee) as a percentage of the ' +
        '1,000 starting cash, so the trades of a window add up to its return.',
      episode: `Buys of one asset each within ${EPISODE_GAP_MS / MINUTE} minutes of the previous buy of that asset form ` +
        `one episode; its depth is the lowest 10-observation fall at its buys; deep means ${DEEP_FALL_PCT}% or lower.`,
    },
    reproduction,
    baseline,
    latency,
    unreversed,
    halfSpread,
    rangeLinked,
    fees,
    phases: {byPhase: phases, average: phaseAverage},
    leaveOut,
    zeroVolume,
    trades: {...tradesOut, checks: {repricedReplayMaxDiff: replayMaxDiff,
      tradeSumVsReturnMaxDiff: {...sumMaxDiff, allWindows: Math.max(sumMaxDiff.confirmation, sumMaxDiff.design)},
      // The confirmation net over its valid windows, less the recorded mean.
      confirmationNetPerWindowVsMean: tradesOut.confirmation.summary.netPct / baseline.default.confirmation.n -
        baseline.default.confirmation.mean},
      confirmationTradeSetSha256: tradeSetSha256, list: trades},
  };
  const json = JSON.stringify(results, (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value), 1) + '\n';
  const parsed = JSON.parse(json);
  let cross = null;
  if (crossVenue && existsSync(resolve(REPOSITORY, crossVenue))) {
    const candidate = JSON.parse(readFileSync(resolve(REPOSITORY, crossVenue), 'utf8'));
    cross = crossVenueMatches(parsed, candidate) ? candidate : null;
  }
  // The comparison with PR #18's stress output is included only while it still matches these numbers.
  const stressPath = resolve(REPOSITORY, STRESS_CHECK);
  const stressCandidate = existsSync(stressPath) ? JSON.parse(readFileSync(stressPath, 'utf8')) : null;
  const stress = stressCheckMatches(parsed, stressCandidate) ? stressCandidate : null;
  const markdown = renderDiagnostics(parsed, cross, stress);
  if (out) writeFileSync(resolve(REPOSITORY, out), json);
  if (report) writeFileSync(resolve(REPOSITORY, report), markdown);
  return {results: parsed, markdown, crossVenueIncluded: cross !== null, stressCheckIncluded: stress !== null};
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], value = argv[i + 1];
    const key = {'--data': 'data', '--out': 'out', '--report': 'report', '--cross-venue': 'crossVenue'}[flag];
    if (!key || value === undefined) throw new Error(`Unknown or incomplete option: ${flag}`);
    options[key] = value; i++;
  }
  return options;
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  const options = parseArgs(process.argv.slice(2));
  const done = await runDiagnostics({...options, log: line => console.log(line)});
  console.log(`wrote ${options.out ?? DEFAULTS.out} and ${options.report ?? DEFAULTS.report}` +
    `${done.crossVenueIncluded ? ' (with the cross-venue section)' : ' (cross-venue section: not run)'}`);
  console.log(`reproduction exact: ${done.results.reproduction.exact}, confirmation mean ${done.results.baseline.default.confirmation.mean}`);
}
