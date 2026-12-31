#!/usr/bin/env node
// Descriptive only: counts the zero-volume rows in a candle store that research/fetch-candles.mjs already wrote.
// For each asset it reports how many rows have zero volume, how many of those are flat (open, high, low and close
// equal), and how many close at a different price from the row before. It reads the store read-only, fetches
// nothing, selects nothing and simulates no account. It is not part of the exploration protocol.
//
//   node research/zero-volume-rows.mjs [--dir .research-data]
//
// Every complete month is first verified with research/dataset.mjs readMonth (SHA-256 against the manifest, row
// count, minute closes inside the exploration bounds). The output's `months` maps each month to the candle file's
// SHA-256, so it can be compared with `data.manifest` in research/results/exploration.json.
// Row layout (research/dataset.mjs): little-endian Float64 [closeTimeMs, low, high, open, close, volume].
import {readFileSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {ASSETS, DEFAULT_DIR, ROW_BYTES, ROW_VALUES, readManifest, readMonth, monthPaths} from './dataset.mjs';

// rows: iterable of [closeTimeMs, low, high, open, close, volume] in time order. A row's "previous close" is the close
// of the row before it in this sequence, across month boundaries; the first row has none.
export function summarizeZeroVolume(rows) {
  const out = {rows: 0, zeroVolume: 0, flat: 0, closeDiffersFromPrevious: 0, noPreviousRow: 0, byYear: {}};
  let previousClose = null;
  for (const [time, low, high, open, close, volume] of rows) {
    out.rows++;
    if (volume === 0) {
      out.zeroVolume++;
      if (open === high && high === low && low === close) out.flat++;
      const year = new Date(time - 60000).getUTCFullYear();
      const y = (out.byYear[year] ??= {zeroVolume: 0, closeDiffersFromPrevious: 0});
      y.zeroVolume++;
      if (previousClose === null) out.noPreviousRow++;
      else if (close !== previousClose) { out.closeDiffersFromPrevious++; y.closeDiffersFromPrevious++; }
    }
    previousClose = close;
  }
  return out;
}

function* storeRows(dir, asset, months) {
  for (const [month, entry] of months) {
    readMonth(dir, asset, month, entry);
    const bytes = readFileSync(monthPaths(dir, asset, month).candles);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let r = 0; r < bytes.length / ROW_BYTES; r++) {
      const row = new Array(ROW_VALUES);
      for (let k = 0; k < ROW_VALUES; k++) row[k] = view.getFloat64(r * ROW_BYTES + 8 * k, true);
      yield row;
    }
  }
}

export function zeroVolumeReport(dir = DEFAULT_DIR) {
  const manifest = readManifest(dir);
  if (!manifest) throw new Error(`${dir}: no manifest; this script only reads a store research/fetch-candles.mjs wrote`);
  const assets = {};
  for (const asset of ASSETS) {
    const months = Object.entries(manifest.assets[asset]?.months ?? {}).filter(([, e]) => e.complete === true)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    assets[asset] = {...summarizeZeroVolume(storeRows(dir, asset, months)),
      months: Object.fromEntries(months.map(([month, entry]) => [month, entry.sha256]))};
  }
  return {what: 'zero-volume rows in the candle store (descriptive; research/zero-volume-rows.mjs)', assets};
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  const args = process.argv.slice(2), at = args.indexOf('--dir');
  const unknown = args.filter((a, i) => a !== '--dir' && !(at >= 0 && i === at + 1));
  if (unknown.length || (at >= 0 && !args[at + 1])) {
    console.error('usage: node research/zero-volume-rows.mjs [--dir <candle store>]');
    process.exit(2);
  }
  process.stdout.write(`${JSON.stringify(zeroVolumeReport(at >= 0 ? args[at + 1] : DEFAULT_DIR), null, 2)}\n`);
}
