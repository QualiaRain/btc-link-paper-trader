// Cross-venue check of the exploration nominee's confirmation trades (research/diagnostics/run.mjs).
//
//   NODE_USE_ENV_PROXY=1 node research/diagnostics/cross-venue.mjs [--diagnostics research/results/diagnostics.json]
//     [--data .research-data] [--cache .research-data-binance] [--out research/results/cross-venue.json]
//     [--report research/DIAGNOSTICS.md] [--published research/results/cross-venue.json] [--offline]
//   Paths other than --data are read against the repository root when relative and used as given when absolute.
//
// It reprices the same trades (the confirmation trades the diagnostics logged, at Coinbase closes) at Binance spot
// closes. Source: Binance's public daily archives of one-minute klines on data.binance.vision, for LINKUSDT and
// BTCUSDT, ONLY for the UTC dates on which a trade's entry or exit minute falls. Every file is checked against the
// SHA-256 Binance publishes beside it (the .CHECKSUM file) before it is read, and kept in a git-ignored cache
// folder; a cached file that still verifies is not fetched again. The published SHA-256 of every file is recorded in
// the output (files[].sha256), and the committed research/results/cross-venue.json is the record a later run checks
// against (--published): every file must hash to the value recorded there when one is recorded. An offline run
// requires a recorded value for every file, so it checks the cache against what Binance published on the online run,
// not only against the .CHECKSUM file cached beside it. By default the output replaces that record. One rule covers
// every run, complete or stopped early (status 'not-cached' or 'unreachable'), whatever --published names: no run
// writes a record that has lost a recorded value of the record it replaces. The values of files the run did not read,
// from the record at --out and from --published, go into carried[], and a later run is held to them as well. A run
// stops with an error, and writes neither output, if --report names the same file as --out or --published, if --out
// and --published record different values for a file, if a file it reads differs from the value recorded at --out (a
// fetched one is then not cached), or if an entry of either record is malformed (readRecorded below). The report is
// rendered before either output is written.
// Hard limits, with no override: a date is refused unless the whole day lies inside the exploration range
// [2020-01-01, 2025-09-30), and no other host is contacted. Redirects are refused (fetch with redirect: 'error'), so
// a reply from the archive host cannot send the request on to another host. With --offline nothing is fetched at all;
// a needed file missing from the cache gives status 'not-cached'. If
// the host cannot be reached (a network failure or timeout, or an HTTP 5xx, three times), status is 'unreachable'.
// Either way the output says so and the report's cross-venue section says the check did not run. The report is
// written with the comparison with PR #18's stress output that research/diagnostics/run.mjs and render.mjs include
// (research/results/stress-crosscheck.json, while it still matches the diagnostics), so a rerun that gives the same
// numbers gives the same report. Any other failure
// is thrown: it is an error, not an outage. That includes a refused date or host, a redirect, an HTTP 3xx or 4xx
// reply (a refusal by a proxy among them), a file that fails its SHA-256, CRC-32 or row checks, and a file whose
// SHA-256 differs from the recorded one.
//
// Alignment: the store stamps a Coinbase candle with its close time T; a Binance kline is stamped with its open time,
// so the Binance minute that closes at T is the kline that opens at T - 60 s. Binance quotes USDT, Coinbase USD;
// the repricing uses each trade's price ratio, in which the USDT/USD level cancels.
// Simulated cash only; this changes no record and no label.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateRawSync, crc32} from 'node:zlib';
import {MINUTE, DAY, ASSETS, lowerBound} from '../windows.mjs';
import {confirmationP} from '../stats.mjs';
import {DEFAULT_DIR, EXPLORATION_FROM, RESERVED_FROM, loadSeries} from '../dataset.mjs';
import {COSTS} from '../settings.mjs';
import {reprice} from './repricer.mjs';
import {checkStore} from './run.mjs';
import {renderDiagnostics, crossVenueMatches} from './render.mjs';
import {OUT as STRESS_CHECK} from './stress-crosscheck.mjs';

