// Exploration dataset for research/PROTOCOL.md ("Data boundary"): the hard bounds, the on-disk candle store that
// research/fetch-candles.mjs writes, the loader every simulator reads it through, and what the study reads about a
// store before it runs (storeCompleteness and receiptsFromExchange, which decide whether it may run, and
// receiptsSummary, which it records). node: built-ins only.
//
// Conventions mirrored from the app:
//   * A candle is stamped with its close: bucketStartSeconds*1000 + 60000
//     (replay.js: `const time=bucket*1000+MINUTE;`, "Candle bucket start +60 seconds").
//   * A series is one asset's observed minute closes in strictly increasing time order. Missing minutes are never
//     filled (replay.js: "per-asset histories retain separate observed minutes, never filled").
//
// On-disk layout under a data directory (default ".research-data", ignored by git):
//   candles/<ASSET>/<YYYY-MM>.f64    little-endian Float64 rows of 6 values [closeTimeMs, low, high, open, close,
//                                    volume], sorted by time, unique; a row belongs to the UTC month of its BUCKET
//                                    START (closeTimeMs - 60000), so a month's last row closes at the next month's
//                                    00:00:00.
//   receipts/<ASSET>/<YYYY-MM>.jsonl one JSON line per stored HTTP response
//                                    {url, receivedAt, httpDate, sha256, rowCount, attempts}.
//   manifest.json                    {format, source, bounds: {from, to}, assets: {<ASSET>: {months: {"YYYY-MM":
//                                    {rows, firstClose, lastClose, sha256, requests, receipts, receiptsSha256,
//                                    emptyResponses, lastBucketPresent, fetchedAt, complete: true, from, to,
//                                    duplicateRows}}}}}
//     sha256             SHA-256 of the .f64 bytes.
//     requests, receipts stored responses and lines of the .jsonl file (equal: one receipt per stored response).
//     receiptsSha256     SHA-256 of the .jsonl bytes. With sha256 it binds the month's two files to one fetch:
//                        the fetcher writes candles, then receipts, then this entry, and readMonth refuses a month
//                        whose files do not both match it, so receipts cannot describe another fetch than the
//                        stored rows without the loader noticing.
//     from, to           the bucket starts [from, to) this month was fetched for (ISO).
//     emptyResponses     how many of the month's HTTP 200 answers held no row at all.
//     lastBucketPresent  whether a row came back for the last wanted bucket (the one starting 60 s before `to`).
//     duplicateRows      rows returned a second time, identical, where consecutive requests share a bucket.
//   An entry without receipts and receiptsSha256 (a store written by hand in a test) still loads: there is no
//   binding to check. storeCompleteness reports such a month, so the study does not take it for a fetched one.
//   To fetch one month again, delete its .f64 file: the fetcher's next run refetches exactly that month.
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {checkHeldoutAccess} from './heldout-gate.mjs';

export const MINUTE = 60000;
export const ASSETS = ['BTC', 'LINK'];

// The label a manifest carries when its candles came from the exchange (PROTOCOL.md "Source: Coinbase Exchange
// public completed one-minute candles"). The fetcher writes it for the exchange host only, and storeCompleteness
// compares a manifest's source with it.
export const SOURCE = 'Coinbase Exchange public completed one-minute candles (https://api.exchange.coinbase.com)';
// Where a request to the exchange goes: research/fetch-candles.mjs COINBASE_URL (research/study.test.mjs checks
// that the two are equal; that file imports this one, so the value is written twice rather than imported).
// receiptsFromExchange compares every receipt's URL with it.
export const EXCHANGE_ORIGIN = 'https://api.exchange.coinbase.com';

// The data boundary. These bound candle BUCKET STARTS: a bucket is allowed iff
// EXPLORATION_FROM <= bucketStartMs < RESERVED_FROM. They are constants of the pre-registered protocol; no option,
// flag or environment variable changes them, here or in the fetcher.
export const EXPLORATION_FROM = Date.parse('2020-01-01T00:00:00Z');
export const RESERVED_FROM = Date.parse('2025-09-30T00:00:00Z');

