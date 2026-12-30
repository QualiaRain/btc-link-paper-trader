// Tests for the held-out test of R-h5-l10-b160-s0 (research/heldout-r.mjs, research/HOLDOUT_R.md). Synthetic data
// and a stub fetch on a loopback address only: nothing here reaches the network or the real held-out candles.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXPLORATION, HELDOUT_R, RANGES, bucketAllowed, checkRange, loadSeries, rangeMonths, readManifest,
  storeCompleteness, explorationMonths} from './dataset.mjs';
import {fetchCandles} from './fetch-candles.mjs';
import {protocolWindows, MINUTE, DAY} from './windows.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {BAR, DISCLOSURES, HELDOUT_PROTOCOL, MODULES, OUT, RULES_FILE, RUN_AFTER, SETTING, SETTING_ID, evaluate, gates, labelOf, renderReport,
  rulesFrozen, runCommand, fetchCommand} from './heldout-r.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const utc = text => Date.parse(text);
const tmp = t => { const dir = mkdtempSync(join(tmpdir(), 'heldout-r-')); t.after(() => rmSync(dir, {recursive: true, force: true})); return dir; };
const quiet = () => {};

test('the HELDOUT_R range is fixed, and the exploration range is unchanged', () => {
  assert.equal(HELDOUT_R.from, utc('2025-09-30T00:00:00Z'));
  assert.equal(HELDOUT_R.to, utc('2027-08-04T00:00:00Z'));
  assert.deepEqual(RANGES, [EXPLORATION, HELDOUT_R]);
  assert.ok(Object.isFrozen(HELDOUT_R) && Object.isFrozen(EXPLORATION) && Object.isFrozen(RANGES));
  assert.equal(bucketAllowed(utc('2025-09-30T00:00:00Z'), HELDOUT_R), true);
  assert.equal(bucketAllowed(utc('2027-08-03T23:59:00Z'), HELDOUT_R), true);
  assert.equal(bucketAllowed(utc('2025-09-29T23:59:00Z'), HELDOUT_R), false);
  assert.equal(bucketAllowed(utc('2027-08-04T00:00:00Z'), HELDOUT_R), false);
  // The exploration default still refuses the first held-out bucket and accepts its own last one.
  assert.equal(bucketAllowed(utc('2025-09-30T00:00:00Z')), false);
  assert.equal(bucketAllowed(utc('2025-09-29T23:59:00Z')), true);
  // Only the module's own constants are ranges: a copy, however exact, is refused.
  assert.throws(() => checkRange({...HELDOUT_R}), /Unknown range/);
  assert.throws(() => bucketAllowed(utc('2025-10-01T00:00:00Z'), {name: 'x', from: 0, to: Infinity}), /Unknown range/);
  assert.equal(rangeMonths(HELDOUT_R).length, 24);
  assert.deepEqual([rangeMonths(HELDOUT_R)[0], rangeMonths(HELDOUT_R).at(-1)], ['2025-09', '2027-08']);
  assert.equal(explorationMonths().length, 69);
});

test('the windows are the 24 of HOLDOUT_R.md and end where the range ends', () => {
  const windows = protocolWindows(HELDOUT_PROTOCOL);
  assert.equal(windows.length, 24);
  assert.equal(windows[0].start, utc('2025-10-01T00:00:00Z'));
  assert.equal(windows.at(-1).end, utc('2027-08-03T23:59:00Z'));
  assert.equal(windows.at(-1).end + MINUTE, HELDOUT_R.to);
  assert.ok(windows.every(w => w.set === 'confirmation'));
  assert.equal(HELDOUT_PROTOCOL.minValidConfirmationWindows, 20);
  assert.equal(BAR, 0.05);
  assert.equal(SETTING.id, SETTING_ID);
  assert.equal(SETTING_ID, 'R-h5-l10-b160-s0');
  assert.equal(RUN_AFTER, utc('2027-08-04T01:00:00Z'));
});

test('the rules file is read as frozen only from its status line', () => {
  const draft = readFileSync(join(ROOT, RULES_FILE), 'utf8');
  assert.equal(rulesFrozen(draft), false);
  assert.equal(rulesFrozen(draft.replace('> **Status: DRAFT', '> **Status: FROZEN')), true);
  assert.equal(rulesFrozen('Some text saying Status: FROZEN\n> **Status: DRAFT, not frozen.**'), false);
  assert.equal(rulesFrozen('> **Status: FROZENISH**'), false);
  assert.equal(rulesFrozen(''), false);
});