export const FORMAT = 'paper-trail-cross-venue-v1';
export const HOST = 'data.binance.vision';
export const SOURCE = 'Binance spot one-minute klines, public daily archives at https://data.binance.vision ' +
  '(LINKUSDT, BTCUSDT), each file checked against its published SHA-256';
export const SYMBOLS = Object.freeze({BTC: 'BTCUSDT', LINK: 'LINKUSDT'});
// A premium day: a trade day on which Coinbase traded this far or more away from Binance at some minute. Chosen
// after looking at these days; a diagnostic on seen data, not a rule.
export const PREMIUM_DAY_PCT = 7;
const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
export const DEFAULTS = Object.freeze({diagnostics: 'research/results/diagnostics.json', data: DEFAULT_DIR,
  cache: '.research-data-binance', out: 'research/results/cross-venue.json', report: 'research/DIAGNOSTICS.md',
  published: 'research/results/cross-venue.json'});

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const dayOf = time => new Date(time).toISOString().slice(0, 10);

// The hard date rule: the whole UTC day [date 00:00, next day 00:00) inside [EXPLORATION_FROM, RESERVED_FROM).
export function assertDateAllowed(date) {
  const match = typeof date === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const start = match ? Date.UTC(+match[1], +match[2] - 1, +match[3]) : NaN;
  if (!match || dayOf(start) !== date) throw new Error(`Not a date: ${date}`);
  if (!(start >= EXPLORATION_FROM && start + DAY <= RESERVED_FROM))
    throw new Error(`${date} is outside the exploration range [2020-01-01, 2025-09-30); refused, there is no override`);
  return start;
}

// The archive URL of one symbol-day, and its checksum file. The only URLs this file ever requests.
export function archiveUrl(symbol, date) {
  if (!Object.values(SYMBOLS).includes(symbol)) throw new Error(`Unknown symbol: ${symbol}`);
  assertDateAllowed(date);
  const url = new URL(`https://${HOST}/data/spot/daily/klines/${symbol}/1m/${symbol}-1m-${date}.zip`);
  if (url.hostname !== HOST || url.protocol !== 'https:') throw new Error('Refused: not the archive host');
  return {zip: url.href, checksum: `${url.href}.CHECKSUM`, name: `${symbol}-1m-${date}.zip`};
}

// A .CHECKSUM file holds "<sha256>  <file name>". Throws unless it names this file and the bytes hash to it.
export function verifyChecksum(bytes, checksumText, name) {
  const match = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/.exec(String(checksumText).trim());
  if (!match) throw new Error(`${name}: unreadable checksum file`);
  if (match[2] !== name) throw new Error(`${name}: the checksum file names ${match[2]}`);
  const actual = sha256(bytes);
  if (actual !== match[1]) throw new Error(`${name}: SHA-256 ${actual} differs from the published ${match[1]}`);
  return match[1];
}

// The one file of a single-entry zip archive (stored or deflated), checked against its CRC-32 and size.
export function unzipSingle(bytes) {
  const buffer = Buffer.from(bytes);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip archive (no end-of-central-directory record)');
  if (buffer.readUInt16LE(eocd + 10) !== 1) throw new Error('Expected a zip archive with exactly one file');
  const cd = buffer.readUInt32LE(eocd + 16);
  if (buffer.readUInt32LE(cd) !== 0x02014b50) throw new Error('Bad central directory');
  const method = buffer.readUInt16LE(cd + 10), crc = buffer.readUInt32LE(cd + 16);
  const compressed = buffer.readUInt32LE(cd + 20), size = buffer.readUInt32LE(cd + 24), local = buffer.readUInt32LE(cd + 42);
  if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('Bad local file header');
  const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  const data = buffer.subarray(start, start + compressed);
  const out = method === 8 ? inflateRawSync(data) : method === 0 ? Buffer.from(data) : null;
  if (!out) throw new Error(`Unsupported zip method ${method}`);
  if (out.length !== size || (crc32(out) >>> 0) !== crc) throw new Error('The zip entry fails its size or CRC-32 check');
  return out;
}

