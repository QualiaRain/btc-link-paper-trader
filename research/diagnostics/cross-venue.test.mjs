// research/diagnostics/cross-venue.mjs and the refusals of research/diagnostics/run.mjs, on synthetic inputs only.
// Nothing here fetches or reads the candle store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateRawSync, crc32} from 'node:zlib';
import {assertDateAllowed, archiveUrl, verifyChecksum, unzipSingle, parseKlines, repriceAtVenue, HOST, fetchBytes,
  runCrossVenue, Unreachable, Refused, archive} from './cross-venue.mjs';
import {checkStore} from './run.mjs';
import {reprice} from './repricer.mjs';
import {FORMAT, SOURCE, manifestBounds} from '../dataset.mjs';
import {COSTS} from '../settings.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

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
