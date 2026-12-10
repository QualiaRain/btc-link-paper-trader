// Tests for the held-out contract's code: research/heldout-run.mjs, research/fetch-heldout.mjs, the one-minute-delay
// variant of research/fastsim.mjs, and the held-out range of research/dataset.mjs and research/fetch-candles.mjs.
// Nothing here reaches the network and no market data is read: every market is synthetic, every store is written by
// the fetcher's own code answered by a stub (research/test-store.mjs), and every repository is a temporary git
// checkout holding copies of the contract and the exploration record.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {EXPLORATION, HELDOUT, MINUTE, RESERVED_FROM, SOURCE, bucketAllowed, loadSeries, rangeMonths, readManifest,
  storeCompleteness} from './dataset.mjs';
import {fetchCandles, fetchRange} from './fetch-candles.mjs';
import {fetchHeldout} from './fetch-heldout.mjs';
import {simulate} from './fastsim.mjs';
import {confirmationP} from './stats.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {writeTestStore} from './test-store.mjs';
import {prepareWindow} from './windows.mjs';
import {BAR, FILES, MIN_VALID_WINDOWS, PUBLICATION_LINE, RUN_BY_LINE, WINDOWS, evaluate, heldoutWindows, labelOf, pinnedFence,
  preflight, readingOf, runHeldout, savedPublication, settingProblems, stageARecord} from './heldout-run.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CONTRACT = fs.readFileSync(path.join(ROOT, FILES.contract), 'utf8');
const EXPLORATION_RECORD = fs.readFileSync(path.join(ROOT, FILES.exploration), 'utf8');
const SETTING = {horizonMs: 300000, lookback: 10, bufferBps: 160, stopLossBps: 0, holdThrough: false, reversal: true, btcLed: false,
  allocationFraction: 0.5, initialCash: 1000};
const COSTS = {feeBps: 2, slippageBps: 2, halfSpreadBps: 3};
const DAY = 86400000, iso = t => new Date(t).toISOString();
const sha = text => createHash('sha256').update(text).digest('hex');

function tmp(t, prefix = 'heldout-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
}

// ---------------------------------------------------------------------------------------------------------------
// The pinned setting, the contract's text, the windows.

test('the pinned fence holds the nominee exactly, and its hash recomputes to the pinned value', () => {
  const fence = pinnedFence(CONTRACT);
  // Recomputed another way: the text between the fence lines, by regular expression, hashed as UTF-8.
  const bytes = /```json\n([\s\S]*?\n)```/.exec(CONTRACT)[1];
  assert.equal(fence.bytes, bytes);
  assert.equal(fence.sha256, sha(Buffer.from(bytes, 'utf8')));
  // Pinned: changing the fence changes this, and the Stage A record must then be written for the new bytes.
  assert.equal(fence.sha256, '8412f83878d3031b8aa28e0d689aa617ecc441fc2e693af42f4018b362fb7284');
  assert.deepEqual(fence.value, {setting: SETTING, costs: COSTS});
  assert.deepEqual(settingProblems(fence.value, JSON.parse(EXPLORATION_RECORD)), []);
});