test('gates: too early, not frozen and uncommitted files each refuse', () => {
  const frozen = '> **Status: FROZEN on 2027-01-01.**';
  assert.deepEqual(gates({now: RUN_AFTER, rulesText: frozen, uncommitted: []}), []);
  assert.match(gates({now: RUN_AFTER - 1, rulesText: frozen, uncommitted: []}).join(), /too early/);
  assert.match(gates({now: NaN, rulesText: frozen, uncommitted: []}).join(), /too early/);
  assert.match(gates({now: RUN_AFTER, rulesText: '> **Status: DRAFT**', uncommitted: []}).join(), /not frozen/);
  assert.match(gates({now: RUN_AFTER, rulesText: frozen, uncommitted: ['research/stats.mjs']}).join(), /stats\.mjs/);
  assert.equal(gates({now: 0, rulesText: '', uncommitted: ['x']}).length, 3);
  assert.ok(MODULES.includes(RULES_FILE) && MODULES.includes('engine.js') && MODULES.includes('research/heldout-r.mjs'));
});

test('the commands refuse today, before any request or any file', async () => {
  const before = Object.values(OUT).map(path => existsSync(join(ROOT, path)));
  await assert.rejects(fetchCommand({now: Date.now(), log: quiet}), /fetch refused: too early.*not frozen/);
  await assert.rejects(runCommand({now: Date.now(), log: quiet}), /run refused: too early.*not frozen/);
  // Even with the clock past the end, the draft rules refuse.
  await assert.rejects(runCommand({now: RUN_AFTER + DAY, log: quiet}), /run refused: .*not frozen/);
  assert.deepEqual(Object.values(OUT).map(path => existsSync(join(ROOT, path))), before);
});

// A stub exchange on a loopback base: answers every candle request with one row per minute it asks for, and
// records the requests. No socket is opened.
function stubExchange() {
  const requests = [];
  const fetchImpl = async url => {
    const query = new URL(url).searchParams, start = Date.parse(query.get('start')), end = Date.parse(query.get('end'));
    requests.push({start, end});
    const rows = [];
    for (let t = end; t >= start; t -= MINUTE) rows.push([t / 1000, 99, 101, 100, 100.5, 1]);
    return new Response(JSON.stringify(rows), {status: 200, headers: {date: new Date().toUTCString()}});
  };
  return {fetchImpl, requests};
}

test('fetching the held-out range: its own bounds, its own store, refused as the exploration store', async t => {
  const dir = tmp(t), stub = stubExchange();
  const run = options => fetchCandles({dir, range: HELDOUT_R, baseUrl: 'http://127.0.0.1:9/', pauseMs: 0, log: quiet,
    fetchImpl: stub.fetchImpl, assets: ['BTC'], ...options});
  await assert.rejects(run({from: '2025-09-29', to: '2025-10-01'}), /before the held-out .* range/);
  await assert.rejects(run({from: '2027-08-01', to: '2027-08-05'}), /reaches the reserved range beyond the held-out/);
  await assert.rejects(run({range: {...HELDOUT_R}}), /Unknown range/);
  assert.equal(stub.requests.length, 0);
  const summary = await run({from: '2025-09-30', to: '2025-10-01'});
  assert.equal(summary.assets.BTC.rows, 1440);
  assert.ok(stub.requests.every(r => r.start >= HELDOUT_R.from && r.end < HELDOUT_R.to));
  assert.deepEqual(readManifest(dir, HELDOUT_R).bounds, {from: '2025-09-30T00:00:00.000Z', to: '2027-08-04T00:00:00.000Z'});
  // The same store read as the exploration's is refused, and the exploration fetcher refuses to write into it.
  assert.throws(() => readManifest(dir), /other bounds/);
  assert.throws(() => loadSeries(dir, 'BTC'), /other bounds/);
  await assert.rejects(fetchCandles({dir, baseUrl: 'http://127.0.0.1:9/', pauseMs: 0, log: quiet, fetchImpl: stub.fetchImpl,
    assets: ['BTC'], from: '2025-09-01', to: '2025-09-02'}), /other bounds/);
  const series = loadSeries(dir, 'BTC', {range: HELDOUT_R});
  assert.equal(series.time.length, 1440);
  assert.equal(series.time[0], HELDOUT_R.from + MINUTE);
  // One day is not the whole range.
  assert.equal(storeCompleteness(dir, HELDOUT_R).complete, false);
});

// A scaled-down copy of the test's windows (three windows of two days) on a synthetic market, so a whole run with
// its engine check takes seconds. Everything but the window layout and the minimum of valid windows is the test's.
const SMALL = Object.freeze({...HELDOUT_PROTOCOL, windowDays: 2, windowCount: 3, minValidConfirmationWindows: 2});
const smallMarket = seed => syntheticMarket({seed, start: HELDOUT_R.from + MINUTE, minutes: 7 * 1440,
  BTC: {missing: 0, gapRate: 0, longGapRate: 0}, LINK: {missing: 0, gapRate: 0, longGapRate: 0}});

