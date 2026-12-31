// research/diagnostics/cross-venue.mjs and the refusals of research/diagnostics/run.mjs, on synthetic inputs only.
// Nothing here fetches or reads the candle store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateRawSync, crc32} from 'node:zlib';
import {assertDateAllowed, archiveUrl, verifyChecksum, unzipSingle, parseKlines, repriceAtVenue, HOST, fetchBytes,
  runCrossVenue, reportWith, Unreachable, Refused, archive} from './cross-venue.mjs';
import {checkStore} from './run.mjs';
import {renderDiagnostics} from './render.mjs';
import {stressCheckMatches} from './stress-crosscheck.mjs';
import {reprice} from './repricer.mjs';
import {FORMAT, SOURCE, manifestBounds} from '../dataset.mjs';
import {COSTS} from '../settings.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Offline in this process whatever the code under test does: a regression that let an offline run, or a run without a
// stub, fall back to the real fetch must fail its test, not contact the archive host. Loopback stays reachable. The
// same guard as research/fetch-candles.test.mjs.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => {
  const {hostname, origin} = new URL(String(url));
  if (!['127.0.0.1', 'localhost'].includes(hostname)) throw new Error(`offline test: a request to ${origin} was attempted`);
  return realFetch(url, ...rest);
};

// The first request carries a signal that is already aborted: without the guard Node's fetch rejects it with an
// AbortError before any I/O, so this test fails without the guard and can never send the request.
test('offline guard: a request to the archive host is refused before any I/O, also when no stub is given', async () => {
  const url = archiveUrl('LINKUSDT', '2024-04-12').zip;
  await assert.rejects(fetch(url, {signal: AbortSignal.abort()}), /^Error: offline test: a request to https:\/\/data\.binance\.vision was attempted$/);
  // fetchBytes without a fetcher uses this process's fetch, so it meets the guard: an outage, after three tries.
  await assert.rejects(fetchBytes(url), error => error instanceof Unreachable
    && /offline test: a request to https:\/\/data\.binance\.vision was attempted$/.test(error.message));
});

test('dates: only whole days inside the exploration range; nothing at or after 2025-09-30', () => {
  assert.equal(assertDateAllowed('2025-09-29'), Date.UTC(2025, 8, 29));
  assert.equal(assertDateAllowed('2020-01-01'), Date.UTC(2020, 0, 1));
  for (const date of ['2025-09-30', '2025-10-01', '2026-12-12', '2019-12-31'])
    assert.throws(() => assertDateAllowed(date), /outside the exploration range .* there is no override/, date);
  for (const date of ['2025-02-30', '2024-4-12', '', null]) assert.throws(() => assertDateAllowed(date), /Not a date/);
});

test('URLs: one host, two symbols, the refused dates refused there too', () => {
  const url = archiveUrl('LINKUSDT', '2024-04-12');
  assert.equal(url.zip, `https://${HOST}/data/spot/daily/klines/LINKUSDT/1m/LINKUSDT-1m-2024-04-12.zip`);
  assert.equal(url.checksum, `${url.zip}.CHECKSUM`);
  assert.equal(new URL(url.zip).hostname, 'data.binance.vision');
  assert.throws(() => archiveUrl('ETHUSDT', '2024-04-12'), /Unknown symbol/);
  assert.throws(() => archiveUrl('BTCUSDT', '2025-09-30'), /outside the exploration range/);
  // The file names no other host and no other https URL than the archive's.
  const source = readFileSync(new URL('./cross-venue.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(source.match(/https:\/\/[a-z0-9.-]+/g))], ['https://data.binance.vision']);
});

test('checksums: the published SHA-256 must name the file and match its bytes', () => {
  const bytes = Buffer.from('zip bytes'), name = 'LINKUSDT-1m-2024-04-12.zip';
  assert.equal(verifyChecksum(bytes, `${sha256(bytes)}  ${name}\n`, name), sha256(bytes));
  assert.throws(() => verifyChecksum(bytes, `${sha256(bytes)}  other.zip`, name), /names other\.zip/);
  assert.throws(() => verifyChecksum(Buffer.from('changed'), `${sha256(bytes)}  ${name}`, name), /differs from the published/);
  assert.throws(() => verifyChecksum(bytes, 'not a checksum', name), /unreadable checksum/);
});

// A single-entry zip archive, deflated (method 8) or stored (method 0).
function zip(content, method = 8, badCrc = false) {
  const data = Buffer.from(content), body = method === 8 ? deflateRawSync(data) : data, name = Buffer.from('k.csv');
  const crc = (crc32(data) ^ (badCrc ? 1 : 0)) >>> 0;
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const cdOffset = local.length + name.length + body.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, body, central, name, end]);
}