// A range bounds candle bucket starts to [from, to). Only the two ranges below exist, each a constant of its
// pre-registered document; every function that takes a range refuses any other object, so no caller can widen
// one. EXPLORATION is the protocol's and the default everywhere: code that names no range reads and writes the
// exploration store exactly as before. HELDOUT_R is research/HOLDOUT_R.md's: 2025-09-30 (the gap day, read only
// as warmup) to the close of window 23 of that test (2027-08-03 23:59, whose bucket starts before 2027-08-04).
// A manifest records its range's bounds, so a store of one range is refused when read as the other.
// HELDOUT_R is also gated: every function here that reads a store, and research/fetch-candles.mjs, refuses it
// unless it is given `access`, the object openHeldout in research/heldout-gate.mjs returns once every gate of
// research/HOLDOUT_R.md holds (checkStoreAccess below). The pure arithmetic on a range (bucketAllowed,
// assertBucketAllowed, rangeMonths, manifestBounds) reads no store and needs no access.
export const EXPLORATION = Object.freeze({name: 'exploration', from: EXPLORATION_FROM, to: RESERVED_FROM});
export const HELDOUT_R = Object.freeze({name: 'held-out test of R-h5-l10-b160-s0 (research/HOLDOUT_R.md)',
  from: Date.parse('2025-09-30T00:00:00Z'), to: Date.parse('2027-08-04T00:00:00Z')});
export const RANGES = Object.freeze([EXPLORATION, HELDOUT_R]);
export function checkRange(range) {
  if (!RANGES.includes(range)) throw new Error('Unknown range: only EXPLORATION and HELDOUT_R of research/dataset.mjs are accepted');
  return range;
}
// Before a store of `range` in `dir` is read or written: the range is one of RANGES, and HELDOUT_R comes with the
// access research/heldout-gate.mjs issues (checkHeldoutAccess). EXPLORATION needs nothing and ignores `access`.
export function checkStoreAccess(range, access, dir) {
  checkRange(range);
  if (range === HELDOUT_R) checkHeldoutAccess(access, dir);
  return range;
}

export const FORMAT = 'paper-trail-research-candles-v1';
export const DEFAULT_DIR = '.research-data';
export const ROW_VALUES = 6;
export const ROW_BYTES = ROW_VALUES * 8;

const iso = t => new Date(t).toISOString();
const describe = t => (Number.isFinite(t) && Math.abs(t) <= 8.64e15 ? iso(t) : String(t));

export function bucketAllowed(bucketStartMs, range = EXPLORATION) {
  checkRange(range);
  return Number.isSafeInteger(bucketStartMs) && bucketStartMs % MINUTE === 0 &&
    bucketStartMs >= range.from && bucketStartMs < range.to;
}

// The one statement of the hard guard, shared by the fetcher (requests, received rows, stored rows) and the loader.
export function assertBucketAllowed(bucketStartMs, what, range = EXPLORATION) {
  if (bucketAllowed(bucketStartMs, range)) return bucketStartMs;
  throw new Error(`${what}: bucket start ${describe(bucketStartMs)} is outside the ${range.name} range ` +
    `[${iso(range.from)}, ${iso(range.to)}); refused, there is no override`);
}

// "YYYY-MM" of the UTC month a bucket start falls in, and that month's [start, end) in milliseconds.
export const monthKey = bucketStartMs => iso(bucketStartMs).slice(0, 7);
export function monthRange(key) {
  const match = typeof key === 'string' && /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (!match) throw new Error(`Invalid month key: ${key}`);
  return [Date.UTC(+match[1], +match[2] - 1, 1), Date.UTC(+match[1], +match[2], 1)];
}

// Every UTC month a range touches, in time order. Exploration: "2020-01" ... "2025-09" (69 months); HELDOUT_R:
// "2025-09" ... "2027-08" (24 months, the first and last only in part).
export function rangeMonths(range = EXPLORATION) {
  checkRange(range);
  const months = [];
  for (let t = range.from; t < range.to; t = monthRange(monthKey(t))[1]) months.push(monthKey(t));
  return months;
}
export const explorationMonths = () => rangeMonths(EXPLORATION);

export const manifestPath = dir => join(dir, 'manifest.json');
export const monthPaths = (dir, asset, month) => ({
  candles: join(dir, 'candles', asset, `${month}.f64`),
  receipts: join(dir, 'receipts', asset, `${month}.jsonl`)
});
export const sha256Hex = bytes => createHash('sha256').update(bytes).digest('hex');
export const manifestBounds = (range = EXPLORATION) => (checkRange(range), {from: iso(range.from), to: iso(range.to)});