test('a whole run on synthetic data: one nominee, k = 1, the bar 0.05, an engine check on every window', async () => {
  const result = await evaluate({market: smallMarket(3), resamples: 200, workers: 0, protocol: SMALL});
  assert.equal(result.setting, SETTING_ID);
  assert.ok(['PASSED', 'FAILED'].includes(result.label));
  assert.equal(result.nominee.k, 1);
  assert.equal(result.nominee.threshold, 0.05);
  assert.equal(result.nominee.buyAndHold.threshold, 0.05);
  assert.equal(result.label, labelOf(result.nominee));
  assert.equal(result.nominee.perWindow.length + result.nominee.invalidForSetting.length + result.invalidWindows.length, 3);
  assert.equal(result.exactCheck.length, 1);
  assert.equal(result.exactCheck[0].windowsCompared, result.nominee.perWindow.length);
  assert.ok(result.nominee.perWindow.length >= 2);
  assert.ok(['yes', 'no'].includes(result.buyAndHold) && ['yes', 'no'].includes(result.at40bps));
  assert.equal(result.at40bps, result.fee40.mean > 0 && result.fee40.p < 0.05 ? 'yes' : 'no');
});

test('the label: PASSED only for "confirmed and cost-robust"', () => {
  assert.equal(labelOf({label: 'confirmed and cost-robust'}), 'PASSED');
  assert.equal(labelOf({label: 'confirmed at default costs'}), 'FAILED');
  assert.equal(labelOf({label: 'not confirmed'}), 'FAILED');
});

test('a market reaching past the test, or before its range, is refused', async () => {
  const late = syntheticMarket({seed: 1, start: HELDOUT_R.to - 10 * MINUTE, minutes: 20});
  await assert.rejects(evaluate({market: late, resamples: 50, workers: 0, protocol: SMALL}), /after the test's last minute/);
  const early = syntheticMarket({seed: 1, start: HELDOUT_R.from - 10 * MINUTE, minutes: 20});
  await assert.rejects(evaluate({market: early, resamples: 50, workers: 0, protocol: SMALL}), /before the test's range/);
});

test('full size on synthetic data: all 24 windows run, window 0 warms up on 2025-09-30, the engine agrees on each', async () => {
  const market = syntheticMarket({seed: 5, start: HELDOUT_R.from + MINUTE, minutes: (HELDOUT_R.to - HELDOUT_R.from) / MINUTE,
    BTC: {missing: 0.005, longGapRate: 0}, LINK: {missing: 0.01, longGapRate: 0}});
  const result = await evaluate({market, resamples: 500, workers: 2});
  assert.deepEqual(result.invalidWindows, []);
  assert.deepEqual(result.nominee.invalidForSetting, []);
  assert.equal(result.nominee.n, 24);
  assert.equal(result.exactCheck[0].windowsCompared, 24);
  assert.equal(result.windows.from, '2025-10-01T00:00:00.000Z');
  assert.equal(result.coverage.at(-1).end, '2027-08-03T23:59:00.000Z');
});

test('the holding-only row covers a window refused for the setting, and the report states it and what was already seen', async () => {
  // The market starts at the first scored minute, so window 0 has no warmup: refused for the setting, not for b.
  const market = syntheticMarket({seed: 3, start: SMALL.from, minutes: 6 * 1440,
    BTC: {missing: 0, gapRate: 0, longGapRate: 0}, LINK: {missing: 0, gapRate: 0, longGapRate: 0}});
  const result = await evaluate({market, resamples: 200, workers: 0, protocol: SMALL}), row = result.comparison;
  assert.deepEqual(result.nominee.invalidForSetting.map(w => w.index), [0]);
  assert.deepEqual([result.nominee.n, row.n, row.k, row.threshold], [2, 3, 1, 0.05]);
  const mean = row.perWindow.reduce((sum, w) => sum + w.b, 0) / 3;
  assert.ok(Math.abs(row.mean - mean) < 1e-12);
  assert.deepEqual(row.perWindow.slice(1).map(w => w.b), result.nominee.perWindow.map(w => w.b));
  assert.deepEqual(result.disclosures, DISCLOSURES);
  const report = renderReport(result);
  assert.match(report, /Simply holding \(the comparison account, 3 windows\): mean [+-]\d/);
  assert.match(report, row.meetsConfirmedConditions ? /it would meet the same/ : /it would not meet the same/);
  for (const text of DISCLOSURES) assert.ok(report.includes(text));
  // A run without a result has no such rows and still renders.
  assert.match(renderReport({label: 'INVALID', cause: 'x'}), /INVALID/);
});