// Kline CSV rows to {closeTimeMs: close}. Open times are in ms, or in microseconds in newer files; a header line,
// if any, is skipped.
export function parseKlines(text) {
  const closes = new Map();
  for (const line of String(text).split('\n')) {
    const cells = line.trim().split(',');
    if (cells.length < 5 || !/^\d+$/.test(cells[0])) continue;
    let open = Number(cells[0]);
    if (open > 1e14) open = Math.floor(open / 1000);
    const close = Number(cells[4]);
    if (!Number.isSafeInteger(open) || open % MINUTE || !(close > 0)) throw new Error(`Bad kline row: ${line.slice(0, 80)}`);
    closes.set(open + MINUTE, close);
  }
  return closes;
}

// Only these two errors mean "the check did not run"; runCrossVenue rethrows every other error.
export class Unreachable extends Error {}
export class NotCached extends Error {}
// A reply that is not an outage: a redirect or an HTTP 3xx or 4xx. Thrown at once, not retried.
export class Refused extends Error {}

export async function fetchBytes(url, fetcher = globalThis.fetch) {
  if (new URL(url).hostname !== HOST) throw new Error('Refused: not the archive host');
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetcher(url, {redirect: 'error', signal: AbortSignal.timeout(60000)});
      if (response.status >= 300 && response.status < 500) throw new Refused(`${url}: HTTP ${response.status}; refused, not an outage`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (error instanceof Refused) throw error;
      // fetch with redirect: 'error' rejects a redirect with TypeError('fetch failed', {cause: 'unexpected redirect'}).
      if (/redirect/i.test(String(error?.cause?.message ?? ''))) throw new Refused(`${url}: a redirect; refused, not an outage`);
      last = error;
    }
  }
  throw new Unreachable(`${url}: ${last?.message ?? last}`);
}

// One symbol-day: from the cache when it verifies, else fetched (unless offline), verified, cached. recorded is the
// published SHA-256 the committed record keeps for this file, or undefined; offline, it is required. held is the value
// the record at out, which the run would replace, keeps for it, or undefined. A file that fails either is not cached.
export async function archive(symbol, date, cache, offline, fetcher, recorded, held, out) {
  const {zip, checksum, name} = archiveUrl(symbol, date);
  const zipPath = join(cache, name), sumPath = `${zipPath}.CHECKSUM`;
  let bytes = existsSync(zipPath) ? readFileSync(zipPath) : null, sum = existsSync(sumPath) ? readFileSync(sumPath, 'utf8') : null;
  let fetched = false;
  try { if (bytes && sum) verifyChecksum(bytes, sum, name); else throw new Error('not cached'); }
  catch {
    if (offline) throw new NotCached(`${name}: not in the cache and --offline was given`);
    [bytes, sum] = [await fetchBytes(zip, fetcher), (await fetchBytes(checksum, fetcher)).toString('utf8')];
    fetched = true;
  }
  const published = verifyChecksum(bytes, sum, name);
  if (recorded === undefined && offline)
    throw new Error(`${name}: no published SHA-256 is recorded for it, so an offline run could check the cache only against itself; refused`);
  if (recorded !== undefined && published !== recorded)
    throw new Error(`${name}: SHA-256 ${published} differs from the recorded published value ${recorded}`);
  if (held !== undefined && published !== held)
    throw new Error(`${symbol} ${date}: SHA-256 ${published} differs from ${held}, recorded in ${out}, which this run would replace; refused`);
  if (fetched) { mkdirSync(cache, {recursive: true}); writeFileSync(zipPath, bytes); writeFileSync(sumPath, sum); }
  const closes = parseKlines(unzipSingle(bytes).toString('utf8'));
  return {file: {symbol, date, url: zip, sha256: published, verified: true, matchesRecorded: recorded === undefined ? null : true,
    rows: closes.size}, fetched, closes};
}