function assertAsset(asset) {
  if (!ASSETS.includes(asset)) throw new Error(`Unknown asset: ${asset}`);
}

// Receipts in a .jsonl file: its non-empty lines (the fetcher writes one JSON line per stored response).
const receiptLines = bytes => bytes.toString('utf8').split('\n').filter(line => line.length).length;

function requireManifest(dir, range = EXPLORATION, access = null) {
  const manifest = readManifest(dir, range, access);
  if (!manifest) throw new Error(`${manifestPath(dir)}: no manifest; fetch with research/fetch-candles.mjs first`);
  return manifest;
}

// The parsed manifest, or null when the directory has none. A manifest of another format, or one written under
// other bounds, is refused rather than read. HELDOUT_R needs `access` (checkStoreAccess).
export function readManifest(dir = DEFAULT_DIR, range = EXPLORATION, access = null) {
  checkStoreAccess(range, access, dir);
  const path = manifestPath(dir);
  if (!existsSync(path)) return null;
  let manifest;
  try { manifest = JSON.parse(readFileSync(path, 'utf8')); }
  catch (error) { throw new Error(`${path}: unreadable manifest (${error.message})`); }
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const bounds = manifestBounds(range);
  if (!plain(manifest) || manifest.format !== FORMAT) throw new Error(`${path}: not a ${FORMAT} manifest`);
  if (manifest.bounds?.from !== bounds.from || manifest.bounds?.to !== bounds.to)
    throw new Error(`${path}: written under other bounds than [${bounds.from}, ${bounds.to}); refused`);
  if (typeof manifest.source !== 'string' || !plain(manifest.assets)) throw new Error(`${path}: incomplete manifest`);
  for (const [asset, block] of Object.entries(manifest.assets)) {
    assertAsset(asset);
    if (!plain(block) || !plain(block.months)) throw new Error(`${path}: ${asset} has no months block`);
    for (const [month, entry] of Object.entries(block.months)) {
      monthRange(month);
      if (!plain(entry)) throw new Error(`${path}: ${asset} ${month} is not an entry`);
    }
  }
  return manifest;
}

// Read and verify one stored month against its manifest entry. Throws when the candle file is missing, its SHA-256
// or row count disagrees with the manifest, or any row is not a strictly increasing minute close whose bucket start
// lies inside the exploration bounds and inside this UTC month. When the entry binds a receipts file
// (receiptsSha256), that file must exist, hash to it and hold `receipts` lines: receipts left behind by another
// fetch than the one that stored these rows are refused, not passed over. HELDOUT_R needs `access`.
export function readMonth(dir, asset, month, entry, range = EXPLORATION, access = null) {
  checkStoreAccess(range, access, dir);
  assertAsset(asset);
  const [monthStart, monthEnd] = monthRange(month), label = `${asset} ${month}`, files = monthPaths(dir, asset, month);
  let bytes;
  try { bytes = readFileSync(files.candles); }
  catch (error) { throw new Error(`${label}: candle file unreadable (${error.code ?? error.message})`); }
  if (sha256Hex(bytes) !== entry?.sha256) throw new Error(`${label}: candle file SHA-256 disagrees with the manifest`);
  if (bytes.length % ROW_BYTES || bytes.length / ROW_BYTES !== entry.rows)
    throw new Error(`${label}: candle file holds ${bytes.length / ROW_BYTES} rows, the manifest says ${entry.rows}`);
  const rows = entry.rows, time = new Float64Array(rows), close = new Float64Array(rows);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let previous = -Infinity;
  for (let i = 0; i < rows; i++) {
    const t = view.getFloat64(i * ROW_BYTES, true), price = view.getFloat64(i * ROW_BYTES + 32, true);
    const bucket = assertBucketAllowed(t - MINUTE, `${label} row ${i}`, range);
    if (bucket < monthStart || bucket >= monthEnd) throw new Error(`${label}: row ${i} (${iso(t)}) belongs to another month`);
    if (!(t > previous)) throw new Error(`${label}: rows are not strictly increasing at row ${i}`);
    if (!(Number.isFinite(price) && price > 0)) throw new Error(`${label}: invalid close at row ${i}`);
    time[i] = t; close[i] = price; previous = t;
  }
  if ((rows ? time[0] : null) !== entry.firstClose || (rows ? time[rows - 1] : null) !== entry.lastClose)
    throw new Error(`${label}: first/last close disagree with the manifest`);
  if (entry.receiptsSha256 !== undefined) {
    let receipts;
    try { receipts = readFileSync(files.receipts); }
    catch (error) { throw new Error(`${label}: receipts file unreadable (${error.code ?? error.message})`); }
    if (sha256Hex(receipts) !== entry.receiptsSha256) throw new Error(`${label}: receipts file SHA-256 disagrees with the manifest`);
    if (receiptLines(receipts) !== entry.receipts)
      throw new Error(`${label}: receipts file holds ${receiptLines(receipts)} receipts, the manifest says ${entry.receipts}`);
  }
  return {time, close};
}