test('unzip: deflated and stored entries come back whole; a bad CRC is refused', () => {
  const text = '1712946840000,15.1,15.2,15.0,15.05,10,1712946899999,150,3,5,75,0\n'.repeat(50);
  assert.equal(unzipSingle(zip(text)).toString(), text);
  assert.equal(unzipSingle(zip(text, 0)).toString(), text);
  assert.throws(() => unzipSingle(zip(text, 8, true)), /CRC-32/);
  assert.throws(() => unzipSingle(Buffer.from('not a zip at all, no end record here')), /Not a zip archive/);
});

test('klines: open times in ms or microseconds, keyed by the minute they close; a header is skipped', () => {
  const open = Date.UTC(2024, 3, 12, 18, 34);
  const text = ['open_time,open,high,low,close,volume', `${open},15.1,15.2,15.0,15.05,10`, `${(open + 60000) * 1000},15.05,15.3,15.0,15.25,11`].join('\n');
  const closes = parseKlines(text);
  assert.deepEqual([...closes], [[open + 60000, 15.05], [open + 120000, 15.25]]);
  assert.throws(() => parseKlines(`${open + 1},1,1,1,1,1`), /Bad kline row/);
});

test('repricing at another venue: the same prices give the recorded returns back; other prices give the hand-computed ones', () => {
  const at = minute => new Date(Date.UTC(2024, 3, 12, 18, minute)).toISOString();
  // One LINK round trip per window, priced as research/fastsim.mjs prices it at default costs.
  const groups = (e, x) => [{frame: 0, closeOut: false, sells: [], buys: [1]}, {frame: 1, closeOut: false, sells: [1], buys: []}];
  const run = (e, x) => reprice(groups(e, x), (a, frame) => (frame ? x : e), COSTS.default);
  const trade = (window, entry, exit, e, x) => {
    const q = run(e, x), t = q.roundTrips[0];
    return {window, asset: 'LINK', entry, exit, entryClose: e, exitClose: x, spent: t.spent, proceeds: t.proceeds, r: q.returnPct};
  };
  const trades = [trade(50, at(35), at(40), 10, 11), trade(51, at(45), at(50), 12, 11.5)];
  const coinbaseR = trades.map(t => t.r);
  const same = (asset, time) => trades.flatMap(t => [[Date.parse(t.entry), t.entryClose], [Date.parse(t.exit), t.exitClose]]).find(([m]) => m === time)?.[1];
  const back = repriceAtVenue({trades, windows: [50, 51], coinbaseR, venue: same});
  assert.equal(back.replayCheckMaxDiff, 0);
  assert.deepEqual(back.perWindow.map(w => w.replay), coinbaseR);
  back.perWindow.forEach((w, k) => assert.ok(Math.abs(w.sameSpend - coinbaseR[k]) < 1e-12));
  // Binance at 10.1 -> 10.9 and 12.0 -> 11.6: the replay prices the trade again; same-spend keeps spend and cost factor.
  const prices = new Map([[at(35), 10.1], [at(40), 10.9], [at(45), 12.0], [at(50), 11.6]].map(([k, v]) => [Date.parse(k), v]));
  const other = repriceAtVenue({trades, windows: [50, 51], coinbaseR, venue: (asset, time) => prices.get(time)});
  const roundTrip = (e, x) => 500 + (500 / 1.0002) / (e * 1.0003 * 1.0002) * (x * 0.9997 * 0.9998) * 0.9998;
  const r = (e, x) => 100 * (roundTrip(e, x) / 1000 - 1);
  assert.ok(Math.abs(other.perWindow[0].replay - r(10.1, 10.9)) < 1e-10);
  assert.ok(Math.abs(other.perWindow[1].replay - r(12.0, 11.6)) < 1e-10);
  const factor = t => (t.proceeds / t.spent) / (t.exitClose / t.entryClose);
  assert.ok(Math.abs(other.perWindow[0].sameSpend - 100 * trades[0].spent * (factor(trades[0]) * 10.9 / 10.1 - 1) / 1000) < 1e-12);
  assert.ok(Math.abs(other.perTrade[0].premiumPct.entry - 100 * (10 / 10.1 - 1)) < 1e-12);
  assert.deepEqual(other.byDay.map(d => [d.date, d.asset, d.trades]), [['2024-04-12', 'LINK', 2]]);
  // A trade without a venue price: counted as missing, and its window has no repriced return.
  const gap = repriceAtVenue({trades, windows: [50, 51], coinbaseR, venue: (asset, time) => (time === Date.parse(at(40)) ? undefined : prices.get(time))});
  assert.equal(gap.missingTrades, 1);
  assert.deepEqual(gap.perWindow.map(w => w.replay === null), [true, false]);
});