// The repricing, given the trades and a Binance close lookup (pure; research/diagnostics/variant-sim.test.mjs's
// sibling test drives it on synthetic numbers).
//   trades   diagnostics.trades.list.confirmation: {window, asset, entry, exit (close times, ISO), entryClose,
//            exitClose, spent, proceeds}.
//   windows  the confirmation windows' indexes, in order; coinbaseR their recorded per-window returns.
//   venue(asset, closeTimeMs) the Binance close of the minute closing then, or undefined.
// Two ways, both on the same trade set:
//   replay     research/diagnostics/repricer.mjs replays each window's fills in the engine's order at the venue's
//              closes, with the protocol's default costs: budgets are recomputed from the cash, as in a run.
//   sameSpend  each trade keeps its spend and its own round-trip cost factor, (proceeds / spent) / (exit / entry)
//              at Coinbase, and only the price ratio changes: P&L = spent x (factor x venue exit / venue entry - 1).
export function repriceAtVenue({trades, windows, coinbaseR, venue}) {
  const missing = trades.filter(t => venue(t.asset, Date.parse(t.entry)) === undefined || venue(t.asset, Date.parse(t.exit)) === undefined);
  const perTrade = trades.map(t => {
    const e = venue(t.asset, Date.parse(t.entry)), x = venue(t.asset, Date.parse(t.exit));
    const factor = (t.proceeds / t.spent) / (t.exitClose / t.entryClose);
    return {window: t.window, asset: t.asset, entry: t.entry, exit: t.exit, coinbase: {entry: t.entryClose, exit: t.exitClose,
      pnlPct: 100 * (t.proceeds - t.spent) / 1000}, venue: {entry: e ?? null, exit: x ?? null,
      pnlPct: e === undefined || x === undefined ? null : 100 * t.spent * (factor * x / e - 1) / 1000},
      premiumPct: {entry: e === undefined ? null : 100 * (t.entryClose / e - 1), exit: x === undefined ? null : 100 * (t.exitClose / x - 1)}};
  });
  const groupsOf = list => {
    const events = new Map();
    for (const t of list) for (const [time, side] of [[Date.parse(t.entry), 'buys'], [Date.parse(t.exit), 'sells']]) {
      if (!events.has(time)) events.set(time, {frame: time, closeOut: false, sells: [], buys: []});
      events.get(time)[side].push(ASSETS.indexOf(t.asset));
    }
    return [...events.values()].sort((a, b) => a.frame - b.frame).map(g => ({...g, sells: g.sells.sort(), buys: g.buys.sort()}));
  };
  const cbClose = new Map();
  for (const t of trades) { cbClose.set(`${t.asset}|${Date.parse(t.entry)}`, t.entryClose); cbClose.set(`${t.asset}|${Date.parse(t.exit)}`, t.exitClose); }
  const rows = windows.map(index => {
    const list = trades.filter(t => t.window === index), groups = groupsOf(list);
    const at = lookup => reprice(groups, (a, time) => lookup(ASSETS[a], time), COSTS.default).returnPct;
    const cbReplay = list.length ? at((asset, time) => cbClose.get(`${asset}|${time}`)) : 0;
    const complete = list.every(t => !missing.includes(t));
    return {index, coinbase: coinbaseR[windows.indexOf(index)], coinbaseReplay: cbReplay,
      replay: !complete ? null : list.length ? at(venue) : 0,
      sameSpend: !complete ? null : perTrade.filter(t => t.window === index).reduce((s, t) => s + t.venue.pnlPct, 0)};
  });
  const test = key => { const t = confirmationP(rows.map(r => r[key] ?? NaN)); return {n: t.n, mean: t.mean, p: t.p, pT: t.pT, pResample: t.pResample}; };
  const byAsset = Object.fromEntries(ASSETS.map(asset => {
    const mine = perTrade.filter(t => t.asset === asset);
    return [asset, {trades: mine.length, coinbasePct: mine.reduce((s, t) => s + t.coinbase.pnlPct, 0),
      venuePct: mine.reduce((s, t) => s + (t.venue.pnlPct ?? 0), 0)}];
  }));
  // Per trade day (the UTC day of the entry minute) and asset: the trades' points at each venue and the largest
  // gap between the venues at their entries and exits.
  const byDay = [];
  for (const t of perTrade) {
    const date = dayOf(Date.parse(t.entry) - MINUTE);
    let day = byDay.find(x => x.date === date && x.asset === t.asset);
    if (!day) { day = {date, asset: t.asset, trades: 0, coinbasePct: 0, venuePct: 0, largestTradeGapPct: 0}; byDay.push(day); }
    day.trades++; day.coinbasePct += t.coinbase.pnlPct; day.venuePct += t.venue.pnlPct ?? 0;
    for (const gap of [t.premiumPct.entry, t.premiumPct.exit]) if (gap !== null && Math.abs(gap) > Math.abs(day.largestTradeGapPct)) day.largestTradeGapPct = gap;
  }
  const total = side => perTrade.reduce((s, t) => s + (t[side].pnlPct ?? 0), 0);
  return {missingTrades: missing.length, perTrade, perWindow: rows,
    replayCheckMaxDiff: Math.max(...rows.map(r => Math.abs(r.coinbaseReplay - r.coinbase))),
    summary: {coinbase: test('coinbase'), replay: test('replay'), sameSpend: test('sameSpend')}, byAsset, byDay,
    totals: {coinbasePct: total('coinbase'), venuePct: total('venue')}};
}