// One asset's minute closes across ALL complete months of the manifest, {time: Float64Array, close: Float64Array},
// strictly increasing. Every complete month is verified (readMonth) on every call, whatever the filter;
// {fromClose, toClose} then keeps closes with fromClose <= time <= toClose (both inclusive, both optional).
// This vouches for the stored bytes only. Whether the store is the protocol's data (every month, whole, from the
// exchange) is storeCompleteness's question, and a caller that needs that must ask it. HELDOUT_R needs `access`.
export function loadSeries(dir = DEFAULT_DIR, asset, {fromClose = -Infinity, toClose = Infinity, range = EXPLORATION,
  access = null} = {}) {
  assertAsset(asset);
  if (typeof fromClose !== 'number' || typeof toClose !== 'number' || Number.isNaN(fromClose) || Number.isNaN(toClose))
    throw new Error('fromClose and toClose must be millisecond timestamps');
  const manifest = requireManifest(dir, range, access);
  const months = Object.entries(manifest.assets[asset]?.months ?? {})
    .filter(([, entry]) => entry.complete === true).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!months.length) throw new Error(`${asset}: no complete months in ${dir}`);
  const parts = [];
  let total = 0, previous = -Infinity;
  for (const [month, entry] of months) {
    const {time, close} = readMonth(dir, asset, month, entry, range, access);
    if (!time.length) continue;
    if (!(time[0] > previous)) throw new Error(`${asset} ${month}: overlaps the month before it`);
    previous = time[time.length - 1];
    const from = lowerBound(time, fromClose), to = lowerBound(time, toClose, true);
    if (to > from) { parts.push([time.subarray(from, to), close.subarray(from, to)]); total += to - from; }
  }
  const time = new Float64Array(total), close = new Float64Array(total);
  let offset = 0;
  for (const [t, c] of parts) { time.set(t, offset); close.set(c, offset); offset += t.length; }
  return {time, close};
}

// The same shape from [[timeMs, close], ...] (the bundled sample, synthetic series). Times must be strictly
// increasing minute closes and closes finite and positive, as market.js demands of the sample ("Replay times must
// increase", "Invalid market price"). No exploration bounds apply here: this never touches the candle store, and
// the bundled sample lies outside them.
export function seriesFromRows(rows) {
  if (!Array.isArray(rows)) throw new Error('seriesFromRows: rows must be an array of [timeMs, close]');
  const time = new Float64Array(rows.length), close = new Float64Array(rows.length);
  let previous = -Infinity;
  rows.forEach((row, i) => {
    if (!Array.isArray(row) || row.length !== 2) throw new Error(`seriesFromRows: row ${i} is not [timeMs, close]`);
    const [t, price] = row;
    if (!Number.isSafeInteger(t) || t % MINUTE || !(t > previous)) throw new Error(`seriesFromRows: times must be strictly increasing minute closes (row ${i})`);
    if (typeof price !== 'number' || !Number.isFinite(price) || !(price > 0)) throw new Error(`seriesFromRows: invalid close (row ${i})`);
    time[i] = t; close[i] = price; previous = t;
  });
  return {time, close};
}

// First index whose time is >= t (or > t with `after`), by binary search over a strictly increasing array.
function lowerBound(time, t, after = false) {
  let low = 0, high = time.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (time[middle] < t || (after && time[middle] === t)) low = middle + 1; else high = middle;
  }
  return low;
}