test('run.mjs refuses a store that is not the complete exchange store, with no override', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diag-store-'));
  try {
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({format: FORMAT, source: SOURCE, bounds: manifestBounds(),
      assets: {BTC: {months: {}}, LINK: {months: {}}}}));
    assert.throws(() => checkStore(dir), /only on the complete exchange store.*138 asset-month problem\(s\).*no override/s);
  } finally { rmSync(dir, {recursive: true, force: true}); }
  // run.mjs and the candle reader never fetch: no network call in their source.
  for (const file of ['./run.mjs', './candles.mjs', './variant-sim.mjs', './repricer.mjs', './render.mjs'])
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /\bfetch\(|https?:\/\/|node:https?\b/, file);
});

// A cache folder that does not exist (relative to the repository), and no output files: nothing is read from or
// written to disk except the committed diagnostics record. No real host is contacted; fetch is a stub.
const NO_CACHE = 'research/diagnostics/.no-cache-for-tests';
const NO_FILES = {cache: NO_CACHE, out: null, report: null};

test('fetches refuse redirects and other hosts; an outage is Unreachable, not a crash', async () => {
  const calls = [];
  const down = async (url, init) => { calls.push([new URL(url).hostname, init.redirect]); throw new TypeError('fetch failed'); };
  const url = archiveUrl('LINKUSDT', '2024-04-12').zip;
  await assert.rejects(fetchBytes(url, down), error => error instanceof Unreachable && /fetch failed/.test(error.message));
  assert.deepEqual(calls, [[HOST, 'error'], [HOST, 'error'], [HOST, 'error']]);
  let called = false;
  await assert.rejects(fetchBytes('https://example.org/x.zip', async () => { called = true; }), /not the archive host/);
  assert.equal(called, false);
});

test('the cross-venue run records an outage or an offline cache miss as not run, and throws on a bad file', async () => {
  const offline = await runCrossVenue({...NO_FILES, offline: true});
  assert.equal(offline.status, 'not-cached');
  assert.match(offline.reason, /not in the cache and --offline was given/);
  assert.equal(offline.files.length, 0);
  const forbidden = async () => { throw new Error('offline runs must not fetch'); };
  await runCrossVenue({...NO_FILES, offline: true, fetcher: forbidden});
  const down = await runCrossVenue({...NO_FILES, fetcher: async () => ({ok: false, status: 503})});
  assert.equal(down.status, 'unreachable');
  assert.match(down.reason, /^https:\/\/data\.binance\.vision\/.*: HTTP 503$/);
  // A file whose bytes do not match its published SHA-256 is an error, not an outage.
  const tampered = async url => ({ok: true, arrayBuffer: async () => (url.endsWith('.CHECKSUM')
    ? Buffer.from(`${'0'.repeat(64)}  ${url.split('/').at(-1).replace('.CHECKSUM', '')}\n`) : Buffer.from('not the file'))});
  await assert.rejects(runCrossVenue({...NO_FILES, fetcher: tampered}), /differs from the published/);
});

test('a redirect or an HTTP 3xx or 4xx reply is an error, thrown at once; only network failures and 5xx are outages', async () => {
  const url = archiveUrl('LINKUSDT', '2024-04-12').zip;
  for (const status of [301, 302, 307, 400, 403, 404]) {
    let calls = 0;
    const reply = async () => { calls++; return {ok: false, status}; };
    await assert.rejects(fetchBytes(url, reply), error => error instanceof Refused && !(error instanceof Unreachable)
      && new RegExp(`HTTP ${status}; refused, not an outage`).test(error.message), `status ${status}`);
    assert.equal(calls, 1, `status ${status} is not retried`);
  }
  // fetch with redirect: 'error' (Node's undici) rejects a redirect this way.
  let calls = 0;
  const redirected = async () => { calls++; throw new TypeError('fetch failed', {cause: new Error('unexpected redirect')}); };
  await assert.rejects(fetchBytes(url, redirected), error => error instanceof Refused && /a redirect; refused/.test(error.message));
  assert.equal(calls, 1);
  // A 403 in a run is thrown, not recorded as 'unreachable'.
  await assert.rejects(runCrossVenue({...NO_FILES, fetcher: async () => ({ok: false, status: 403})}), /HTTP 403; refused, not an outage/);
});

