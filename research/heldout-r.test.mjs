// Tests for the held-out test of R-h5-l10-b160-s0 (research/heldout-r.mjs, research/HOLDOUT_R.md). Hermetic:
// synthetic data only; every command runs against a temporary git repository (with a bare "origin" beside it) and a
// clock the test gives, except one test, "the commands refuse today, before any request or any file", which runs the
// commands of this checkout with the real clock (Date.now()). That test expects the draft rules and a clock before
// RUN_AFTER, so it fails once either changes; research/HOLDOUT_R_AMENDMENTS_PROPOSED.md (A6 d) proposes its
// replacement at the freeze. Every candle request goes to a stub exchange on a loopback port. A guard installed below
// refuses, and records, any request or socket to a host that is not loopback, and the last test checks that none
// was attempted and that this checkout's output files are as they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import net from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXPLORATION, HELDOUT_R, RANGES, bucketAllowed, checkRange, earlyInReceipts, earlyReceipts, loadSeries, monthPaths,
  publicManifest, rangeMonths, readManifest, readMonth, receiptsFromExchange, receiptsSummary, storeCompleteness,
  explorationMonths} from './dataset.mjs';
import {fetchCandles} from './fetch-candles.mjs';
import {REFERENCE_ENGINE, localGates, mainGates, openHeldout, runOnceGates} from './heldout-gate.mjs';
import {REFERENCE_ENGINE as STUDY_REFERENCE_ENGINE} from './study.mjs';
import {protocolWindows, MINUTE, DAY} from './windows.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {BAR, DATA_DIR, HELDOUT_PROTOCOL, MODULES, OUT, RULES_FILE, RUN_AFTER, SETTING, SETTING_ID, evaluate, gates, labelOf,
  rulesFrozen, runCommand, fetchCommand, uncommittedFiles} from './heldout-r.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const utc = text => Date.parse(text);
const tmp = t => { const dir = mkdtempSync(join(tmpdir(), 'heldout-r-')); t.after(() => rmSync(dir, {recursive: true, force: true})); return dir; };
const quiet = () => {};
// "Today" for these tests. Every test gives its clock, except the one named in the header, which reads Date.now().
const TODAY = utc('2026-12-12T00:00:00Z');

// ---------------------------------------------------------------------------------------------------------------
// The offline guard. In this process, a fetch() to a host that is not loopback is refused before it is sent, and so
// is a TCP or TLS socket to one (net.Socket.prototype.connect, which fetch and tls also use). Each attempt is
// recorded in `contacted`; the last test of this file requires it to be empty.
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const contacted = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!LOOPBACK_HOSTS.has(url.hostname.replace(/^\[|\]$/g, ''))) {
    contacted.push(`fetch ${url.origin}`);
    throw new Error(`offline test: a request to ${url.origin} was refused`);
  }
  return realFetch(input, init);
};
const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = first !== null && typeof first === 'object' ? first : {port: first, host: typeof args[1] === 'string' ? args[1] : undefined};
  if (options.path === undefined) {
    const host = String(options.host ?? 'localhost').replace(/^\[|\]$/g, '');
    if (!LOOPBACK_HOSTS.has(host)) {
      contacted.push(`socket ${host}:${options.port}`);
      process.nextTick(() => this.destroy(new Error(`offline test: a connection to ${host} was refused`)));
      return this;
    }
  }
  return realConnect.apply(this, args);
};
// Child processes are outside the guard above. The gate's git commands (git fetch among them) inherit this
// variable, which lets git use no transport but local files; every fixture's origin is a local bare repository.
process.env.GIT_ALLOW_PROTOCOL = 'file';
// This checkout's output files as they were when the tests began: no test may create one.
const OUTPUTS_AT_START = Object.values(OUT).map(path => existsSync(join(ROOT, path)));