// Minute closes in [startClose, endClose], both inclusive: how many the range holds (expected), how many each asset
// observed, and how many both observed (shared: the minutes a replay scores, replay.js builds a frame only where
// `maps.LINK.has(row.time)`). Same counting as replay.js coverage: expectedCount = (e-s)/MINUTE+1. An observation
// that is not a minute close is refused, not counted: it would make coverage exceed what the range can hold.
export function coverage(market, startClose, endClose) {
  if (![startClose, endClose].every(t => Number.isSafeInteger(t) && t % MINUTE === 0) || endClose < startClose)
    throw new Error('coverage: startClose and endClose must be UTC minute closes with startClose <= endClose');
  const expected = (endClose - startClose) / MINUTE + 1, observed = {}, span = {};
  for (const asset of ASSETS) {
    const time = market?.[asset]?.time;
    if (!(time instanceof Float64Array)) throw new Error(`coverage: market.${asset} is not a series`);
    const from = lowerBound(time, startClose), to = lowerBound(time, endClose, true);
    for (let i = from; i < to; i++)
      if (time[i] % MINUTE || (i > from && !(time[i] > time[i - 1]))) throw new Error(`coverage: ${asset} times must be strictly increasing minute closes`);
    observed[asset] = to - from; span[asset] = {time, from, to};
  }
  let shared = 0, i = span.BTC.from, j = span.LINK.from;
  const btc = span.BTC.time, link = span.LINK.time;
  while (i < span.BTC.to && j < span.LINK.to) {
    if (btc[i] < link[j]) i++;
    else if (btc[i] > link[j]) j++;
    else { shared++; i++; j++; }
  }
  return {expected, observed, shared, sharedFraction: shared / expected};
}

// PROTOCOL.md "The study runs only on a complete store: every month from 2020-01 to 2025-09 present and complete
// for both assets, fetched from the exchange. A month that holds no row for an asset is not complete." Returns
// {complete, source, sourceIsExchange, problems}:
//   complete          every month of explorationMonths() has, for both assets, a manifest entry that is marked
//                     complete, whose stored [from, to) covers the whole month clipped to the exploration bounds (so
//                     2025-09 runs through the bucket starting 2025-09-29T23:59Z), that holds at least one row and
//                     at least one receipt, and whose files verify against it (readMonth, with a receipts file
//                     bound: a month no receipt vouches for was not fetched).
//   source            the manifest's source text; sourceIsExchange is true only when it is exactly SOURCE. This is
//                     the label alone: the receipts' side of "fetched from the exchange" is receiptsFromExchange
//                     below, and a caller needs both (research/study.mjs asks both).
//   problems          [{asset, month, problem}], one per failing month, assets in ASSETS order, months in time order.
// `complete` says nothing about the source: a caller needs both. A missing or unreadable manifest throws, as it
// does in loadSeries. Every month file is read once, so this costs about as much as loading both series.
export function storeCompleteness(dir = DEFAULT_DIR, range = EXPLORATION, access = null) {
  const manifest = requireManifest(dir, range, access), problems = [];
  for (const asset of ASSETS) for (const month of rangeMonths(range)) {
    const entry = manifest.assets[asset]?.months[month], [start, end] = monthRange(month);
    const from = Math.max(start, range.from), to = Math.min(end, range.to);
    let problem = null;
    if (!entry) problem = 'missing: the manifest has no entry for this month';
    else if (entry.complete !== true) problem = 'not marked complete';
    else if (!(Date.parse(entry.from) <= from && Date.parse(entry.to) >= to))
      problem = `stored for ${typeof entry.from === 'string' && typeof entry.to === 'string' ? `${entry.from} to ${entry.to}` : 'an unrecorded range'}` +
        `, which does not cover the whole month ${iso(from)} to ${iso(to)}`;
    else if (typeof entry.receiptsSha256 !== 'string') problem = 'no receipts file is bound to this month (the entry has no receiptsSha256)';
    // Amendment 2: "A month that holds no row for an asset is not complete." Checked before the files, from the
    // entry; readMonth below then makes sure the candle file holds what the entry says.
    else if (entry.rows === 0) problem = 'holds no row: a month without a single candle is not complete';
    else if (entry.receipts === 0) problem = 'holds no receipt: no exchange response vouches for this month';
    else try { readMonth(dir, asset, month, entry, range, access); }
    catch (error) { problem = `does not verify against the manifest: ${error.message.replace(`${asset} ${month}: `, '')}`; }
    if (problem) problems.push({asset, month, problem});
  }
  return {complete: problems.length === 0, source: manifest.source, sourceIsExchange: manifest.source === SOURCE, problems};
}