test('the cache is checked against the published SHA-256 recorded in the committed record; offline, one is required', async () => {
  // The committed record keeps the published SHA-256 of every file it read.
  const committed = JSON.parse(readFileSync(new URL('../results/cross-venue.json', import.meta.url), 'utf8'));
  assert.ok(committed.files.length > 0 && committed.files.every(f => /^[0-9a-f]{64}$/.test(f.sha256) && f.verified === true));
  const dir = mkdtempSync(join(tmpdir(), 'diag-binance-'));
  try {
    const text = '1712946840000,15.1,15.2,15.0,15.05,10,1712946899999,150,3,5,75,0\n', bytes = zip(text);
    const name = 'LINKUSDT-1m-2024-04-12.zip', digest = sha256(bytes);
    mkdirSync(dir, {recursive: true});
    writeFileSync(join(dir, name), bytes); writeFileSync(join(dir, `${name}.CHECKSUM`), `${digest}  ${name}\n`);
    const forbidden = async () => { throw new Error('offline runs must not fetch'); };
    // The recorded value matches: read from the cache.
    const ok = await archive('LINKUSDT', '2024-04-12', dir, true, forbidden, digest);
    assert.deepEqual([ok.fetched, ok.file.sha256, ok.file.matchesRecorded, ok.closes.size], [false, digest, true, 1]);
    // A cache that is consistent with its own .CHECKSUM but not with the recorded value is refused.
    await assert.rejects(archive('LINKUSDT', '2024-04-12', dir, true, forbidden, 'f'.repeat(64)), /differs from the recorded published value/);
    // Offline with nothing recorded: the cache could be checked only against itself, so it is refused.
    await assert.rejects(archive('LINKUSDT', '2024-04-12', dir, true, forbidden, undefined), /only against itself; refused/);
    // Online with nothing recorded (a first run): the cache's own published checksum is the check.
    const first = await archive('LINKUSDT', '2024-04-12', dir, false, forbidden, undefined);
    assert.equal(first.file.matchesRecorded, null);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

const committedJson = name => JSON.parse(readFileSync(new URL(`../results/${name}`, import.meta.url), 'utf8'));

test('the report a cross-venue run writes keeps the comparison with PR #18\'s stress output', async () => {
  const diag = committedJson('diagnostics.json'), cross = committedJson('cross-venue.json'), stress = committedJson('stress-crosscheck.json');
  const committedReport = readFileSync(new URL('../DIAGNOSTICS.md', import.meta.url), 'utf8');
  assert.ok(stressCheckMatches(diag, stress), 'the committed comparison belongs to the committed diagnostics');
  // A run writes its report with that comparison, whatever its status. Here: an offline run with nothing cached,
  // into a scratch folder.
  const dir = mkdtempSync(join(tmpdir(), 'diag-report-'));
  try {
    const report = join(dir, 'DIAGNOSTICS.md');
    const result = await runCrossVenue({cache: NO_CACHE, offline: true, out: null, report});
    assert.equal(result.status, 'not-cached');
    const written = readFileSync(report, 'utf8');
    assert.equal(written, renderDiagnostics(diag, result, stress));
    assert.match(written, /was compared with this record, figure by figure/);
    assert.doesNotMatch(written, /No comparison of it with this record is included here/);
    assert.match(written, /Not run: --offline was given and a needed file is not in the checked cache/);
    assert.equal(written, reportWith(diag, result));
  } finally { rmSync(dir, {recursive: true, force: true}); }
  // For the committed records it is the committed report: a rerun that gives the same numbers changes nothing.
  assert.equal(reportWith(diag, cross), committedReport);
});

test('a run that stops early keeps the published SHA-256 values of the record it replaces, and later runs are held to them', async () => {
  const committed = committedJson('cross-venue.json');
  // Every published SHA-256 a record holds: of the files its run verified, and of those it carried over unreached.
  const pins = record => new Map([...(record.carried ?? []), ...record.files.filter(f => f.verified === true)]
    .map(f => [`${f.symbol} ${f.date}`, f.sha256]));
  const expected = pins(committed);
  assert.deepEqual([...expected.keys()].sort(), [...committed.dates].sort(), 'the committed record holds one for every file it needs');
  assert.equal(expected.size, 28);
  const dir = mkdtempSync(join(tmpdir(), 'diag-pins-'));
  const kline = k => `${Date.UTC(2024, 0, 1) + k * 60000},1,1,1,${k + 1},1\n`;
  const nameOf = url => url.split('/').at(-1).replace('.CHECKSUM', '');
  // A stub archive host: serves the files it is given, each with a checksum file that matches it; a 503 otherwise.
  const host = files => async url => {
    const bytes = files.get(nameOf(url));
    if (!bytes) return {ok: false, status: 503};
    return {ok: true, status: 200, arrayBuffer: async () => (url.endsWith('.CHECKSUM') ? Buffer.from(`${sha256(bytes)}  ${nameOf(url)}\n`) : bytes)};
  };
  try {
    // By default the run's output is the record it reads the recorded values from. Here both are a copy of it.
    const record = join(dir, 'cross-venue.json'), same = {out: record, published: record, report: null};
    writeFileSync(record, JSON.stringify(committed));
    const stopped = await runCrossVenue({...same, cache: NO_CACHE, offline: true});
    assert.equal(stopped.status, 'not-cached');
    const after = JSON.parse(readFileSync(record, 'utf8'));
    assert.deepEqual(pins(after), expected, 'no recorded value is lost');
    assert.deepEqual([after.status, after.files.length, after.carried.length], ['not-cached', 0, 28]);
    assert.match(after.carriedNote, /This run did not check it; a later run checks that file against it/);
    // A second early stop, an outage this time, reads them from that record and keeps them again.
    const down = await runCrossVenue({...same, cache: NO_CACHE, fetcher: host(new Map())});
    assert.equal(down.status, 'unreachable');
    assert.deepEqual(pins(JSON.parse(readFileSync(record, 'utf8'))), expected);
    // They still bind. A file that matches the checksum file served beside it, but not the recorded value, is refused
    // online, where a first run without a record would have accepted it.
    const [symbol, date] = committed.dates[0].split(' '), first = `${symbol}-1m-${date}.zip`;
    await assert.rejects(runCrossVenue({...same, cache: join(dir, 'cache-a'), fetcher: host(new Map([[first, zip(kline(0))]]))}),
      /differs from the recorded published value/);
    assert.deepEqual(pins(JSON.parse(readFileSync(record, 'utf8'))), expected, 'a refused run writes nothing');

    // A run that reaches two files and is then cut off: those two are verified, the other 26 carried.
    const names = committed.dates.map(d => d.split(' ')).map(([s, d]) => `${s}-1m-${d}.zip`);
    const served = new Map([[names[0], zip(kline(1))], [names[1], zip(kline(2))]]);
    const partial = join(dir, 'partial.json'), unreached = join(dir, 'unreached.json');
    const synthetic = JSON.stringify({files: committed.files.map(f => {
      const bytes = served.get(`${f.symbol}-1m-${f.date}.zip`);
      return bytes ? {...f, sha256: sha256(bytes)} : f;
    })});
    writeFileSync(partial, synthetic); writeFileSync(unreached, synthetic);
    const before = pins(JSON.parse(synthetic));
    const cut = await runCrossVenue({out: partial, published: partial, report: null, cache: join(dir, 'cache-b'), fetcher: host(served)});
    assert.equal(cut.status, 'unreachable');
    const kept = JSON.parse(readFileSync(partial, 'utf8'));
    assert.deepEqual(kept.files.map(f => [`${f.symbol} ${f.date}`, f.verified, f.matchesRecorded]),
      committed.dates.slice(0, 2).map(key => [key, true, true]));
    assert.equal(kept.carried.length, 26);
    assert.ok(kept.carried.every(f => /^[0-9a-f]{64}$/.test(f.sha256) && f.verified === undefined), 'a carried value is not called verified');
    assert.deepEqual(pins(kept), before);
    // An offline run refuses a cached file that has no recorded value. Stop a run before its first file, so that
    // every value in its record is a carried one: the two cached files are then read offline, each checked against
    // its carried value, and the run gets as far as the third file, which is not in the cache.
    const none = await runCrossVenue({out: unreached, published: unreached, report: null, cache: NO_CACHE, offline: true});
    assert.equal(none.status, 'not-cached');
    const offline = await runCrossVenue({out: null, published: unreached, report: null, cache: join(dir, 'cache-b'), offline: true});
    assert.equal(offline.status, 'not-cached');
    assert.match(offline.reason, new RegExp(`^${names[2].replaceAll('.', '\\.')}: not in the cache`));
    assert.deepEqual(offline.files.map(f => [`${f.symbol} ${f.date}`, f.verified, f.matchesRecorded]),
      committed.dates.slice(0, 2).map(key => [key, true, true]));
    assert.deepEqual(pins(JSON.parse(readFileSync(unreached, 'utf8'))), before);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

// For the tests below: the committed record with the SHA-256 values of synthetic files (one whole day of klines each),
// a stub archive host that serves them, and a store that is not one, so a run can complete without the candle store.
const committedRecord = committedJson('cross-venue.json'), keyOf = f => `${f.symbol} ${f.date}`;
const fileOf = key => `${key.replace(' ', '-1m-')}.zip`;
const dayFile = (key, close) => zip(Array.from({length: 1440}, (_, m) => `${Date.parse(key.split(' ')[1]) + m * 60000},1,1,1,${close},1\n`).join(''));
const SERVED = new Map(committedRecord.dates.map((key, k) => [fileOf(key), dayFile(key, 100 + k)]));
const RECORD = {...committedRecord, files: committedRecord.files.map(f => ({...f, sha256: sha256(SERVED.get(fileOf(keyOf(f))))}))};
const VALUES = new Map(RECORD.files.map(f => [keyOf(f), f.sha256]));
const valuesOf = path => { const r = JSON.parse(readFileSync(path, 'utf8')); return new Map([...r.files, ...(r.carried ?? [])].map(f => [keyOf(f), f.sha256])); };
const sorted = map => [...map].sort(([a], [b]) => (a < b ? -1 : 1));
const serving = files => async url => {
  const name = url.split('/').at(-1).replace('.CHECKSUM', ''), bytes = files.get(name);
  return bytes ? {ok: true, status: 200, arrayBuffer: async () => (url.endsWith('.CHECKSUM') ? Buffer.from(`${sha256(bytes)}  ${name}\n`) : bytes)}
    : {ok: false, status: 503};
};
const NO_STORE = {check() {}, load: () => ({time: new Float64Array(0), close: new Float64Array(0)})};
async function inScratch(body) {
  const dir = mkdtempSync(join(tmpdir(), 'diag-record-'));
  const put = (name, value) => { const path = join(dir, name); writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value)); return path; };
  try { await body(dir, put); } finally { rmSync(dir, {recursive: true, force: true}); }
}

test('no run loses a value of the record it replaces, whatever --published names', () => inScratch(async (dir, put) => {
  const two = put('two.json', {...RECORD, files: RECORD.files.slice(0, 2)}), key = committedRecord.dates[5];
  const swapped = new Map(SERVED).set(fileOf(key), dayFile(key, 7));
  for (const [k, published] of [join(dir, 'absent.json'), '', null, two].entries()) {
    const out = put(`out-${k}.json`, RECORD), label = `--published ${published}`;
    const stopped = await runCrossVenue({out, published, report: null, cache: NO_CACHE, offline: true});
    assert.equal(stopped.status, 'not-cached');
    assert.deepEqual(sorted(valuesOf(out)), sorted(VALUES), label);
    // A run that reads a file with other bytes does not replace the record, though --published has no value for it.
    const before = readFileSync(out, 'utf8');
    await assert.rejects(runCrossVenue({out, published, report: null, cache: join(dir, `cache-${k}`), fetcher: serving(swapped)}),
      new RegExp(`${key}: SHA-256 .* differs from ${VALUES.get(key)}, recorded in .*out-${k}\\.json, which this run would replace; refused`), label);
    assert.equal(readFileSync(out, 'utf8'), before, label);
  }
  // The values a run checks against are those of --published: without one, an offline run refuses a cached file.
  const out = put('offline.json', RECORD), cache = join(dir, 'cached');
  await runCrossVenue({out: null, published: null, report: null, cache, fetcher: serving(SERVED), store: NO_STORE});
  await assert.rejects(runCrossVenue({out, published: null, report: null, cache, offline: true}), /only against itself; refused/);
  // A stopped run that writes to a new file carries the values of --published into it.
  const fresh = join(dir, 'fresh.json');
  await runCrossVenue({out: fresh, published: out, report: null, cache: NO_CACHE, offline: true});
  assert.deepEqual(sorted(valuesOf(fresh)), sorted(VALUES));
  // Two records that disagree about a file are refused before anything is fetched.
  const other = put('other.json', {...RECORD, files: RECORD.files.map((f, k) => (k === 5 ? {...f, sha256: 'a'.repeat(64)} : f))});
  let calls = 0;
  await assert.rejects(runCrossVenue({out, published: other, report: null, cache: NO_CACHE, fetcher: async () => { calls++; return {ok: false, status: 503}; }}),
    new RegExp(`${keyOf(RECORD.files[5])}: .*offline\\.json records SHA-256 .*other\\.json records a{64}; refused`));
  assert.equal(calls, 0);
  assert.deepEqual(valuesOf(out), VALUES);
}));

test('a completed run follows the same rule: it carries, sorted, the values of the files its trade set does not need', () => inScratch(async (dir, put) => {
  const diag = committedJson('diagnostics.json');
  diag.trades.list.confirmation = diag.trades.list.confirmation.slice(0, 3);
  const diagnostics = put('small.json', diag), cache = join(dir, 'cache');
  // The record's order is reversed, so that a carried[] left in the order it was read in would show.
  const reversed = {...RECORD, files: RECORD.files.toReversed()};
  for (const stopFirst of [false, true]) {
    const out = put(`out-${stopFirst}.json`, reversed), options = {diagnostics, out, published: out, report: null, store: NO_STORE};
    if (stopFirst) {
      assert.equal((await runCrossVenue({...options, cache: NO_CACHE, offline: true})).status, 'not-cached');
      const {carried} = JSON.parse(readFileSync(out, 'utf8'));
      assert.deepEqual(carried.map(f => [keyOf(f), f.sha256]), sorted(VALUES), 'a stopped run carries what the trade set does not need, too');
    }
    const done = await runCrossVenue({...options, cache, fetcher: serving(SERVED)});
    assert.equal(done.status, 'ran');
    assert.ok(done.files.length > 0 && done.files.length < 28 && done.files.every(f => f.matchesRecorded === true));
    const read = new Set(done.files.map(keyOf));
    assert.deepEqual(done.carried.map(f => [keyOf(f), f.sha256]), sorted(VALUES).filter(([key]) => !read.has(key)));
    assert.deepEqual(sorted(valuesOf(out)), sorted(VALUES));
  }
}));

test('a completed run for the committed trade set has the committed record\'s fields and carries nothing', () => inScratch(async (dir, put) => {
  const out = put('out.json', RECORD), options = {out, published: out, report: null, cache: join(dir, 'cache'), fetcher: serving(SERVED), store: NO_STORE};
  await runCrossVenue({...options, cache: NO_CACHE, offline: true});
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).carried.length, 28);
  await runCrossVenue(options);
  const done = JSON.parse(readFileSync(out, 'utf8'));
  assert.deepEqual(Object.keys(done), Object.keys(committedRecord));
  assert.deepEqual(done.files.map(f => [keyOf(f), f.sha256, f.verified, f.matchesRecorded]), sorted(VALUES).map(([key, value]) => [key, value, true, true]));
}));

test('the store check stands unless a test replaces it, and the command line cannot', () => inScratch(async (dir, put) => {
  const out = put('out.json', RECORD), before = readFileSync(out, 'utf8');
  put('manifest.json', {format: FORMAT, source: SOURCE, bounds: manifestBounds(), assets: {BTC: {months: {}}, LINK: {months: {}}}});
  await assert.rejects(runCrossVenue({data: dir, out, published: out, report: null, cache: join(dir, 'cache'), fetcher: serving(SERVED)}),
    /only on the complete exchange store/);
  for (const flag of ['--store', '--fetcher']) {
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('./cross-venue.mjs', import.meta.url)), '--offline', '--cache', NO_CACHE,
      '--out', out, '--published', out, '--report', join(dir, 'report.md'), flag, 'x'], {encoding: 'utf8'});
    assert.equal(run.status, 1);
    assert.match(run.stderr, new RegExp(`Unknown or incomplete option: ${flag}`));
  }
  assert.equal(readFileSync(out, 'utf8'), before);
}));