test('a fence that differs from the nominee or from COSTS.default is reported, field by field', () => {
  const exploration = JSON.parse(EXPLORATION_RECORD);
  assert.match(settingProblems({setting: {...SETTING, bufferBps: 80}, costs: COSTS}, exploration).join(), /setting.bufferBps is 80, the nominee's is 160/);
  assert.match(settingProblems({setting: {...SETTING, reversal: false}, costs: COSTS}, exploration).join(), /setting.reversal/);
  assert.match(settingProblems({setting: {...SETTING, allocationFraction: 0.4}, costs: COSTS}, exploration).join(), /allocationFraction/);
  assert.match(settingProblems({setting: {...SETTING, spanMs: 1}, costs: COSTS}, exploration).join(), /setting.spanMs is 1/);
  assert.match(settingProblems({setting: SETTING, costs: {...COSTS, feeBps: 10}}, exploration).join(), /costs.feeBps is 10/);
  assert.match(settingProblems({setting: SETTING, costs: COSTS}, {nominees: []}).join(), /has no nominee/);
});

test('the Stage A record is empty in the draft and is read field by field once filled', () => {
  assert.equal(stageARecord(CONTRACT).filled, false);
  const filled = fillRecord(CONTRACT, 'a'.repeat(40), 'b'.repeat(64));
  const record = stageARecord(filled);
  assert.equal(record.filled, true);
  assert.equal(record.S, 'a'.repeat(40));
  assert.equal(record.settingsHash, 'b'.repeat(64));
  assert.equal(stageARecord(fillRecord(CONTRACT, 'a'.repeat(39), 'b'.repeat(64))).filled, false);
});

test('the contract states the settled decisions the code implements', () => {
  assert.equal(BAR, 0.05);
  assert.equal(MIN_VALID_WINDOWS, 12);
  assert.match(CONTRACT, /\*\*Bar: mean of the valid entries above 0 and p < 0\.05\.\*\*/);
  assert.match(CONTRACT, /\*\*At least 12 valid windows are needed\*\*/);
  assert.match(CONTRACT, /\| H13 \| 2026-09-30 \| 2026-10-27 23:59 \| \*\*no: excluded as already seen\*\* \|/);
});

test('fifteen windows from 2025-10-01, H13 excluded, as the contract lists them', () => {
  const windows = heldoutWindows();
  assert.equal(windows.length, 15);
  const table = [...CONTRACT.matchAll(/^\| H(\d+) \| (\d{4}-\d{2}-\d{2}) \| (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \| (.*) \|$/gm)];
  assert.equal(table.length, 15);
  table.forEach(([, index, first, lastDay, lastTime, used], w) => {
    assert.equal(Number(index), w);
    assert.equal(iso(windows[w].start), `${first}T00:00:00.000Z`);
    assert.equal(iso(windows[w].end), `${lastDay}T${lastTime}:00.000Z`);
    assert.equal(windows[w].used, used === 'yes');
  });
  assert.deepEqual(windows.filter(w => !w.used).map(w => w.name), ['H13']);
  // The first scored close is H0's start, whose bucket starts at 23:59 on 2025-09-30: inside the held-out range,
  // outside the exploration's. The last scored close of H14 is the last bucket of the held-out range.
  assert.equal(windows[0].start - MINUTE, HELDOUT.from + DAY - MINUTE);
  assert.equal(windows[14].end, HELDOUT.to - MINUTE);
  assert.equal(bucketAllowed(windows[0].start - MINUTE, HELDOUT), true);
  assert.equal(bucketAllowed(windows[0].start - MINUTE, EXPLORATION), false);
  assert.equal(WINDOWS.from - 60 * MINUTE >= HELDOUT.from, true, 'the warmup hour of H0 lies inside the held-out range');
});

test('publication lines: both required, ISO with Z, run-by exactly 14 days later', () => {
  const at = Date.parse('2026-12-01T10:00:00Z');
  const ok = `${PUBLICATION_LINE}2026-12-01T10:00:00Z\n${RUN_BY_LINE}2026-12-15T10:00:00Z\n`;
  assert.deepEqual(savedPublication(ok), {publication: at, runBy: at + 14 * DAY});
  assert.throws(() => savedPublication(''), /must start with the two lines/);
  assert.throws(() => savedPublication(`# Held-out results\n${ok}`), /must start with the two lines/);
  assert.throws(() => savedPublication(`${PUBLICATION_LINE}2026-12-01 10:00:00\n${RUN_BY_LINE}2026-12-15T10:00:00Z\n`), /must start/);
  assert.throws(() => savedPublication(`${PUBLICATION_LINE}2026-12-01T10:00:00Z\n${RUN_BY_LINE}2026-12-16T10:00:00Z\n`), /exactly 14 days/);
});

// ---------------------------------------------------------------------------------------------------------------
// The label and the reading on their numbers.

test('labels: the minimum of windows is inclusive, the mean and p bars are strict, robustness needs both checks', () => {
  const base = {n: 12, mean: 0.5, p: 0.049, meanFee10: 0.1, meanDelay: 0.1};
  assert.equal(labelOf(base).computedLabel, 'PASSED AND ROBUST');
  assert.equal(labelOf(base).conditions.enoughWindows, true);
  assert.equal(labelOf({...base, n: 11}).conditions.enoughWindows, false);
  assert.equal(labelOf({...base, p: 0.05}).computedLabel, 'NOT PASSED');
  assert.equal(labelOf({...base, mean: 0}).computedLabel, 'NOT PASSED');
  assert.equal(labelOf({...base, mean: NaN}).computedLabel, 'NOT PASSED');
  assert.equal(labelOf({...base, meanFee10: 0}).computedLabel, 'PASSED AT DEFAULT COSTS ONLY');
  assert.deepEqual(labelOf({...base, meanFee10: 0}).failedChecks, ['higher fee (feeBps 10)']);
  assert.deepEqual(labelOf({...base, meanDelay: -1}).failedChecks, ['one-minute delay']);
  assert.deepEqual(labelOf({...base, meanFee10: -1, meanDelay: NaN}).failedChecks, ['higher fee (feeBps 10)', 'one-minute delay']);
  assert.equal(labelOf({...base, p: 0.2, meanFee10: -1}).computedLabel, 'NOT PASSED');
});

test('the buy-and-hold reading: 12 windows inclusive, intercept and p strict', () => {
  assert.equal(readingOf({n: 12, intercept: 0.1, p: 0.04}).reading, 'yes');
  assert.equal(readingOf({n: 11, intercept: 0.1, p: 0.04}).reading, 'no');
  assert.equal(readingOf({n: 12, intercept: 0, p: 0.04}).reading, 'no');
  assert.equal(readingOf({n: 12, intercept: 0.1, p: 0.05}).reading, 'no');
  assert.equal(readingOf({n: 14, intercept: NaN, p: 1}).reading, 'no');
});

test('the 15-slot layout gives a different p from a compacted 14-value array where they disagree', () => {
  // Alternating small returns, with H12 and H14 both large: compacted, they become neighbours and raise the lag-1
  // autocorrelation; in their slots, NaN at H13 keeps them apart.
  const slots = [0.6, -0.2, 0.6, -0.2, 0.6, -0.2, 0.6, -0.2, 0.6, -0.2, 0.6, -0.2, 3, NaN, 3];
  const compacted = slots.filter(x => x === x);
  const spaced = confirmationP(slots, {resamples: 2000}), joined = confirmationP(compacted, {resamples: 2000});
  assert.equal(spaced.n, 14);
  assert.notEqual(spaced.lag1, joined.lag1);
  assert.notEqual(spaced.p, joined.p);
});

// ---------------------------------------------------------------------------------------------------------------
// The one-minute delay, against hand-computed answers.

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

// ---------------------------------------------------------------------------------------------------------------
// evaluate() on synthetic markets.

const HELDOUT_START = HELDOUT.from + MINUTE, HELDOUT_MINUTES = (HELDOUT.to - HELDOUT.from) / MINUTE;
const quiet = {missing: 0.004, gapRate: 0.0004, longGapRate: 0.00001};
const syntheticHeldout = (seed = 3, extra = {}) => syntheticMarket({seed, start: HELDOUT_START, minutes: HELDOUT_MINUTES,
  BTC: {jumpRate: 0.002, jumpSize: 0.03, ...quiet, ...extra.BTC}, LINK: {jumpRate: 0.002, jumpSize: 0.04, ...quiet, ...extra.LINK}});

test('evaluate: fifteen slots, H13 never simulated, every run laid out in window order, the exact check on every window', () => {
  const market = syntheticHeldout();
  const result = evaluate({market, setting: SETTING, costs: COSTS, resamples: 2000});
  for (const series of Object.values(result.series)) {
    assert.equal(series.length, 15);
    assert.equal(series[13], null);
  }
  assert.equal(result.perWindow[13].reason, 'excluded as already seen');
  assert.equal(result.perWindow[13].shared, undefined, 'H13 is not even prepared');
  assert.equal(result.test.n, 14);
  assert.deepEqual(result.invalid, []);
  assert.equal(result.exactCheck.compared, 14);
  assert.deepEqual(result.exactCheck.problems, []);
  // The test is confirmationP of the laid-out series, with NaN in H13's slot.
  const r = result.series.default.map(x => (x === null ? NaN : x));
  const again = confirmationP(r, {resamples: 2000});
  assert.equal(result.test.p, again.p);
  assert.equal(result.test.lag1, again.lag1);
  // Each window's own runs are the fast simulator's, at the contract's costs.
  const window = heldoutWindows()[4], prepared = prepareWindow(market, window, {minSharedFraction: 0.9});
  assert.equal(result.perWindow[4].r, simulate(market, prepared, SETTING, COSTS).returnPct);
  assert.equal(result.perWindow[4].rFee10, simulate(market, prepared, SETTING, {...COSTS, feeBps: 10}).returnPct);
  assert.equal(result.perWindow[4].rDelay, simulate(market, prepared, SETTING, COSTS, {delayed: true}).returnPct);
  assert.equal(result.perWindow[4].rSign, simulate(market, prepared, {...SETTING, reversal: false}, COSTS).returnPct);
  assert.equal(labelOf({n: result.test.n, mean: result.test.mean, p: result.test.p, meanFee10: result.means.fee10,
    meanDelay: result.means.delay}).computedLabel, result.computedLabel);
});

test('evaluate: windows below the coverage floor are dropped in place, and fewer than 12 valid is an INVALID cause', () => {
  // Three windows lose a fifth of their LINK minutes: 11 valid windows remain.
  const market = syntheticHeldout(5), windows = heldoutWindows();
  const thin = [1, 6, 11].map(w => windows[w]);
  const keep = market.LINK.time.map((t, i) => !thin.some(w => t >= w.start && t <= w.end && i % 5 === 0));
  market.LINK = {time: market.LINK.time.filter((_, i) => keep[i]), close: market.LINK.close.filter((_, i) => keep[i])};
  const result = evaluate({market, setting: SETTING, costs: COSTS, resamples: 500, exactCheck: false});
  for (const w of [1, 6, 11]) {
    assert.equal(result.perWindow[w].reason, 'insufficient shared coverage');
    assert.equal(result.series.default[w], null);
  }
  assert.equal(result.test.n, 11);
  assert.deepEqual(result.invalid, ['fewer than 12 valid windows (11)']);
  assert.equal(result.exactCheck, null);
});

// ---------------------------------------------------------------------------------------------------------------
// The fetcher and the loader: the held-out range is its own, and the exploration's guard is unchanged.

test('fetch-heldout takes no range: from, to and range are refused, and the command line has no such option', async () => {
  await assert.rejects(fetchHeldout({from: '2025-10-01'}), /takes no from/);
  await assert.rejects(fetchHeldout({to: '2026-11-25'}), /takes no to/);
  await assert.rejects(fetchHeldout({range: EXPLORATION}), /takes no range/);
  for (const flag of ['--from', '--to', '--range', '--base-url']) {
    const run = spawnSync(process.execPath, [path.join(ROOT, 'research/fetch-heldout.mjs'), flag, 'x'], {encoding: 'utf8', timeout: 20000});
    assert.equal(run.status, 1, flag);
    assert.match(run.stderr, /Unknown option/);
  }
});

test('fetchRange(HELDOUT) refuses dates outside the held-out range and the exploration store; fetchCandles keeps refusing held-out dates', async t => {
  const dir = tmp(t), never = async () => { throw new Error('a refused fetch made a request'); };
  await assert.rejects(fetchRange(HELDOUT, {from: '2025-09-29', to: '2025-10-01', dir, fetchImpl: never}), /before the held-out range.*no override/);
  await assert.rejects(fetchRange(HELDOUT, {from: '2026-11-24', to: '2026-11-26', dir, fetchImpl: never}), /after the held-out range.*no override/);
  await assert.rejects(fetchRange(HELDOUT, {dir: path.resolve(EXPLORATION.dir), fetchImpl: never}), /is the exploration store/);
  await assert.rejects(fetchRange(EXPLORATION, {from: '2025-09-01', to: '2025-09-02', dir: path.resolve(HELDOUT.dir), fetchImpl: never}), /is the held-out store/);
  await assert.rejects(fetchRange({...HELDOUT}, {dir}), /range must be EXPLORATION or HELDOUT/);
  await assert.rejects(fetchCandles({from: '2025-09-29', to: '2025-10-01', dir, fetchImpl: never}), /reaches the reserved range.*no override/);
  await assert.rejects(fetchCandles({range: HELDOUT, from: '2025-10-01', to: '2025-10-02', dir, fetchImpl: never}), /reaches the reserved range/);
  assert.equal(fs.readdirSync(dir).length, 0);
});

test('a held-out store is read only as one: the exploration loader and completeness check refuse it, and the reverse', t => {
  const dir = tmp(t);
  const rows = (asset, month) => [[Date.parse(`${month}-24T00:01:00Z`), 10, 10, 10, 10, 1]];
  writeTestStore(dir, {range: HELDOUT, source: SOURCE, months: ['2026-11'], rowsFor: rows});
  assert.equal(readManifest(dir, HELDOUT).format, HELDOUT.format);
  assert.equal(loadSeries(dir, 'BTC', {range: HELDOUT}).time[0], Date.parse('2026-11-24T00:01:00Z'));
  assert.throws(() => loadSeries(dir, 'BTC'), /not a paper-trail-research-candles-v1 manifest/);
  assert.throws(() => storeCompleteness(dir), /not a paper-trail-research-candles-v1 manifest/);
  const explorationDir = tmp(t);
  writeTestStore(explorationDir, {source: SOURCE, months: ['2025-09'], rowsFor: () => [[Date.parse('2025-09-29T23:00:00Z'), 10, 10, 10, 10, 1]]});
  assert.throws(() => loadSeries(explorationDir, 'BTC', {range: HELDOUT}), /not a paper-trail-heldout-candles-v1 manifest/);
  // A held-out store with only one month is not complete, and says which fetcher repairs it.
  const store = storeCompleteness(dir, HELDOUT);
  assert.equal(store.usable, false);
  assert.match(store.problems[0].problem, /run research\/fetch-heldout\.mjs again/);
  assert.equal(store.problems.filter(p => p.problem.startsWith('missing')).length, 2 * (rangeMonths(HELDOUT).length - 1));
});

test('the exploration loader still refuses a row whose bucket starts at 2025-09-30T00:00Z, whatever the store says', t => {
  const dir = tmp(t);
  writeTestStore(dir, {source: SOURCE, months: ['2025-09'], rowsFor: () => [[RESERVED_FROM, 10, 10, 10, 10, 1]]});
  // Rewrite the stored row's time to the first held-out close and re-bind the hash: the loader checks the row itself.
  const file = path.join(dir, 'candles', 'BTC', '2025-09.f64'), bytes = fs.readFileSync(file);
  bytes.writeDoubleLE(RESERVED_FROM + MINUTE, 0);
  fs.writeFileSync(file, bytes);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  Object.assign(manifest.assets.BTC.months['2025-09'], {sha256: sha(bytes), firstClose: RESERVED_FROM + MINUTE, lastClose: RESERVED_FROM + MINUTE});
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => loadSeries(dir, 'BTC'), /bucket start 2025-09-30T00:00:00\.000Z is outside the exploration range/);
});

// ---------------------------------------------------------------------------------------------------------------
// The command: its gates, one run, the record.

function fillRecord(text, S, hash) {
  return text.replace(/^Specification S:\s+.*$/m, `Specification S:      ${S}`).replace(/^Pinned settings hash:\s+.*$/m, `Pinned settings hash: ${hash}`);
}
const gitIn = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
  {cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
const PUBLISHED = Date.parse('2026-12-01T00:00:00Z');
const publicationLines = at => `${PUBLICATION_LINE}${iso(at).replace('.000Z', 'Z')}\n${RUN_BY_LINE}${iso(at + 14 * DAY).replace('.000Z', 'Z')}\n`;

// A repository the way Stage A leaves it: S commits the contract (record empty), the exploration record and a
// .gitignore holding the store; F fills the record; the reviewer's commit saves the publication lines.
function stageARepository(t, {published = PUBLISHED} = {}) {
  const root = tmp(t, 'heldout-repo-');
  fs.mkdirSync(path.join(root, 'research', 'results'), {recursive: true});
  fs.writeFileSync(path.join(root, FILES.contract), CONTRACT);
  fs.writeFileSync(path.join(root, FILES.exploration), EXPLORATION_RECORD);
  fs.writeFileSync(path.join(root, '.gitignore'), '.heldout-data/\n');
  gitIn(root, 'init', '-q');
  gitIn(root, 'add', '-A'); gitIn(root, 'commit', '-q', '-m', 'S');
  const S = gitIn(root, 'rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(root, FILES.contract), fillRecord(CONTRACT, S, pinnedFence(CONTRACT).sha256));
  gitIn(root, 'commit', '-q', '-am', 'F');
  fs.writeFileSync(path.join(root, FILES.results), publicationLines(published));
  gitIn(root, 'add', '-A'); gitIn(root, 'commit', '-q', '-m', 'publication time');
  return {root, S};
}

// One honest held-out store for the whole file, written once: every month of the range, both assets, the synthetic
// market's minutes, answers dated a day after the publication time.
let sharedStore = null;
function heldoutStore(t) {
  if (sharedStore) return sharedStore;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heldout-store-'));
  process.on('exit', () => fs.rmSync(dir, {recursive: true, force: true}));
  const market = syntheticHeldout(11);
  const rowsFor = (asset, month) => {
    const [from, to] = [Date.parse(`${month}-01T00:00:00Z`), Date.parse(`${month}-01T00:00:00Z`) + 32 * DAY];
    const {time, close} = market[asset], rows = [];
    for (let i = 0; i < time.length; i++) {
      const bucket = time[i] - MINUTE;
      if (bucket >= Math.max(from, HELDOUT.from) && bucket < HELDOUT.to && new Date(bucket).toISOString().slice(0, 7) === month)
        rows.push([time[i], close[i], close[i], close[i], close[i], 1]);
    }
    return rows;
  };
  writeTestStore(dir, {range: HELDOUT, source: SOURCE, rowsFor, now: PUBLISHED + DAY});
  sharedStore = dir;
  return dir;
}

test('preflight refuses, before reading the store and without writing anything, every gate the contract names', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  const refused = (root, options, pattern) => {
    assert.throws(() => preflight({root, dataDir: store, now: run, ...options}), pattern);
    assert.equal(fs.existsSync(path.join(root, FILES.out)), false, 'nothing is written by a refusal');
  };
  {
    const {root} = stageARepository(t);
    preflight({root, dataDir: store, now: run});                                      // passes as it stands
    refused(root, {now: PUBLISHED + 14 * DAY}, /run-by time .* has passed: the contract is NOT RUN/);
    refused(root, {dataDir: path.join(root, 'nothing-here')}, /holds no held-out store yet/);
    refused(root, {dataDir: path.join(root, EXPLORATION.dir)}, /is the exploration store/);
    fs.writeFileSync(path.join(root, 'stray.mjs'), '');
    refused(root, {}, /untracked files exist: stray\.mjs/);
    fs.rmSync(path.join(root, 'stray.mjs'));
    fs.appendFileSync(path.join(root, '.gitignore'), '# changed\n');
    refused(root, {}, /tracked files differ from S .*: \.gitignore/);
  }
  {
    const {root} = stageARepository(t);
    fs.writeFileSync(path.join(root, FILES.contract), CONTRACT);                       // the record emptied again
    refused(root, {}, /Stage A freeze record in the contract is not filled in/);
  }
  {
    const {root, S} = stageARepository(t);
    fs.writeFileSync(path.join(root, FILES.contract), fillRecord(CONTRACT, S, 'c'.repeat(64)));
    refused(root, {}, /the JSON fence hashes to 8412f838.*the Stage A record says c{64}/);
  }
  {
    const {root, S} = stageARepository(t);
    const changed = fillRecord(CONTRACT.replace('"bufferBps":160', '"bufferBps":80'), S, 'x');
    fs.writeFileSync(path.join(root, FILES.contract), fillRecord(changed, S, pinnedFence(changed).sha256));
    refused(root, {}, /setting\.bufferBps is 80, the nominee's is 160/);
  }
  {
    const {root} = stageARepository(t);
    fs.writeFileSync(path.join(root, FILES.results), 'no publication lines\n');
    refused(root, {}, /must start with the two lines/);
  }
});

test('one run: the record is written whatever the label, and the contract is never run again', t => {
  const store = heldoutStore(t), {root, S} = stageARepository(t), run = Date.parse('2026-12-03T00:00:00Z');
  const result = runHeldout({root, dataDir: store, now: run, resamples: 2000});
  assert.deepEqual(result.invalidCauses, []);
  assert.ok(['PASSED AND ROBUST', 'PASSED AT DEFAULT COSTS ONLY', 'NOT PASSED'].includes(result.label));
  assert.equal(result.S, S);
  assert.equal(result.test.n, 14);
  assert.equal(result.exactCheck.compared, 14);
  const written = JSON.parse(fs.readFileSync(path.join(root, FILES.out, 'result.json'), 'utf8'));
  assert.equal(written.label, result.label);
  assert.equal(written.settingsHash, pinnedFence(CONTRACT).sha256);
  assert.equal(written.series.default[13], null);
  const started = JSON.parse(fs.readFileSync(path.join(root, FILES.out, 'started.json'), 'utf8'));
  assert.equal(started.manifestSha256, written.store.manifestSha256);
  const report = fs.readFileSync(path.join(root, FILES.results), 'utf8');
  assert.ok(report.startsWith(publicationLines(PUBLISHED)), 'the publication lines stay first');
  assert.match(report, new RegExp(`## Label: ${result.label}; more than a share of buy-and-hold: (yes|no)`));
  assert.match(report, /\| H13 \| 2026-09-30 \| excluded as already seen \|/);
  // Edge, alpha and guaranteed appear only in negations (the repository's rule).
  assert.doesNotMatch(report.replaceAll('not a trading edge', ''), /\b(edge|alpha|guaranteed)\b/i);
  // Never again, whatever the outcome.
  assert.throws(() => runHeldout({root, dataDir: store, now: run + 1000}), /result\.json exists: the contract has been run; it is never run again/);
});

test('INVALID, recorded, never rerun: receipts not later than the publication time', t => {
  // Published after the store's answers were received (a day after PUBLISHED): every receipt is too early.
  const store = heldoutStore(t), {root} = stageARepository(t, {published: PUBLISHED + 2 * DAY});
  const result = runHeldout({root, dataDir: store, now: PUBLISHED + 3 * DAY, resamples: 500});
  assert.equal(result.label, 'INVALID');
  assert.match(result.invalidCauses.join(), /receipt\(s\) not later than the publication time/);
  assert.equal(result.computedLabel, null, 'no return was computed');
  assert.ok(fs.existsSync(path.join(root, FILES.out, 'result.json')));
  assert.match(fs.readFileSync(path.join(root, FILES.results), 'utf8'), /## Label: INVALID\n/);
});

test('INVALID: an earlier run that started and did not finish; and an incomplete store', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  {
    const {root} = stageARepository(t);
    fs.mkdirSync(path.join(root, FILES.out), {recursive: true});
    fs.writeFileSync(path.join(root, FILES.out, 'started.json'), JSON.stringify({startedAt: '2026-12-02T00:00:00.000Z'}));
    const result = runHeldout({root, dataDir: store, now: run, resamples: 500});
    assert.equal(result.label, 'INVALID');
    assert.deepEqual(result.invalidCauses, ['an earlier run started at 2026-12-02T00:00:00.000Z and did not finish']);
  }
  {
    const {root} = stageARepository(t), broken = tmp(t);
    fs.cpSync(store, broken, {recursive: true});
    fs.rmSync(path.join(broken, 'candles', 'LINK', '2026-03.f64'));
    const result = runHeldout({root, dataDir: broken, now: run, resamples: 500});
    assert.equal(result.label, 'INVALID');
    assert.match(result.invalidCauses[0], /^the store is incomplete: .*candle file unreadable/);
  }
});