// ---------------------------------------------------------------------------------------------------------------
// Temporary repositories. Each holds a copy of every file of MODULES, committed and pushed to a bare "origin" beside
// it, so the commands' git checks read the copy, never this checkout. Commits carry a fixed date.
const GIT_ENV = {...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid'};
const gitAt = (cwd, date, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: {...GIT_ENV, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date}});
const DRAFT_STATUS = /^> \*\*Status: DRAFT, not frozen, not run\.\*\*/m;
function frozenRules(text) {
  const frozen = text.replace(DRAFT_STATUS, '> **Status: FROZEN (a test fixture, not an approval).**');
  assert.notEqual(frozen, text, 'the rules file no longer starts with the draft status line this fixture replaces');
  return frozen;
}
function fixtureRepo(t, {frozen = true, date = '2027-01-01T00:00:00Z'} = {}) {
  const base = tmp(t), origin = join(base, 'origin.git'), root = join(base, 'repo');
  gitAt(base, date, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
  gitAt(base, date, 'init', '--quiet', '--initial-branch=main', root);
  for (const file of MODULES) {
    mkdirSync(dirname(join(root, file)), {recursive: true});
    copyFileSync(join(ROOT, file), join(root, file));
  }
  if (frozen) writeFileSync(join(root, RULES_FILE), frozenRules(readFileSync(join(ROOT, RULES_FILE), 'utf8')));
  const git = (...args) => gitAt(root, date, ...args);
  git('add', '--', ...MODULES);
  git('commit', '--quiet', '-m', 'fixture');
  git('remote', 'add', 'origin', origin);
  git('push', '--quiet', 'origin', 'main');
  return {base, root, origin, git, gitOn: (when, ...args) => gitAt(root, when, ...args)};
}
const outputs = root => Object.values(OUT).filter(path => existsSync(join(root, path)));

// A stub exchange on a loopback port: answers /products/<ASSET>-USD/candles with one row per minute bucket it asks
// for (newest first, as the exchange answers), on a smooth made-up price path, and records every request. The Date
// header follows `clock`.
async function stubExchange(t, {clock = () => TODAY} = {}) {
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1'), match = /^\/products\/(BTC|LINK)-USD\/candles$/.exec(url.pathname);
    const start = Date.parse(url.searchParams.get('start')), end = Date.parse(url.searchParams.get('end'));
    requests.push({asset: match?.[1], start, end});
    if (!match || !Number.isFinite(start) || !Number.isFinite(end)) { response.writeHead(404); response.end('[]'); return; }
    const rows = [];
    for (let t = end; t >= start; t -= MINUTE) {
      const m = t / MINUTE, close = (match[1] === 'BTC' ? 60000 : 15) * (1 + 0.004 * Math.sin(m / 37) + 0.002 * Math.sin(m / 911));
      rows.push([t / 1000, close * 0.999, close * 1.001, close, close, 1]);
    }
    response.writeHead(200, {'content-type': 'application/json', date: new Date(clock()).toUTCString()});
    response.end(JSON.stringify(rows));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return {baseUrl: `http://127.0.0.1:${server.address().port}/`, requests};
}

test('the offline guard refuses every host but loopback (checked on its own attempts, which are then cleared)', async t => {
  const before = contacted.length;
  await assert.rejects(fetch('https://api.exchange.coinbase.com/products/BTC-USD/candles'), /offline test: a request to https:\/\/api\.exchange\.coinbase\.com/);
  const socket = net.connect({host: '192.0.2.1', port: 443});              // TEST-NET-1: never routed
  const error = await new Promise(resolve => socket.on('error', resolve));
  assert.match(error.message, /offline test: a connection to 192\.0\.2\.1 was refused/);
  assert.deepEqual(contacted.slice(before), ['fetch https://api.exchange.coinbase.com', 'socket 192.0.2.1:443']);
  contacted.length = before;                                              // the guard's own check is not a contact
  const stub = await stubExchange(t);
  const response = await fetch(`${stub.baseUrl}products/BTC-USD/candles?granularity=60&start=2027-08-04T00:00:00.000Z&end=2027-08-04T00:01:00.000Z`);
  assert.equal((await response.json()).length, 2);
  assert.equal(stub.requests.length, 1);
  assert.equal(contacted.length, before);
});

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

// The original test (as at 59d3966), unchanged: the commands of this checkout, with the default root and the real
// clock. They refuse on the local gates (too early, not frozen) before any git fetch or request; the offline guard
// above would refuse a request anyway. The fixture version below adds a stub that counts requests.
test('the commands refuse today, before any request or any file', async () => {
  const before = Object.values(OUT).map(path => existsSync(join(ROOT, path)));
  await assert.rejects(fetchCommand({now: Date.now(), log: quiet}), /fetch refused: too early.*not frozen/);
  await assert.rejects(runCommand({now: Date.now(), log: quiet}), /run refused: too early.*not frozen/);
  // Even with the clock past the end, the draft rules refuse.
  await assert.rejects(runCommand({now: RUN_AFTER + DAY, log: quiet}), /run refused: .*not frozen/);
  assert.deepEqual(Object.values(OUT).map(path => existsSync(join(ROOT, path))), before);
});

// Added beside the original above: the same refusals in a fixture repository, with a stub exchange that counts
// requests, and the fetch also refused past the end.
test('the commands refuse today in a fixture repository with the draft rules, before any request or any file', async t => {
  // A repository holding the rules as they stand (draft), today's clock, and a stub exchange that counts requests.
  const {root} = fixtureRepo(t, {frozen: false}), stub = await stubExchange(t);
  const before = Object.values(OUT).map(path => existsSync(join(root, path)));
  await assert.rejects(fetchCommand({root, now: TODAY, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0}), /fetch refused: too early.*not frozen/);
  await assert.rejects(runCommand({root, now: TODAY, log: quiet}), /run refused: too early.*not frozen/);
  // Even with the clock past the end, the draft rules refuse.
  await assert.rejects(runCommand({root, now: RUN_AFTER + DAY, log: quiet}), /run refused: .*not frozen/);
  await assert.rejects(fetchCommand({root, now: RUN_AFTER + DAY, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0}), /fetch refused: .*not frozen/);
  assert.deepEqual(Object.values(OUT).map(path => existsSync(join(root, path))), before);
  assert.equal(stub.requests.length, 0);
  assert.equal(existsSync(join(root, '.research-heldout-r')), false);
});

test('a run that starts writes its marker and its record in its own repository, whatever happens, and never runs twice', async t => {
  const {root} = fixtureRepo(t);
  // Frozen rules, committed modules, the clock past the end, but no store: the run starts, then records INVALID.
  const record = await runCommand({root, now: RUN_AFTER + DAY, workers: 0, log: quiet});
  assert.equal(record.label, 'INVALID');
  assert.match(record.cause, /no manifest/);
  assert.equal(record.startedAt, new Date(RUN_AFTER + DAY).toISOString());
  assert.ok(Date.parse(record.finishedAt) >= RUN_AFTER + DAY);
  assert.deepEqual(outputs(root).sort(), Object.values(OUT).sort());
  const written = JSON.parse(readFileSync(join(root, OUT.record), 'utf8'));
  assert.equal(written.label, 'INVALID');
  assert.deepEqual(written.code.modules.map(m => m.file), [...MODULES]);
  assert.match(readFileSync(join(root, OUT.report), 'utf8'), /## Label: \*\*INVALID\*\*/);
  // One look only.
  await assert.rejects(runCommand({root, now: RUN_AFTER + 2 * DAY, workers: 0, log: quiet}), /run refused: .*exists/);
});

// Amended in place (the original, at 59d3966, called fetchCandles and the store readers for HELDOUT_R with no access,
// through an in-process fetchImpl stub). The library now refuses HELDOUT_R without the access openHeldout issues, so
// every original assertion is kept here with an access from a frozen fixture and a stub exchange on a loopback
// port. The test after it checks that the original form, no access, is now refused before any request.
test('fetching the held-out range: its own bounds, its own store, refused as the exploration store', async t => {
  const {root} = fixtureRepo(t), access = openHeldout({purpose: 'fetch', root, now: RUN_AFTER + DAY});
  const dir = tmp(t), stub = await stubExchange(t);
  const run = options => fetchCandles({dir, range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet,
    assets: ['BTC'], ...options});
  await assert.rejects(run({from: '2025-09-29', to: '2025-10-01'}), /before the held-out .* range/);
  await assert.rejects(run({from: '2027-08-01', to: '2027-08-05'}), /reaches the reserved range beyond the held-out/);
  await assert.rejects(run({range: {...HELDOUT_R}}), /Unknown range/);
  assert.equal(stub.requests.length, 0);
  const summary = await run({from: '2025-09-30', to: '2025-10-01'});
  assert.equal(summary.assets.BTC.rows, 1440);
  assert.ok(stub.requests.every(r => r.start >= HELDOUT_R.from && r.end < HELDOUT_R.to));
  assert.deepEqual(readManifest(dir, HELDOUT_R, access).bounds, {from: '2025-09-30T00:00:00.000Z', to: '2027-08-04T00:00:00.000Z'});
  // The same store read as the exploration's is refused, and the exploration fetcher refuses to write into it.
  assert.throws(() => readManifest(dir), /other bounds/);
  assert.throws(() => loadSeries(dir, 'BTC'), /other bounds/);
  await assert.rejects(fetchCandles({dir, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet,
    assets: ['BTC'], from: '2025-09-01', to: '2025-09-02'}), /other bounds/);
  const series = loadSeries(dir, 'BTC', {range: HELDOUT_R, access});
  assert.equal(series.time.length, 1440);
  assert.equal(series.time[0], HELDOUT_R.from + MINUTE);
  // One day is not the whole range.
  assert.equal(storeCompleteness(dir, HELDOUT_R, access).complete, false);
});

test('the original form of the held-out fetch, with no access and an in-process stub, is now refused before any request', async t => {
  const dir = tmp(t), requests = [];
  const fetchImpl = async url => { requests.push(url); return new Response('[]', {status: 200}); };
  const run = options => fetchCandles({dir, range: HELDOUT_R, baseUrl: 'http://127.0.0.1:9/', pauseMs: 0, log: quiet,
    fetchImpl, assets: ['BTC'], ...options});
  const refused = /refused without the access that openHeldout in research\/heldout-gate\.mjs issues/;
  await assert.rejects(run({from: '2025-09-30', to: '2025-10-01'}), refused);
  assert.throws(() => readManifest(dir, HELDOUT_R), refused);
  assert.throws(() => loadSeries(dir, 'BTC', {range: HELDOUT_R}), refused);
  assert.throws(() => storeCompleteness(dir, HELDOUT_R), refused);
  assert.deepEqual(requests, []);
});

test('the library refuses the held-out range without the access openHeldout issues; the exploration range needs none', async t => {
  const {root} = fixtureRepo(t), stub = await stubExchange(t), dir = tmp(t);
  const access = openHeldout({purpose: 'fetch', root, now: RUN_AFTER + DAY});
  assert.ok(Object.isFrozen(access));
  assert.equal(access.test, true);                       // another repository and a given clock
  assert.equal(access.purpose, 'fetch');
  const day = {assets: ['BTC'], baseUrl: stub.baseUrl, pauseMs: 0, log: quiet};
  await fetchCandles({dir, range: HELDOUT_R, access, from: '2025-09-30', to: '2025-10-01', ...day});
  const requests = stub.requests.length, entry = readManifest(dir, HELDOUT_R, access).assets.BTC.months['2025-09'];
  const refused = /refused without the access that openHeldout in research\/heldout-gate\.mjs issues/;
  // No access, a copy of one (however exact), or a made-up one: every reader and the fetcher refuse.
  for (const bad of [undefined, null, {...access}, Object.freeze({...access}), {purpose: 'fetch', test: false}]) {
    assert.throws(() => readManifest(dir, HELDOUT_R, bad), refused);
    assert.throws(() => readMonth(dir, 'BTC', '2025-09', entry, HELDOUT_R, bad), refused);
    assert.throws(() => loadSeries(dir, 'BTC', {range: HELDOUT_R, access: bad}), refused);
    assert.throws(() => storeCompleteness(dir, HELDOUT_R, bad), refused);
    assert.throws(() => receiptsFromExchange(dir, HELDOUT_R, bad), refused);
    assert.throws(() => receiptsSummary(dir, HELDOUT_R, bad), refused);
    assert.throws(() => publicManifest(dir, HELDOUT_R, bad), refused);
    await assert.rejects(fetchCandles({dir, range: HELDOUT_R, access: bad, from: '2025-10-01', to: '2025-10-02', ...day}), refused);
  }
  // The default exchange URL with no access: refused before any request.
  await assert.rejects(fetchCandles({dir: tmp(t), range: HELDOUT_R, log: quiet, from: '2025-10-01', to: '2025-10-02'}), refused);
  // An access opened for a run does not fetch. A test access does not fetch from the exchange, and reaches no
  // directory inside this checkout.
  const forRun = openHeldout({purpose: 'run', root, now: RUN_AFTER + DAY});
  await assert.rejects(fetchCandles({dir, range: HELDOUT_R, access: forRun, from: '2025-10-01', to: '2025-10-02', ...day}),
    /only with an access opened for a fetch/);
  await assert.rejects(fetchCandles({dir: tmp(t), range: HELDOUT_R, access, log: quiet, from: '2025-10-01', to: '2025-10-02'}),
    /a test access fetches from a loopback host only; refused: https:\/\/api\.exchange\.coinbase\.com/);
  assert.throws(() => readManifest(join(ROOT, '.research-heldout-r'), HELDOUT_R, access), /lies inside this checkout/);
  assert.throws(() => openHeldout({purpose: 'read', root, now: RUN_AFTER + DAY}), /purpose must be one of fetch, run/);
  assert.equal(stub.requests.length, requests);
  // With the access the readers work; the exploration range needs none and ignores one.
  assert.equal(loadSeries(dir, 'BTC', {range: HELDOUT_R, access}).time.length, 1440);
  assert.equal(readManifest(tmp(t)), null);
  assert.equal(readManifest(tmp(t), EXPLORATION, null), null);
});

test('FROZEN is tied to main: HEAD must be origin/main or an ancestor, and the rules the same blob as there', t => {
  const now = RUN_AFTER + DAY, date = '2027-01-01T00:00:00Z';
  const notOnMain = /HEAD \([0-9a-f]{40}\) is not origin\/main \([0-9a-f]{40}\) or an ancestor of it/;
  const otherRules = /research\/HOLDOUT_R\.md at HEAD \(blob [0-9a-f]{40}\) is not the one on origin\/main \(blob [0-9a-f]{40}\)/;
  {
    // A commit that is not on main yet; once pushed, the gate opens, and the access names HEAD.
    const {root, git} = fixtureRepo(t);
    writeFileSync(join(root, 'notes.txt'), 'not pushed\n');
    git('add', 'notes.txt');
    git('commit', '--quiet', '-m', 'local commit');
    assert.throws(() => openHeldout({purpose: 'fetch', root, now}), notOnMain);
    git('push', '--quiet', 'origin', 'main');
    assert.equal(openHeldout({purpose: 'fetch', root, now}).head, git('rev-parse', 'HEAD').trim());
  }
  {
    // A freeze written locally while main still holds the draft: both checks refuse.
    const {root, git} = fixtureRepo(t, {frozen: false});
    writeFileSync(join(root, RULES_FILE), frozenRules(readFileSync(join(root, RULES_FILE), 'utf8')));
    git('commit', '--quiet', '-am', 'freeze locally');
    assert.throws(() => openHeldout({purpose: 'run', root, now}), error => notOnMain.test(error.message) && otherRules.test(error.message));
  }
  {
    // HEAD is an ancestor of main, but main changed the rules since: the blob check alone refuses.
    const {base, origin, root} = fixtureRepo(t), other = join(base, 'other');
    gitAt(base, date, 'clone', '--quiet', origin, other);
    writeFileSync(join(other, RULES_FILE), readFileSync(join(other, RULES_FILE), 'utf8') + '\nA line added on main later.\n');
    gitAt(other, date, 'commit', '--quiet', '-am', 'rules changed on main');
    gitAt(other, date, 'push', '--quiet', 'origin', 'main');
    assert.throws(() => openHeldout({purpose: 'run', root, now}), error => otherRules.test(error.message) && !notOnMain.test(error.message));
  }
  {
    // No main to fetch: refused. Too early: refused without reaching the remote at all.
    const {root, git} = fixtureRepo(t);
    git('remote', 'set-url', 'origin', join(root, 'no-such-remote.git'));
    assert.throws(() => openHeldout({purpose: 'fetch', root, now}), /could not fetch main from origin \(.+\), so HEAD cannot be checked against it/);
    assert.throws(() => openHeldout({purpose: 'fetch', root, now: TODAY}), error => /too early/.test(error.message) && !/could not fetch/.test(error.message));
  }
  assert.deepEqual(mainGates({fetchError: 'x'}), ['could not fetch main from origin (x), so HEAD cannot be checked against it']);
  assert.deepEqual(mainGates({head: 'a', main: 'b', headOnMain: true, rulesAtHead: 'c', rulesOnMain: 'c'}), []);
  assert.equal(mainGates({head: 'a', main: 'b', headOnMain: true, rulesAtHead: null, rulesOnMain: null}).length, 1);
});

test('a change git does not show is refused: assume-unchanged, skip-worktree, and bytes that are not the blob at HEAD', t => {
  const now = RUN_AFTER + DAY, file = 'research/stats.mjs';
  const hidden = /marked assume-unchanged or skip-worktree, so git does not compare them: research\/stats\.mjs/;
  const differs = /the bytes on disk are not the blob at HEAD: research\/stats\.mjs/;
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    const {root, git} = fixtureRepo(t);
    git('update-index', flag, file);
    // Flagged but unchanged: still refused, since git would not show a later change.
    assert.throws(() => openHeldout({purpose: 'run', root, now}), error => hidden.test(error.message) && !differs.test(error.message));
    writeFileSync(join(root, file), readFileSync(join(root, file), 'utf8') + '\n// a hidden change\n');
    // `git diff` does not see it, which is all the gate used to ask.
    assert.deepEqual(uncommittedFiles(MODULES, root), []);
    assert.throws(() => openHeldout({purpose: 'run', root, now}), error => hidden.test(error.message) && differs.test(error.message));
    assert.throws(() => openHeldout({purpose: 'fetch', root, now}), differs);
  }
  assert.deepEqual(localGates({flagged: [], differsFromHead: [], engineSha256: REFERENCE_ENGINE.sha256}), []);
  assert.deepEqual(runOnceGates({startedFiles: [], startedCommits: []}), []);
  assert.equal(runOnceGates({startedFiles: [OUT.started], startedCommits: ['a'.repeat(40)]}).length, 2);
});

test('engine.js is pinned to the engine at commit 6f6b693, and research/PROTOCOL.md is gated and hashed', async t => {
  const now = RUN_AFTER + DAY;
  assert.deepEqual(REFERENCE_ENGINE, STUDY_REFERENCE_ENGINE);
  assert.ok(MODULES.includes('research/PROTOCOL.md') && MODULES.includes('research/heldout-gate.mjs'));
  {
    // Another engine, committed and on main: every git check holds, the pin refuses.
    const {root, git} = fixtureRepo(t);
    writeFileSync(join(root, 'engine.js'), readFileSync(join(root, 'engine.js'), 'utf8') + '\n// another engine\n');
    git('commit', '--quiet', '-am', 'another engine');
    git('push', '--quiet', 'origin', 'main');
    // The pin is the only reason.
    const only = new RegExp(`^run refused: engine\\.js is not the engine at commit 6f6b693, the protocol's reference \\(SHA-256 [0-9a-f]{64}, expected ${REFERENCE_ENGINE.sha256}\\)$`);
    assert.throws(() => openHeldout({purpose: 'run', root, now}), error => only.test(error.message));
  }
  {
    // The protocol edited and not committed: refused like any module.
    const {root} = fixtureRepo(t);
    writeFileSync(join(root, 'research/PROTOCOL.md'), readFileSync(join(root, 'research/PROTOCOL.md'), 'utf8') + '\nAn edit.\n');
    assert.throws(() => openHeldout({purpose: 'fetch', root, now}), /not committed or modified: research\/PROTOCOL\.md/);
  }
  {
    // A run records the protocol's SHA-256 with the modules'.
    const {root} = fixtureRepo(t);
    const record = await runCommand({root, now, workers: 0, log: quiet});
    const protocol = record.code.modules.find(m => m.file === 'research/PROTOCOL.md');
    assert.equal(protocol.sha256, createHash('sha256').update(readFileSync(join(ROOT, 'research/PROTOCOL.md'))).digest('hex'));
  }
});

test('one look only, in any full clone: a run on record refuses fetch and run, and fetch refuses once a run has started', async t => {
  const now = RUN_AFTER + DAY, date = '2027-01-01T00:00:00Z';
  const {root, base, origin, git} = fixtureRepo(t), stub = await stubExchange(t);
  const fetchHere = where => fetchCommand({root: where, now, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0});
  await runCommand({root, now, workers: 0, log: quiet});              // no store: INVALID, but the run has started
  // The files in the working tree: the fetch refuses too, before any request.
  await assert.rejects(fetchHere(root), /fetch refused: a run has started: research\/results\/holdout-r\.json, .* exists/);
  // Committed, pushed, then deleted and the deletion committed: the history still refuses both.
  git('add', '--', ...Object.values(OUT));
  git('commit', '--quiet', '-m', 'the record');
  git('rm', '--quiet', '--', ...Object.values(OUT));
  git('commit', '--quiet', '-m', 'the record removed');
  git('push', '--quiet', 'origin', 'main');
  assert.deepEqual(outputs(root), []);
  const onRecord = /a run has started: commits reachable from HEAD or origin\/main touch research\/results\/holdout-r\.json or research\/HOLDOUT_R_RESULTS\.md or research\/results\/holdout-r\.started\.json \([0-9a-f]{12}, [0-9a-f]{12}\)/;
  assert.throws(() => openHeldout({purpose: 'fetch', root, now}), onRecord);
  await assert.rejects(runCommand({root, now, workers: 0, log: quiet}), onRecord);
  // A fresh clone checked out at the commit before the record: its own history is clean, origin/main's is not.
  const clone = join(base, 'clone');
  gitAt(base, date, 'clone', '--quiet', origin, clone);
  gitAt(clone, date, 'checkout', '--quiet', '--detach', 'HEAD~2');
  assert.deepEqual(outputs(clone), []);
  await assert.rejects(runCommand({root: clone, now, workers: 0, log: quiet}), /run refused: a run has started: commits reachable from HEAD or origin\/main/);
  await assert.rejects(fetchHere(clone), /fetch refused: a run has started: commits reachable from HEAD or origin\/main/);
  assert.equal(stub.requests.length, 0);
  // The started marker alone, once on record, is enough.
  const other = fixtureRepo(t);
  mkdirSync(join(other.root, 'research/results'), {recursive: true});
  writeFileSync(join(other.root, OUT.started), '{}\n');
  other.git('add', OUT.started);
  other.git('commit', '--quiet', '-m', 'a marker');
  other.git('rm', '--quiet', OUT.started);
  other.git('commit', '--quiet', '-m', 'the marker removed');
  other.git('push', '--quiet', 'origin', 'main');
  assert.throws(() => openHeldout({purpose: 'fetch', root: other.root, now}), /a run has started: commits reachable from HEAD or origin\/main/);
});

test('a shallow clone is refused, since its history cannot show a run that was committed and then deleted', async t => {
  const now = RUN_AFTER + DAY, date = '2027-01-01T00:00:00Z';
  const {root, base, origin, git} = fixtureRepo(t), stub = await stubExchange(t);
  // A run on record, then deleted, all on main: a full clone refuses on the history.
  await runCommand({root, now, workers: 0, log: quiet});
  git('add', '--', ...Object.values(OUT));
  git('commit', '--quiet', '-m', 'the record');
  git('rm', '--quiet', '--', ...Object.values(OUT));
  git('commit', '--quiet', '-m', 'the record removed');
  git('push', '--quiet', 'origin', 'main');
  const onRecord = /a run has started: commits reachable from HEAD or origin\/main touch/;
  const shallow = /the repository is a shallow clone, so its history cannot show whether a run has started/;
  // A clone of depth 1 holds only the deletion commit: its history alone would not show the run.
  const clone = join(base, 'shallow');
  gitAt(base, date, 'clone', '--quiet', '--depth', '1', `file://${origin}`, clone);
  assert.equal(gitAt(clone, date, 'rev-parse', '--is-shallow-repository').trim(), 'true');
  assert.equal(gitAt(clone, date, 'log', '--format=%H', 'HEAD', '--', ...Object.values(OUT)).trim(), '');
  for (const purpose of ['fetch', 'run'])
    assert.throws(() => openHeldout({purpose, root: clone, now}), error => shallow.test(error.message) && !/could not fetch/.test(error.message));
  await assert.rejects(fetchCommand({root: clone, now, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0}), shallow);
  await assert.rejects(runCommand({root: clone, now, workers: 0, log: quiet}), shallow);
  assert.deepEqual(outputs(clone), []);
  assert.equal(stub.requests.length, 0);
  // With the whole history fetched, the run on record refuses instead.
  gitAt(clone, date, 'fetch', '--quiet', '--unshallow');
  assert.throws(() => openHeldout({purpose: 'fetch', root: clone, now}), error => onRecord.test(error.message) && !shallow.test(error.message));
  assert.deepEqual(runOnceGates({shallow: true}).length, 1);
});

test('receipts received before RUN_AFTER or the freeze are refused: the fetcher does not reuse them, a run is INVALID', async t => {
  const HOUR = 60 * MINUTE, now = RUN_AFTER + DAY;
  {
    // A day of held-out candles fetched an hour before RUN_AFTER, into the fixture's store.
    const {root} = fixtureRepo(t), early = RUN_AFTER - HOUR, stub = await stubExchange(t, {clock: () => early});
    const access = openHeldout({purpose: 'fetch', root, now});
    assert.equal(access.notBefore, RUN_AFTER);                   // the freeze (2027-01-01) is earlier than RUN_AFTER
    const dir = join(root, DATA_DIR), day = {range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet, from: '2025-09-30', to: '2025-10-01'};
    await fetchCandles({dir, clock: () => early, ...day});
    assert.deepEqual(earlyReceipts(dir, HELDOUT_R, RUN_AFTER, access).map(({asset, month, early: n, receipts}) => [asset, month, n === receipts]),
      [['BTC', '2025-09', true], ['LINK', '2025-09', true]]);
    assert.deepEqual(earlyReceipts(dir, HELDOUT_R, early, access), []);
    // The fetcher will not keep those months, whatever its own clock says, and makes no request.
    const requests = stub.requests.length;
    await assert.rejects(fetchCandles({dir, clock: () => now, ...day}),
      /holds held-out months with receipts received before 2027-08-04T01:00:00\.000Z .*BTC 2025-09, 5 of 5, first 2027-08-04T00:00:00\.000Z.*refused, not reused or replaced/);
    await assert.rejects(fetchCommand({root, now, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0, clock: () => now}), /receipts received before/);
    assert.equal(stub.requests.length, requests);
    // The run starts, finds them, and records INVALID with the cause.
    const record = await runCommand({root, now, workers: 0, log: quiet});
    assert.equal(record.label, 'INVALID');
    assert.match(record.cause, /^receipts received before 2027-08-04T01:00:00\.000Z \(the later of RUN_AFTER and the freeze commit\): BTC 2025-09, 5 of 5, first 2027-08-04T00:00:00\.000Z; LINK 2025-09/);
    assert.equal(record.receiptsNotBefore, '2027-08-04T01:00:00.000Z');
  }
  {
    // Frozen after RUN_AFTER: receipts must also post-date the freeze commit.
    const freeze = '2027-08-10T00:00:00Z', {root} = fixtureRepo(t, {date: freeze}), stub = await stubExchange(t);
    const access = openHeldout({purpose: 'fetch', root, now: utc(freeze) + DAY});
    assert.equal(access.freezeTime, utc(freeze));
    assert.equal(access.notBefore, utc(freeze));
    const dir = join(root, DATA_DIR);
    await fetchCandles({dir, range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet, assets: ['BTC'],
      from: '2025-09-30', to: '2025-10-01', clock: () => RUN_AFTER + DAY});
    assert.equal(earlyReceipts(dir, HELDOUT_R, access.notBefore, access).length, 1);
  }
  // A Date header earlier than notBefore counts too, and a given clock is for loopback only.
  {
    const {root} = fixtureRepo(t), stub = await stubExchange(t, {clock: () => RUN_AFTER - DAY});
    const access = openHeldout({purpose: 'fetch', root, now}), dir = tmp(t);
    await fetchCandles({dir, range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet, assets: ['LINK'],
      from: '2025-09-30', to: '2025-10-01', clock: () => now});
    assert.deepEqual(earlyReceipts(dir, HELDOUT_R, RUN_AFTER, access).map(e => [e.asset, e.first]), [['LINK', '2027-08-03T01:00:00.000Z']]);
    await assert.rejects(fetchCandles({dir: tmp(t), clock: () => now, log: quiet, from: '2025-09-01', to: '2025-09-02'}),
      /a given clock is for a loopback test server only/);
  }
});

test('a held-out month the fetcher would fetch again is refused when its receipts on disk are early, so they are not overwritten', async t => {
  const HOUR = 60 * MINUTE, now = RUN_AFTER + DAY, early = RUN_AFTER - HOUR;
  const {root} = fixtureRepo(t), stub = await stubExchange(t, {clock: () => early});
  const access = openHeldout({purpose: 'fetch', root, now}), dir = join(root, DATA_DIR);
  const day = {range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet, assets: ['BTC'], from: '2025-09-30', to: '2025-10-01'};
  await fetchCandles({dir, clock: () => early, ...day});
  const paths = monthPaths(dir, 'BTC', '2025-09'), receipts = readFileSync(paths.receipts);
  assert.equal(earlyInReceipts(receipts, RUN_AFTER).early, earlyInReceipts(receipts, RUN_AFTER).receipts);
  assert.deepEqual(earlyInReceipts(receipts, early), {receipts: earlyInReceipts(receipts, early).receipts, early: 0, first: null});
  const requests = stub.requests.length, wouldRefetch = /in months this fetch would fetch again: BTC 2025-09, 5 of 5, first 2027-08-04T00:00:00\.000Z\. Fetching would overwrite them/;
  // The candle file removed: the month would be fetched again. Refused, and the receipts file is as it was.
  rmSync(paths.candles);
  await assert.rejects(fetchCandles({dir, clock: () => now, ...day}), wouldRefetch);
  // No manifest at all (a fetch that stopped before writing one): the receipts file on disk still refuses.
  rmSync(join(dir, 'manifest.json'));
  await assert.rejects(fetchCandles({dir, clock: () => now, ...day}), wouldRefetch);
  assert.deepEqual(readFileSync(paths.receipts), receipts);
  assert.equal(stub.requests.length, requests);
});

test('the whole procedure on a frozen fixture: a full fetch from the loopback stub, one run that refuses it, then nothing', async t => {
  // A test access fetches from loopback only, so its store is labelled and receipted as the loopback server's: the
  // run reads it to the end of its checks and records INVALID. No access a test can open yields a held-out result.
  const HOUR = 60 * MINUTE, {root} = fixtureRepo(t), stub = await stubExchange(t, {clock: () => RUN_AFTER + 2 * HOUR});
  const summary = await fetchCommand({root, now: RUN_AFTER + HOUR, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0,
    clock: () => RUN_AFTER + 2 * HOUR});
  assert.equal(summary.assets.BTC.rows, (HELDOUT_R.to - HELDOUT_R.from) / MINUTE);
  assert.equal(summary.assets.LINK.rows, (HELDOUT_R.to - HELDOUT_R.from) / MINUTE);
  assert.ok(stub.requests.every(r => r.start >= HELDOUT_R.from && r.end < HELDOUT_R.to));
  const record = await runCommand({root, now: RUN_AFTER + 3 * HOUR, workers: 0, log: quiet});
  assert.equal(record.label, 'INVALID');
  assert.equal(record.cause, 'the held-out store is not the complete exchange store (0 incomplete months, 48 months with receipts from elsewhere)');
  assert.equal(record.code.commit, execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim());
  assert.deepEqual(outputs(root).sort(), Object.values(OUT).sort());
  const requests = stub.requests.length;
  await assert.rejects(fetchCommand({root, now: RUN_AFTER + 4 * HOUR, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0}), /fetch refused: a run has started/);
  await assert.rejects(runCommand({root, now: RUN_AFTER + 4 * HOUR, workers: 0, log: quiet}), /run refused: a run has started/);
  assert.equal(stub.requests.length, requests);
});

test('one gate for both: the commands refuse with exactly what openHeldout refuses with', async t => {
  const {root} = fixtureRepo(t, {frozen: false});
  for (const [purpose, command] of [['fetch', fetchCommand], ['run', runCommand]]) {
    let expected;
    try { openHeldout({purpose, root, now: TODAY}); } catch (error) { expected = error.message; }
    assert.match(expected, new RegExp(`^${purpose} refused: too early.*not frozen`));
    await assert.rejects(command({root, now: TODAY, log: quiet}), error => error.message === expected);
  }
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

test('last: no test in this file tried to reach a host other than loopback, and no output file of this checkout changed', () => {
  assert.deepEqual(contacted, []);
  assert.deepEqual(Object.values(OUT).map(path => existsSync(join(ROOT, path))), OUTPUTS_AT_START);
});