test('a record with an entry that cannot be used is refused by name, at --published and at --out, and nothing is written', () => inScratch(async (dir, put) => {
  const {verified, ...unmarked} = RECORD.files[1], value = unmarked.sha256, entry = change => ({...RECORD.files[1], ...change});
  const carriedPin = {symbol: unmarked.symbol, date: unmarked.date, sha256: value};
  const inFiles = f => ({...RECORD, files: RECORD.files.map((x, k) => (k === 1 ? f : x))}), name = `\\(${keyOf(unmarked)}\\)`;
  const digits = 'sha256 is not 64 lower-case hexadecimal digits';
  const cases = [
    [inFiles(entry({sha256: 'A'.repeat(64)})), `files\\[1\\] ${name}: ${digits}`],
    [inFiles(entry({sha256: value.slice(1)})), `files\\[1\\] ${name}: ${digits}`],
    [inFiles(entry({sha256: [value]})), `files\\[1\\] ${name}: ${digits}`],
    [inFiles(entry({verified: 'true'})), `files\\[1\\] ${name}: not marked verified: true`],
    [inFiles(unmarked), `files\\[1\\] ${name}: not marked verified: true`],
    [inFiles(entry({symbol: [unmarked.symbol]})), 'files\\[1\\] .*: Unknown symbol'],
    [inFiles(entry({symbol: 'linkusdt'})), 'files\\[1\\] .*: Unknown symbol'],
    [inFiles(entry({date: [unmarked.date]})), 'files\\[1\\] .*: Not a date'],
    [inFiles(entry({date: '2024-1-3'})), 'files\\[1\\] .*: Not a date'],
    [inFiles(null), 'files\\[1\\] .*: Unknown symbol'],
    [{...RECORD, carried: [{...carriedPin, sha256: 'a'.repeat(64)}]}, `carried\\[0\\] ${name}: the record holds another SHA-256 for the same file`],
    [{...RECORD, files: [], carried: [{...carriedPin, sha256: value.toUpperCase()}]}, `carried\\[0\\] ${name}: ${digits}`],
    [{...RECORD, files: undefined}, 'not a cross-venue record'],
    [{...RECORD, carried: {}}, 'not a cross-venue record'],
  ];
  const good = put('good.json', RECORD), report = put('report.md', 'the earlier report\n');
  for (const [k, [record, message]] of cases.entries()) {
    const bad = put(`bad-${k}.json`, record), before = readFileSync(bad, 'utf8');
    for (const [out, published] of [[bad, bad], [bad, good], [good, bad]])
      await assert.rejects(runCrossVenue({out, published, report, cache: NO_CACHE, offline: true}), new RegExp(`bad-${k}\\.json: ${message}.*; refused$`), message);
    assert.equal(readFileSync(bad, 'utf8'), before, message);
  }
  assert.equal(readFileSync(good, 'utf8'), JSON.stringify(RECORD));
  assert.equal(readFileSync(report, 'utf8'), 'the earlier report\n');
  // The same value in both lists is no contradiction.
  const both = put('both.json', {...RECORD, carried: [carriedPin]});
  assert.equal((await runCrossVenue({out: both, published: both, report: null, cache: NO_CACHE, offline: true})).carried.length, 28);
}));

