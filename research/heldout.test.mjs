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
import {execFile, execFileSync, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {syncBuiltinESMExports} from 'node:module';
import {text} from 'node:stream/consumers';
import {fileURLToPath} from 'node:url';
import workerThreads from 'node:worker_threads';
import {EXCHANGE_ORIGIN, EXPLORATION, HELDOUT, LOOPBACK_SOURCE, MINUTE, RESERVED_FROM, SOURCE, attemptLogs, bucketAllowed, loadSeries, rangeMonths,
  readManifest, storeCompleteness} from './heldout-dataset.mjs';
import {fetchCandles, fetchRange} from './heldout-fetcher.mjs';
import {fetchHeldout} from './fetch-heldout.mjs';
import {simulate} from './fastsim.mjs';
import {runEngine} from './engine-run.mjs';
import {buyAndHoldReading, confirmationP, mean} from './stats.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {HELDOUT_TEST_STORE_NOW, writeTestStore} from './test-store.mjs';
import {prepareWindow} from './windows.mjs';
import {BAR, EXACT_TOLERANCE, FILES, FIRST_CLOSE_READ, MIN_VALID_WINDOWS, PUBLICATION_LINE, RUN_BY_LINE, SEED, WINDOWS, compareWindow,
  evaluate, heldoutWindows, labelOf, pinnedFence, receiptsReview,
  preflight, readingOf, runHeldout, savedPublication, settingProblems, stageARecord} from './heldout-run.mjs';

// Offline in this process whatever the code under test does: a regression that let a refused fetch through must
// fail its test, not fetch held-out candles (the contract forbids that before Stage B). Loopback stays reachable.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => {
  const {hostname, origin} = new URL(String(url));
  if (!['127.0.0.1', 'localhost'].includes(hostname)) throw new Error(`offline test: a request to ${origin} was attempted`);
  return realFetch(url, ...rest);
};
// Spawned commands and worker threads (research/test-store.mjs starts one per store, on the exchange's base URL)
// have a fetch of their own, which the guard above does not cover: they get a dead proxy, so that fetch cannot reach
// the network either. NO_PROXY and NODE_OPTIONS are set, not inherited: a NO_PROXY that named the exchange, or a
// --no-use-env-proxy, would let a request past the dead proxy. NODE_OPTIONS also silences one warning, that Node's
// proxy support is experimental. The same goes into this process's environment, which is where a worker reads it
// when it starts, provided it is started with an execArgv list and no env of its own, as test-store.mjs starts its
// own. Started with no options, a worker uses the proxy only if this process itself was started with
// NODE_USE_ENV_PROXY.
const DEAD_PROXY = {HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9',
  http_proxy: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', NODE_USE_ENV_PROXY: '1',
  NODE_OPTIONS: '--disable-warning=UNDICI-EHPA'};
const offlineEnv = (from = process.env) => ({...from, ...DEAD_PROXY});
const OFFLINE_ENV = offlineEnv();
Object.assign(process.env, DEAD_PROXY);
const never = async () => { throw new Error('a refused fetch made a request'); };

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
// The offline guard itself.

// Each request is made with a signal that is already aborted: without the guard, Node's fetch rejects it with an
// AbortError before any I/O, so this test fails without the guard but can never send a request.
test('offline guard: a request to the exchange, or to another outside host, is refused in this process before any I/O', async () => {
  for (const origin of [EXCHANGE_ORIGIN, 'https://example.invalid'])
    for (const url of [origin, new URL(origin)])
      await assert.rejects(fetch(url, {signal: AbortSignal.abort()}),
        {name: 'Error', message: `offline test: a request to ${origin} was attempted`});
});