// The report a cross-venue run writes: the diagnostics with this result as their cross-venue section and, as
// research/diagnostics/run.mjs and render.mjs's renderCommitted() do, with the committed comparison with PR #18's
// stress output. renderDiagnostics() leaves that comparison out when it no longer matches the diagnostics.
export function reportWith(diagnostics, result) {
  const stressPath = resolve(REPOSITORY, STRESS_CHECK);
  return renderDiagnostics(diagnostics, result, existsSync(stressPath) ? JSON.parse(readFileSync(stressPath, 'utf8')) : null);
}

// The published SHA-256 values a record holds, as a Map from "SYMBOL date": of the files its run verified (files[])
// and of those it carried over unread (carried[]). Empty when no path is given or no file is there. An entry that
// cannot be used is refused, not skipped: skipping it would leave its file unchecked without a word. That includes a
// files[] entry not marked verified: true. No run writes one, so the record was edited or damaged, and nothing says
// whether its value was ever checked.
function readRecorded(path) {
  const values = new Map();
  if (!path || !existsSync(resolve(REPOSITORY, path))) return values;
  const record = JSON.parse(readFileSync(resolve(REPOSITORY, path), 'utf8'));
  if (!Array.isArray(record?.files) || !Array.isArray(record.carried ?? [])) throw new Error(`${path}: not a cross-venue record (files[] or carried[] is not a list); refused`);
  for (const [list, entries] of [['files', record.files], ['carried', record.carried ?? []]]) entries.forEach((f, i) => {
    const refuse = why => { throw new Error(`${path}: ${list}[${i}] (${f?.symbol} ${f?.date}): ${why}; refused`); };
    try { archiveUrl(f?.symbol, f?.date); } catch (error) { refuse(error.message); }
    if (typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) refuse('sha256 is not 64 lower-case hexadecimal digits');
    if (list === 'files' && f.verified !== true) refuse('not marked verified: true');
    const key = `${f.symbol} ${f.date}`;
    if (values.has(key) && values.get(key).sha256 !== f.sha256) refuse('the record holds another SHA-256 for the same file');
    values.set(key, {symbol: f.symbol, date: f.date, sha256: f.sha256});
  });
  return values;
}