// The receipts' side of "fetched from the exchange" (PROTOCOL.md, Data boundary, as amended: it "is read from the
// store's own records (its source label and the request receipts bound to each month); that catches accidents and
// cannot prove where a file came from"). For every month of explorationMonths() whose manifest entry is marked
// complete and binds a receipts file, every line of that file is read: a receipt is from the exchange when it is
// a JSON object whose url parses, has the origin EXCHANGE_ORIGIN exactly (https, that host, no port, no user) and
// asks for that asset's candles (path /products/<ASSET>-USD/candles). Returns {receipts, fromExchange, elsewhere}:
// receipts and fromExchange are counts over the store, and elsewhere lists, per asset and month (ASSETS order, then
// time order), {asset, month, receipts, notFromExchange, example}, with example the origin of the first receipt that
// is not the exchange's ('not a URL' or 'not a receipt' when it has none). A receipts file that is absent or does not
// match the manifest is skipped here: storeCompleteness names that month. A month listed under elsewhere is not a
// month fetched from the exchange, whatever the manifest's label says.
export function receiptsFromExchange(dir = DEFAULT_DIR, range = EXPLORATION, access = null) {
  const manifest = requireManifest(dir, range, access), elsewhere = [];
  let receipts = 0, fromExchange = 0;
  for (const asset of ASSETS) for (const month of rangeMonths(range)) {
    const entry = manifest.assets[asset]?.months[month];
    if (entry?.complete !== true || typeof entry.receiptsSha256 !== 'string') continue;
    let bytes;
    try { bytes = readFileSync(monthPaths(dir, asset, month).receipts); } catch { continue; }
    if (sha256Hex(bytes) !== entry.receiptsSha256) continue;
    let count = 0, foreign = 0, example = null;
    for (const line of bytes.toString('utf8').split('\n')) {
      if (!line.length) continue;
      count++;
      let origin = 'not a receipt', path = null;
      try {
        const receipt = JSON.parse(line);
        if (receipt !== null && typeof receipt === 'object' && typeof receipt.url === 'string') {
          origin = 'not a URL';
          const url = new URL(receipt.url);
          origin = url.origin === 'null' ? `${url.protocol} (no origin)` : url.origin;
          path = url.username || url.password ? null : url.pathname;   // a user in the URL is not what the fetcher writes
        }
      } catch { /* origin stays what could be read */ }
      if (origin === EXCHANGE_ORIGIN && path === `/products/${asset}-USD/candles`) continue;
      foreign++;
      example ??= origin !== EXCHANGE_ORIGIN ? origin : path === null ? `${origin} with a user name in the URL` : `${origin}${path}`;
    }
    receipts += count; fromExchange += count - foreign;
    if (foreign) elsewhere.push({asset, month, receipts: count, notFromExchange: foreign, example});
  }
  return {receipts, fromExchange, elsewhere};
}

// Receipts received too early (research/HOLDOUT_R.md: no held-out candle before the freeze and before the data is
// complete; research/heldout-gate.mjs notBefore). For every month of the range whose manifest entry is marked
// complete and binds a receipts file that still matches it, each receipt whose receivedAt is not a time at or after
// `notBefore` (milliseconds), or whose HTTP Date, when it parses, falls before notBefore's second. A receipt without a
// Date header is judged by receivedAt alone. Returns [{asset, month, receipts, early, first}], ASSETS order then time
// order, for the months that hold one: `early` counts them and `first` is the earliest time any of them shows (ISO, or
// null when none could be read). A month whose receipts file is absent or does not match is not read here:
// storeCompleteness names it, and the fetcher fetches it again. HELDOUT_R needs `access`.
export function earlyReceipts(dir, range, notBefore, access = null) {
  if (!Number.isFinite(notBefore)) throw new Error('earlyReceipts: notBefore must be a time in milliseconds');
  const manifest = requireManifest(dir, range, access), found = [];
  for (const asset of ASSETS) for (const month of rangeMonths(range)) {
    const entry = manifest.assets[asset]?.months[month];
    if (entry?.complete !== true || typeof entry.receiptsSha256 !== 'string') continue;
    let bytes;
    try { bytes = readFileSync(monthPaths(dir, asset, month).receipts); } catch { continue; }
    if (sha256Hex(bytes) !== entry.receiptsSha256) continue;
    const {receipts, early, first} = earlyInReceipts(bytes, notBefore);
    if (early) found.push({asset, month, receipts, early, first});
  }
  return found;
}