// 127.0.0.2 is loopback too, but not on the dead proxy's NO_PROXY list, so it stands in for an outside host and no
// probe names a real one. With the dead proxy the refused connection is the proxy's (127.0.0.1:9); without it,
// 127.0.0.2's own (port 2). Where the environment is this process's own, only the silenced warning is looked for on
// stderr: a developer's environment may print something else there.
const REACH = "fetch('https://127.0.0.2:2/').then(() => 'answered', error => `${error.cause?.address}:${error.cause?.port}`).then(TELL)";
const PROXY_WARNING = /UNDICI-EHPA/;
const fromChild = env => new Promise(resolve => execFile(process.execPath, ['-e', REACH.replace('TELL', 'console.log')], {env},
  (error, stdout, stderr) => resolve({stdout, stderr})));

// The options are those of a real call: Worker is replaced while research/test-store.mjs writes one store, with the
// exchange as its base URL and its stub answering, as the tests below have it write theirs.
test('offline guard: a worker thread, started with the options research/test-store.mjs gives its own, gets the dead proxy', async t => {
  const Worker = workerThreads.Worker, given = [];
  workerThreads.Worker = class extends Worker { constructor(file, options) { given.push(options); super(file, options); } };
  syncBuiltinESMExports();
  try {
    writeTestStore(tmp(t), {source: SOURCE, months: ['2025-09'], rowsFor: () => [[Date.parse('2025-09-29T23:00:00Z'), 10, 10, 10, 10, 1]]});
  } finally {
    workerThreads.Worker = Worker;
    syncBuiltinESMExports();
  }
  assert.equal(given.length, 1);
  const {workerData, transferList, ...options} = given[0];
  const worker = new Worker(REACH.replace('TELL', "text => require('node:worker_threads').parentPort.postMessage(text)"),
    {...options, eval: true, stderr: true});
  const [[connectedTo], stderr] = await Promise.all([once(worker, 'message'), text(worker.stderr)]);
  assert.equal(connectedTo, '127.0.0.1:9');
  assert.doesNotMatch(stderr, PROXY_WARNING);
});

test('offline guard: a spawned command gets the dead proxy, whatever NO_PROXY and NODE_OPTIONS the caller had', async () => {
  const given = await fromChild(OFFLINE_ENV);
  assert.equal(given.stdout, '127.0.0.1:9\n');
  assert.doesNotMatch(given.stderr, PROXY_WARNING);
  // A caller whose NO_PROXY names the host and whose NODE_OPTIONS turns the proxy off: neither is inherited.
  const named = `127.0.0.2,${new URL(EXCHANGE_ORIGIN).hostname}`;
  const caller = {PATH: process.env.PATH, NO_PROXY: named, no_proxy: named, NODE_OPTIONS: '--no-use-env-proxy'};
  assert.deepEqual(await fromChild(offlineEnv(caller)), {stdout: '127.0.0.1:9\n', stderr: ''});
  const dead = 'http://127.0.0.1:9', loopback = '127.0.0.1,localhost';
  for (const env of [OFFLINE_ENV, offlineEnv(caller), process.env])
    assert.deepEqual([env.HTTPS_PROXY, env.HTTP_PROXY, env.https_proxy, env.http_proxy, env.NO_PROXY, env.no_proxy, env.NODE_USE_ENV_PROXY,
      env.NODE_OPTIONS], [dead, dead, dead, dead, loopback, loopback, '1', '--disable-warning=UNDICI-EHPA']);
});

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