// store is the candle store check and reader. Like fetcher it is for the tests, which have no store: the command line
// below builds its options from a fixed list of flags, and neither is among them.
export async function runCrossVenue(options = {}) {
  const {diagnostics = DEFAULTS.diagnostics, data = DEFAULTS.data, cache = DEFAULTS.cache, out = DEFAULTS.out,
    report = DEFAULTS.report, published = DEFAULTS.published, offline = false, log = () => {}, fetcher,
    store = {check: checkStore, load: loadSeries}} = options;
  for (const [flag, path] of [['--out', out], ['--published', published]]) if (report && path && resolve(REPOSITORY, report) === resolve(REPOSITORY, path))
    throw new Error(`--report ${report} names the same file as ${flag}: the report would overwrite the record; refused`);
  const diag = JSON.parse(readFileSync(resolve(REPOSITORY, diagnostics), 'utf8'));
  // Read before anything is fetched or written: the values this run checks against, and those of the record it replaces.
  const recorded = readRecorded(published), replaced = readRecorded(out);
  for (const [key, {sha256: value}] of replaced) if (recorded.has(key) && recorded.get(key).sha256 !== value)
    throw new Error(`${key}: ${out} records SHA-256 ${value} and ${published} records ${recorded.get(key).sha256}; refused`);
  const trades = diag.trades.list.confirmation;
  const windows = diag.baseline.default.confirmation.perWindow.map(w => w.index);
  const coinbaseR = diag.baseline.default.confirmation.perWindow.map(w => w.r ?? NaN);
  const needed = [];
  for (const t of trades) for (const time of [Date.parse(t.entry), Date.parse(t.exit)]) {
    const date = dayOf(time - MINUTE), symbol = SYMBOLS[t.asset];
    assertDateAllowed(date);
    if (!needed.some(n => n.symbol === symbol && n.date === date)) needed.push({symbol, date, asset: t.asset});
  }
  needed.sort((a, b) => (a.symbol + a.date < b.symbol + b.date ? -1 : 1));
  const code = ['research/diagnostics/cross-venue.mjs', 'research/diagnostics/repricer.mjs']
    .map(file => ({file, sha256: sha256(readFileSync(join(REPOSITORY, file)))}));
  const base = {format: FORMAT, source: SOURCE, host: HOST, code, tradeSetSha256: diag.trades.confirmationTradeSetSha256,
    alignment: 'A Coinbase candle stamped with its close time T is matched with the Binance kline that opens at T - 60 s.',
    checksums: 'files[].sha256 is the SHA-256 Binance published beside each file (.CHECKSUM), checked against its bytes. ' +
      'A later run checks every file against the value recorded here (matchesRecorded); an offline run requires one.',
    dates: needed.map(n => `${n.symbol} ${n.date}`)};
  const files = [], closes = Object.fromEntries(ASSETS.map(a => [a, new Map()]));
  let status = 'ran', reason = null;
  for (const n of needed) {
    try {
      const key = `${n.symbol} ${n.date}`;
      const got = await archive(n.symbol, n.date, resolve(REPOSITORY, cache), offline, fetcher, recorded.get(key)?.sha256, replaced.get(key)?.sha256, out);
      files.push(got.file);
      for (const [time, close] of got.closes) closes[n.asset].set(time, close);
      log(`${n.symbol} ${n.date}: verified (${got.fetched ? 'fetched' : 'cache'})`);
    } catch (error) {
      if (!(error instanceof Unreachable || error instanceof NotCached)) throw error;   // an error, not an outage
      status = error instanceof NotCached ? 'not-cached' : 'unreachable'; reason = error.message;
      log(`not reached: ${error.message}`);
      break;
    }
  }
  // Every recorded value of a file this run did not read. They are not called verified: this run did not check them.
  const read = new Set(files.map(f => `${f.symbol} ${f.date}`));
  const carried = [...new Map([...recorded, ...replaced])].filter(([key]) => !read.has(key)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, value]) => value);
  const kept = carried.length ? {carried, carriedNote: 'carried[].sha256 is the published SHA-256 an earlier record ' +
    'kept for a file this run did not read. This run did not check it; a later run checks that file against it.'} : {};
  let result;
  if (status !== 'ran') {
    result = {...base, status, reason, files, ...kept};
  } else {
    const venue = (asset, time) => closes[asset].get(time);
    const priced = repriceAtVenue({trades, windows, coinbaseR, venue});
    // How far Coinbase traded from Binance over each whole day fetched: the largest gap, minute by minute, against
    // the store's Coinbase closes (read-only; the store must be the complete exchange store, as in run.mjs).
    store.check(data);
    const days = [];
    for (const asset of ASSETS) {
      const series = store.load(data, asset);
      for (const n of needed.filter(x => x.asset === asset)) {
        const start = assertDateAllowed(n.date) + MINUTE, end = start + DAY;
        let largest = 0, at = null, compared = 0;
        for (let i = lowerBound(series.time, start); i < series.time.length && series.time[i] < end; i++) {
          const v = closes[asset].get(series.time[i]);
          if (v === undefined) continue;
          compared++;
          const gap = 100 * (series.close[i] / v - 1);
          if (Math.abs(gap) > Math.abs(largest)) { largest = gap; at = new Date(series.time[i]).toISOString(); }
        }
        days.push({asset, date: n.date, minutesCompared: compared, largestPremiumPct: largest, at});
      }
    }
    // Premium days: trade days whose largest gap over the whole day is PREMIUM_DAY_PCT or more.
    const premium = priced.byDay.filter(x => Math.abs(days.find(y => y.date === x.date && y.asset === x.asset)?.largestPremiumPct ?? 0) >= PREMIUM_DAY_PCT);
    const premiumDays = {thresholdPct: PREMIUM_DAY_PCT, days: premium.map(x => ({date: x.date, asset: x.asset,
      largestPremiumPct: days.find(y => y.date === x.date && y.asset === x.asset).largestPremiumPct})),
      trades: premium.reduce((s, x) => s + x.trades, 0), coinbasePct: premium.reduce((s, x) => s + x.coinbasePct, 0),
      venuePct: premium.reduce((s, x) => s + x.venuePct, 0)};
    result = {...base, status, files, ...kept, ...priced, days, premiumDays};
  }
  const json = JSON.stringify(result, (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value), 1) + '\n';
  const parsed = JSON.parse(json);
  if (report && !crossVenueMatches(diag, parsed)) throw new Error('The cross-venue result does not match the diagnostics trade set');
  const markdown = report ? reportWith(diag, parsed) : null;   // rendered before either file is written, as run.mjs does
  if (out) writeFileSync(resolve(REPOSITORY, out), json);
  if (report) writeFileSync(resolve(REPOSITORY, report), markdown);
  return parsed;
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  const argv = process.argv.slice(2), options = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--offline') { options.offline = true; continue; }
    const key = {'--diagnostics': 'diagnostics', '--data': 'data', '--cache': 'cache', '--out': 'out', '--report': 'report',
      '--published': 'published'}[argv[i]];
    if (!key || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    options[key] = argv[++i];
  }
  const done = await runCrossVenue({...options, log: line => console.log(line)});
  console.log(done.status === 'ran'
    ? `Binance replay mean ${done.summary.replay.mean} p ${done.summary.replay.p}; same-spend mean ${done.summary.sameSpend.mean} p ${done.summary.sameSpend.p}`
    : `not run: ${done.reason}`);
}