test('a run whose report cannot be rendered leaves the record and the report as they were', () => inScratch(async (dir, put) => {
  // Diagnostics that hold the trades but nothing the report needs: the run gets as far as rendering, which throws.
  const {trades, baseline} = committedJson('diagnostics.json');
  const diagnostics = put('bare.json', {trades, baseline: {default: {confirmation: {perWindow: baseline.default.confirmation.perWindow}}}});
  const out = put('out.json', RECORD), report = put('report.md', 'the earlier report\n'), before = readFileSync(out, 'utf8');
  const options = {diagnostics, out, published: out, cache: NO_CACHE, offline: true};
  await assert.rejects(runCrossVenue({...options, report}), TypeError);
  assert.equal(readFileSync(out, 'utf8'), before);
  assert.equal(readFileSync(report, 'utf8'), 'the earlier report\n');
  // It was the rendering that failed: without a report the same run writes its record.
  assert.equal((await runCrossVenue({...options, report: null})).status, 'not-cached');
  assert.notEqual(readFileSync(out, 'utf8'), before);
}));

test('the comparison with PR #18\'s stress output is found from any current directory', () => inScratch(async dir => {
  const diag = committedJson('diagnostics.json'), here = process.cwd();
  process.chdir(dir);
  try { assert.match(reportWith(diag, committedRecord), /was compared with this record, figure by figure/); } finally { process.chdir(here); }
}));