test('the Stage A record is empty in the draft, is read field by field once filled, and names every missing item', () => {
  const draft = stageARecord(CONTRACT);
  assert.equal(draft.filled, false);
  assert.equal(draft.problems.length, 5, draft.problems.join('; '));   // all but the authorization scope, pre-filled
  const filled = fillRecord(CONTRACT, 'a'.repeat(40), 'b'.repeat(64));
  const record = stageARecord(filled);
  assert.deepEqual(record.problems, []);
  assert.equal(record.filled, true);
  assert.equal(record.S, 'a'.repeat(40));
  assert.equal(record.settingsHash, 'b'.repeat(64));
  const missing = (text, pattern) => assert.match(stageARecord(text).problems.join('\n'), pattern);
  missing(fillRecord(CONTRACT, 'a'.repeat(39), 'b'.repeat(64)), /"Specification S" is not a full commit hash/);
  missing(fillRecord(CONTRACT, 'a'.repeat(40), 'b'.repeat(63)), /"Pinned settings hash" is not 64 hex digits/);
  missing(filled.replace('> **Status: FROZEN, not run.**', '> **Status: PROPOSED, not frozen, not run.**'), /status is not FROZEN/);
  missing(filled.replace(/^Approved by:.*$/m, 'Approved by:          J, at <UTC time>, in <reference>'), /"Approved by" is not filled in/);
  missing(filled.replace(/^Freeze recorded at:.*$/m, 'Freeze recorded at:   <UTC time>'), /"Freeze recorded at" is not a UTC time/);
  missing(filled.replace(/^Authorization scope:.*$/m, 'Authorization scope:  approve S only'), /"Authorization scope" is not/);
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

test('fetch-heldout takes no range: from, to and range are refused, and the command line has no such option', async t => {
  const dir = tmp(t);
  await assert.rejects(fetchHeldout({from: '2025-10-01', dir, fetchImpl: never}), /takes no from/);
  await assert.rejects(fetchHeldout({to: '2026-11-25', dir, fetchImpl: never}), /takes no to/);
  await assert.rejects(fetchHeldout({range: EXPLORATION, dir, fetchImpl: never}), /takes no range/);
  for (const flag of ['--from', '--to', '--range', '--base-url']) {
    const run = spawnSync(process.execPath, [path.join(ROOT, 'research/fetch-heldout.mjs'), flag, 'x'],
      {encoding: 'utf8', timeout: 20000, cwd: dir, env: OFFLINE_ENV});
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
  await assert.rejects(fetchRange({...HELDOUT}, {dir, fetchImpl: never}), /range must be EXPLORATION or HELDOUT/);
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

// The record as F fills it: status FROZEN, approval, S, freeze time, settings hash.
function fillRecord(text, S, hash) {
  return text.replace(/^> \*\*Status: PROPOSED, not frozen, not run\.\*\*/m, '> **Status: FROZEN, not run.**')
    .replace(/^Approved by:\s+.*$/m, 'Approved by:          J, at 2026-12-01T00:00:00Z, in a test approval')
    .replace(/^Specification S:\s+.*$/m, `Specification S:      ${S}`)
    .replace(/^Freeze recorded at:\s+.*$/m, 'Freeze recorded at:   2026-12-01T00:00:00Z')
    .replace(/^Pinned settings hash:\s+.*$/m, `Pinned settings hash: ${hash}`);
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
let sharedStore = null, sharedRows = null;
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
  // The default clock of a held-out test store, a day after PUBLISHED: every answer is dated after publication.
  assert.equal(HELDOUT_TEST_STORE_NOW, PUBLISHED + DAY);
  writeTestStore(dir, {range: HELDOUT, source: SOURCE, rowsFor});
  sharedStore = dir; sharedRows = rowsFor;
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
    refused(root, {}, /status is not FROZEN[\s\S]*"Approved by" is not filled in/);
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

// ---------------------------------------------------------------------------------------------------------------
// Second review: the loopholes, the record, the wiring and the boundaries.

test('a result on record is never run again, even with research/heldout deleted, committed or not', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  {
    const {root} = stageARepository(t);
    runHeldout({root, dataDir: store, now: run, resamples: 500});
    fs.rmSync(path.join(root, FILES.out), {recursive: true});
    assert.throws(() => preflight({root, dataDir: store, now: run}), /already carries a label: a result is on record/);
  }
  {
    const {root} = stageARepository(t);
    runHeldout({root, dataDir: store, now: run, resamples: 500});
    gitIn(root, 'add', '-A'); gitIn(root, 'commit', '-q', '-m', 'result');
    fs.rmSync(path.join(root, FILES.out), {recursive: true});
    fs.writeFileSync(path.join(root, FILES.results), publicationLines(PUBLISHED));
    gitIn(root, 'commit', '-q', '-am', 'result removed');
    const refusal = (() => { try { preflight({root, dataDir: store, now: run}); } catch (error) { return error.message; } return ''; })();
    assert.match(refusal, /research\/heldout appears in the history: a run is on record/);
    assert.match(refusal, /carried a label in an earlier commit: a result is on record/);
  }
});

test('preflight: the record and the publication lines must be the committed ones, S an ancestor, nothing hidden from git', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  const refused = (root, pattern) => assert.throws(() => preflight({root, dataDir: store, now: run}), pattern);
  {
    const {root} = stageARepository(t);
    fs.writeFileSync(path.join(root, FILES.results), publicationLines(PUBLISHED - 5 * DAY));   // backdated, not committed
    refused(root, /differs from HEAD .*commit the record and the publication lines first/);
  }
  {
    const {root} = stageARepository(t);
    gitIn(root, 'checkout', '-q', '--orphan', 'elsewhere');
    gitIn(root, 'commit', '-q', '-m', 'unrelated history');
    refused(root, /S \([0-9a-f]{40}\) is not an ancestor of HEAD/);
  }
  {
    const {root} = stageARepository(t);
    gitIn(root, 'update-index', '--assume-unchanged', '.gitignore');
    fs.appendFileSync(path.join(root, '.gitignore'), '# changed while hidden\n');
    refused(root, /marked assume-unchanged or skip-worktree: \.gitignore/);
  }
  {
    const {root} = stageARepository(t);
    fs.appendFileSync(path.join(root, '.git', 'info', 'exclude'), 'hidden.mjs\n');
    fs.writeFileSync(path.join(root, 'hidden.mjs'), '');
    refused(root, /untracked files exist: hidden\.mjs/);
  }
  {
    const {root} = stageARepository(t);
    const text = fs.readFileSync(path.join(root, FILES.contract), 'utf8').replace('> **Status: FROZEN, not run.**', '> **Status: PROPOSED, not frozen, not run.**');
    fs.writeFileSync(path.join(root, FILES.contract), text);
    gitIn(root, 'commit', '-q', '-am', 'status back to proposed');
    refused(root, /status is not FROZEN/);
  }
});

test('INVALID: a started marker that cannot be read, or one half written, counts as an earlier start', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  for (const [name, text] of [['started.json', '{not json'], ['started.json.tmp', '{}']]) {
    const {root} = stageARepository(t);
    fs.mkdirSync(path.join(root, FILES.out), {recursive: true});
    fs.writeFileSync(path.join(root, FILES.out, name), text);
    const result = runHeldout({root, dataDir: store, now: run, resamples: 500});
    assert.equal(result.label, 'INVALID');
    assert.match(result.invalidCauses[0], /^an earlier run started at unknown/);
  }
});

test('the attempt log keeps an earlier fetch: a month refetched after publication is still INVALID if first fetched before', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z'), copy = tmp(t, 'heldout-copy-');
  fs.cpSync(store, copy, {recursive: true});
  assert.ok(attemptLogs(copy).length >= 1, 'the held-out fetch keeps an attempt log');
  // Fetched before publication, then fetched again after it: the bound receipts are all late enough, the log is not.
  writeTestStore(copy, {range: HELDOUT, source: SOURCE, months: ['2026-11'], rowsFor: sharedRows, now: PUBLISHED - DAY});
  writeTestStore(copy, {range: HELDOUT, source: SOURCE, months: ['2026-11'], rowsFor: sharedRows, now: PUBLISHED + DAY});
  assert.equal(storeCompleteness(copy, HELDOUT).usable, true, 'the store itself is complete and its attempt logs are not strays');
  const review = receiptsReview(copy, PUBLISHED);
  assert.ok(review.late.length > 0 && review.late.every(entry => entry.startsWith('attempts/')), review.late.slice(0, 3).join());
  const {root} = stageARepository(t);
  const result = runHeldout({root, dataDir: copy, now: run, resamples: 500});
  assert.equal(result.label, 'INVALID');
  assert.match(result.invalidCauses[0], /receipt\(s\) not later than the publication time \(attempts\//);
});

test('receipts: late in either field alone is late; failed attempts and a missing log are deviations, not causes', t => {
  const store = heldoutStore(t), copy = tmp(t, 'heldout-copy-');
  fs.cpSync(store, copy, {recursive: true});
  const log = attemptLogs(copy)[0], at = iso(PUBLISHED + DAY);
  const base = {url: 'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=60', sha256: 'a'.repeat(64), rowCount: 0, attempts: 1, status: 200};
  const date = t2 => new Date(t2).toUTCString();
  assert.deepEqual(receiptsReview(copy, PUBLISHED).late, []);
  fs.appendFileSync(log, JSON.stringify({...base, receivedAt: PUBLISHED + DAY, httpDate: date(PUBLISHED)}) + '\n');
  assert.equal(receiptsReview(copy, PUBLISHED).late.length, 1, 'an HTTP Date at the publication time is not later');
  fs.appendFileSync(log, JSON.stringify({...base, receivedAt: PUBLISHED, httpDate: date(PUBLISHED + DAY)}) + '\n');
  assert.equal(receiptsReview(copy, PUBLISHED).late.length, 2, 'a receive time at the publication time is not later');
  fs.appendFileSync(log, JSON.stringify({...base, receivedAt: PUBLISHED + DAY, httpDate: null}) + '\n');
  assert.equal(receiptsReview(copy, PUBLISHED).late.length, 3, 'an answer without an HTTP Date is not dated');
  const clean = tmp(t, 'heldout-copy-');
  fs.cpSync(store, clean, {recursive: true});
  fs.appendFileSync(attemptLogs(clean)[0], JSON.stringify({url: base.url, at: PUBLISHED + DAY, httpDate: null, status: 503, error: 'HTTP 503'}) + '\n');
  const review = receiptsReview(clean, PUBLISHED);
  assert.deepEqual(review.late, []);
  assert.match(review.deviations.join('\n'), /failed attempt: attempts\/.* \(HTTP 503\)/);
  fs.rmSync(path.join(clean, 'attempts'), {recursive: true});
  assert.match(receiptsReview(clean, PUBLISHED).deviations.join('\n'), /the store holds no attempt log/);
  assert.equal(at.length > 0, true);
});

test('INVALID: the manifest changed while the run read it; a failed exact check reaches the label; the seed is pinned', t => {
  const store = heldoutStore(t), run = Date.parse('2026-12-03T00:00:00Z');
  {
    const {root} = stageARepository(t), copy = tmp(t, 'heldout-copy-');
    fs.cpSync(store, copy, {recursive: true});
    const result = runHeldout({root, dataDir: copy, now: run, resamples: 500,
      afterLoad: () => fs.appendFileSync(path.join(copy, 'manifest.json'), '\n')});
    assert.equal(result.label, 'INVALID');
    assert.deepEqual(result.invalidCauses, ['the store\'s manifest or attempt logs changed while the run read it']);
    assert.ok(result.computedLabel, 'the label the run computed is kept beside INVALID');
  }
  {
    const {root} = stageARepository(t);
    let calls = 0;
    const engine = (...args) => { const e = runEngine(...args); return calls++ === 3 ? {...e, fills: e.fills + 1} : e; };
    const result = runHeldout({root, dataDir: store, now: run, resamples: 500, engine});
    assert.equal(result.label, 'INVALID');
    assert.match(result.invalidCauses.join(), /the exact check failed: H3: fills/);
    assert.equal(result.seed, 20261118);
    assert.equal(SEED, 20261118);
  }
});

test('the exact check: outside the tolerance, a fill count, a refusal on one side, a different refusal; inside passes', () => {
  const ran = {valid: true, invalidReason: null, finalValue: 1000, fills: 4};
  const check = engine => { const exact = {compared: 0, refusedByBoth: 0, maxRelativeDifference: 0, problems: []}; compareWindow('H0', ran, engine, exact); return exact; };
  assert.deepEqual(check({...ran, finalValue: 1000 * (1 + EXACT_TOLERANCE / 2)}).problems, []);
  assert.match(check({...ran, finalValue: 1000 * (1 + 10 * EXACT_TOLERANCE)}).problems.join(), /finalValue/);
  assert.match(check({...ran, fills: 5}).problems.join(), /fills 4 \(fast\) against 5/);
  assert.match(check({valid: false, invalidReason: 'x'}).problems.join(), /the engine refused \(x\), the fast simulator ran/);
  const refused = {valid: false, invalidReason: 'insufficient warmup'}, exact = {compared: 0, refusedByBoth: 0, maxRelativeDifference: 0, problems: []};
  compareWindow('H0', refused, {valid: false, invalidReason: 'other'}, exact);
  assert.equal(exact.problems.length, 1);
  compareWindow('H1', refused, refused, exact);
  assert.equal(exact.refusedByBoth, 1);
  // Through evaluate, a disagreement on one window is an INVALID cause.
  let calls = 0;
  const result = evaluate({market: syntheticHeldout(), setting: SETTING, costs: COSTS, resamples: 200,
    engine: (...args) => { const e = runEngine(...args); return calls++ === 0 ? {...e, finalValue: e.finalValue * (1 + 1e-6)} : e; }});
  assert.match(result.invalid.join(), /the exact check failed: H0: finalValue/);
});

test('evaluate: the label and the reading read the right series; every derived run is recorded in full', () => {
  const result = evaluate({market: syntheticHeldout(), setting: SETTING, costs: COSTS, resamples: 2000});
  const column = key => Float64Array.from(result.perWindow.map(w => (w.valid ? w[key] : NaN)));
  assert.equal(result.means.fee10, mean(column('rFee10')));
  assert.equal(result.means.fee40, mean(column('rFee40')));
  assert.equal(result.means.delay, mean(column('rDelay')));
  assert.equal(result.means.sign, mean(column('rSign')));
  const expected = labelOf({n: result.test.n, mean: result.test.mean, p: result.test.p, meanFee10: mean(column('rFee10')), meanDelay: mean(column('rDelay'))});
  assert.equal(result.computedLabel, expected.computedLabel);
  assert.deepEqual(result.failedChecks, expected.failedChecks);
  const fit = buyAndHoldReading({r: column('r'), b: column('b'), k: 1, minValidWindows: 12, resamples: 2000, seed: 20261118});
  for (const key of ['n', 'intercept', 'slope']) assert.equal(result.reading[key], fit.fit[key]);
  assert.equal(result.reading.p, fit.p);
  assert.equal(result.reading.reading, fit.reading, 'the contract\'s rule and stats.mjs agree with k 1 and 12 windows');
  assert.equal(result.test.pResample, confirmationP(column('r'), {resamples: 2000, seed: 20261118}).pResample);
  // The best two, by value, descending.
  const values = [...column('r')].filter(x => x === x).sort((a, b) => b - a);
  assert.equal(result.reported.meanWithoutBestTwo, mean(Float64Array.from(values.slice(2))));
  const total = values.reduce((a, b) => a + b, 0);
  assert.equal(result.reported.shareOfGainFromBestTwo, total > 0 ? (values[0] + values[1]) / total : NaN);
  // Each valid window carries fills, fees, time in market and drawdown for every derived run, and the derivations.
  for (const w of result.perWindow.filter(row => row.valid))
    for (const key of ['fee10', 'fee40', 'delay', 'sign'])
      for (const field of ['returnPct', 'fills', 'fees', 'maxDrawdownPct', 'exposure']) assert.ok(field in w.at[key], `${w.name} ${key} ${field}`);
  assert.deepEqual(result.derived.fee10, {setting: SETTING, costs: {...COSTS, feeBps: 10}});
  assert.deepEqual(result.derived.fee40, {setting: SETTING, costs: {...COSTS, feeBps: 40}});
  assert.deepEqual(result.derived.delay, {setting: SETTING, costs: COSTS, options: {delayed: true}});
  assert.deepEqual(result.derived.sign, {id: 'P-h5-l10-b160-s0', setting: {...SETTING, reversal: false}, costs: COSTS});
});

test('evaluate: the coverage floor is exactly 90% of shared minutes, and a window refused for warmup keeps its b', () => {
  const market = syntheticHeldout(), windows = heldoutWindows(), expected = 28 * 1440, floor = Math.ceil(0.9 * expected);
  const shared = w => {
    const btc = new Set(market.BTC.time.filter(t => t >= w.start && t <= w.end));
    return market.LINK.time.filter(t => t >= w.start && t <= w.end && btc.has(t));
  };
  // H2 keeps exactly the floor of shared minutes, H3 one fewer: drop LINK minutes until they do.
  const drop = new Set();
  for (const [w, keep] of [[windows[2], floor], [windows[3], floor - 1]]) shared(w).slice(keep).forEach(t => drop.add(t));
  // H5: no data in the hour before it, so the rule is refused for warmup while the comparison account still runs.
  const gap = t => t > windows[5].start - 61 * MINUTE && t < windows[5].start;
  for (const asset of ['BTC', 'LINK']) {
    const keep = market[asset].time.map(t => !(asset === 'LINK' && drop.has(t)) && !gap(t));
    market[asset] = {time: market[asset].time.filter((_, i) => keep[i]), close: market[asset].close.filter((_, i) => keep[i])};
  }
  const result = evaluate({market, setting: SETTING, costs: COSTS, resamples: 200, exactCheck: false});
  assert.equal(WINDOWS.minSharedFraction, 0.9);
  assert.equal(result.perWindow[2].shared, floor);
  assert.equal(result.perWindow[2].aboveFloor, true);
  assert.equal(result.perWindow[3].reason, 'insufficient shared coverage');
  assert.equal(result.perWindow[5].reason, 'insufficient warmup');
  assert.equal(result.series.default[5], null);
  assert.ok(Number.isFinite(result.series.b[5]), 'b is defined on a window above the floor that the rule could not run');
});

test('the run reads closes from 2025-09-30T23:00Z on, and nothing earlier', t => {
  const store = heldoutStore(t);
  assert.equal(iso(FIRST_CLOSE_READ), '2025-09-30T23:00:00.000Z');
  const all = loadSeries(store, 'BTC', {range: HELDOUT}), read = loadSeries(store, 'BTC', {range: HELDOUT, fromClose: FIRST_CLOSE_READ});
  assert.ok(all.time[0] < FIRST_CLOSE_READ && read.time[0] >= FIRST_CLOSE_READ);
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

test('exploration behaviour kept: fetchCandles(null) is refused before any request; writeTestStore refuses months null', async t => {
  await assert.rejects(fetchCandles(null), TypeError);
  assert.throws(() => writeTestStore(tmp(t), {source: LOOPBACK_SOURCE, rowsFor: () => [], months: null}), /months must be/);
});

test('a link to another range\'s store is that store: fetchHeldout refuses a link to .research-data, fetchCandles one to .heldout-data', async t => {
  const dir = tmp(t), explorationStore = path.resolve(EXPLORATION.dir), heldoutStoreDir = path.resolve(HELDOUT.dir);
  fs.mkdirSync(explorationStore, {recursive: true});
  fs.symlinkSync(explorationStore, path.join(dir, 'to-exploration'));
  await assert.rejects(fetchHeldout({dir: path.join(dir, 'to-exploration'), fetchImpl: never}), /is the exploration store .* or inside it/);
  await assert.rejects(fetchHeldout({dir: path.join(dir, 'to-exploration', 'sub'), fetchImpl: never}), /is the exploration store .* or inside it/);
  // .heldout-data may not exist: a link to where it would be is still found out once it exists; here, a link to a
  // directory inside a would-be store path is compared by its resolved path.
  await assert.rejects(fetchCandles({from: '2025-09-01', to: '2025-09-02', dir: path.join(heldoutStoreDir, 'x'), fetchImpl: never}),
    /is the held-out store .* or inside it/);
  assert.equal(fs.existsSync(heldoutStoreDir), false, 'no held-out store was created in the working directory');
});