// One receipts file's bytes against notBefore, by earlyReceipts' rule: {receipts, early, first (ISO or null)}. It
// reads the bytes only, with no manifest, so research/fetch-candles.mjs can also ask it of a file it would replace.
export function earlyInReceipts(bytes, notBefore) {
  if (!Number.isFinite(notBefore)) throw new Error('earlyInReceipts: notBefore must be a time in milliseconds');
  const second = Math.floor(notBefore / 1000) * 1000;
  let receipts = 0, early = 0, first = Infinity;
  for (const line of Buffer.from(bytes).toString('utf8').split('\n')) {
    if (!line.length) continue;
    receipts++;
    let receivedAt = NaN, dated = NaN;
    try {
      const receipt = JSON.parse(line);
      if (typeof receipt?.receivedAt === 'number') receivedAt = receipt.receivedAt;
      if (typeof receipt?.httpDate === 'string') dated = Date.parse(receipt.httpDate);
    } catch { /* unreadable: no time, so early */ }
    if (!(receivedAt >= notBefore) || dated < second) {
      early++;
      for (const time of [receivedAt, dated]) if (Number.isFinite(time) && time < first) first = time;
    }
  }
  return {receipts, early, first: Number.isFinite(first) ? iso(first) : null};
}

// What the receipts files on disk are, per asset, for the manifest's complete months: {files, receipts, sha256}
// with files = receipts files found, receipts = their lines in total, sha256 = {"YYYY-MM": SHA-256 of that file}
// in time order. Read from the files themselves, not from the manifest, so a record can state what was on disk;
// a month whose receipts file is absent is not counted (readMonth and storeCompleteness are what refuse it).
export function receiptsSummary(dir = DEFAULT_DIR, range = EXPLORATION, access = null) {
  const manifest = requireManifest(dir, range, access), summary = {};
  for (const asset of ASSETS) {
    const months = manifest.assets[asset]?.months ?? {}, sha256 = {};
    let receipts = 0;
    for (const month of Object.keys(months).sort()) {
      if (months[month].complete !== true) continue;
      let bytes;
      try { bytes = readFileSync(monthPaths(dir, asset, month).receipts); } catch { continue; }
      sha256[month] = sha256Hex(bytes); receipts += receiptLines(bytes);
    }
    summary[asset] = {files: Object.keys(sha256).length, receipts, sha256};
  }
  return summary;
}

// The manifest content suitable for committing (PROTOCOL.md: "per-month row counts, coverage, receipt counts and a
// SHA-256 of each month's stored series and receipts so a re-fetch can be compared"): format, source, bounds and,
// per complete month in time order, row count, close range, SHA-256 of the series, request count, receipt count
// and SHA-256 of the receipts file, fetch time, fetched range, duplicate rows, empty responses and whether the last
// wanted bucket came back. A field the entry does not carry is null. No receipt content, no request URL, no path.
export function publicManifest(dir = DEFAULT_DIR, range = EXPLORATION, access = null) {
  const manifest = requireManifest(dir, range, access), assets = {};
  for (const asset of ASSETS) {
    if (!manifest.assets[asset]) continue;
    const months = {};
    for (const month of Object.keys(manifest.assets[asset].months).sort()) {
      const entry = manifest.assets[asset].months[month];
      if (entry.complete !== true) continue;
      months[month] = {rows: entry.rows, firstClose: entry.firstClose, lastClose: entry.lastClose, sha256: entry.sha256,
        requests: entry.requests ?? null, receipts: entry.receipts ?? null, receiptsSha256: entry.receiptsSha256 ?? null,
        emptyResponses: entry.emptyResponses ?? null, lastBucketPresent: entry.lastBucketPresent ?? null,
        fetchedAt: entry.fetchedAt ?? null, complete: true, from: entry.from ?? null, to: entry.to ?? null,
        duplicateRows: entry.duplicateRows ?? null};
    }
    assets[asset] = {months};
  }
  return {format: manifest.format, source: manifest.source, bounds: {...manifest.bounds}, assets};
}