test('a file refused for the value recorded at --out is not left in the cache, so the next run fetches it again', () => inScratch(async (dir, put) => {
  const key = committedRecord.dates[0], swapped = new Map(SERVED).set(fileOf(key), dayFile(key, 7));
  const out = put('out.json', RECORD), cache = join(dir, 'cache'), options = {out, report: null, cache, store: NO_STORE};
  await assert.rejects(runCrossVenue({...options, published: join(dir, 'absent.json'), fetcher: serving(swapped)}), /which this run would replace; refused/);
  assert.deepEqual([fileOf(key), `${fileOf(key)}.CHECKSUM`].filter(name => existsSync(join(cache, name))), []);
  // The host serves the right bytes again: nobody has to delete the cache first.
  const next = await runCrossVenue({...options, published: out, fetcher: serving(SERVED)});
  assert.deepEqual([next.status, keyOf(next.files[0]), next.files[0].sha256], ['ran', key, VALUES.get(key)]);
}));

test('a report path that names the record at --out or --published is refused before anything is fetched or written', () => inScratch(async (dir, put) => {
  const out = put('out.json', RECORD), published = put('published.json', RECORD), before = readFileSync(out, 'utf8');
  const repository = fileURLToPath(new URL('../..', import.meta.url));
  let calls = 0;
  const fetcher = async () => { calls++; return {ok: false, status: 503}; };
  // Each also spelled relative to the repository: the same file under another name.
  for (const report of [out, published, relative(repository, out), relative(repository, published)]) {
    await assert.rejects(runCrossVenue({out, published, report, cache: join(dir, 'cache'), fetcher}), /names the same file as --(out|published).*refused/, report);
    assert.deepEqual([readFileSync(out, 'utf8') === before, readFileSync(published, 'utf8') === before, calls], [true, true, 0], report);
  }
}));

test('a record named by its repository-relative path is found and read from any current directory', () => inScratch(async dir => {
  const here = process.cwd();
  process.chdir(dir);
  try {
    const stopped = await runCrossVenue({published: 'research/results/cross-venue.json', out: null, report: null, cache: join(dir, 'absent'), offline: true});
    assert.equal(stopped.status, 'not-cached');
    assert.equal(stopped.carried?.length, 28);
    assert.deepEqual(stopped.carried.map(f => [keyOf(f), f.sha256]), sorted(new Map(committedRecord.files.map(f => [keyOf(f), f.sha256]))));
  } finally { process.chdir(here); }
}));
