// The candle fields the study does not load (open, high, low, volume), for post-run diagnostics. Read-only on the
// candle store; never fetches. research/dataset.mjs loadSeries returns time and close only; this reads the same
// month files, checks each one against its manifest entry's SHA-256 (as readMonth does), and checks that every row's
// time and close equal the series loadSeries returned, so each field is aligned to the market's rows.
// Row layout (research/dataset.mjs): little-endian Float64 [closeTimeMs, low, high, open, close, volume].
import {readFileSync} from 'node:fs';
import {ASSETS, ROW_BYTES, readManifest, monthPaths, sha256Hex} from '../dataset.mjs';

export function loadCandles(dir, market) {
  const manifest = readManifest(dir);
  if (!manifest) throw new Error(`${dir}: no manifest`);
  const out = {};
  for (const asset of ASSETS) {
    const series = market[asset], rows = series.time.length;
    const fields = {open: new Float64Array(rows), high: new Float64Array(rows), low: new Float64Array(rows),
      volume: new Float64Array(rows)};
    const months = Object.entries(manifest.assets[asset]?.months ?? {}).filter(([, e]) => e.complete === true)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    let at = 0;
    for (const [month, entry] of months) {
      const bytes = readFileSync(monthPaths(dir, asset, month).candles);
      if (sha256Hex(bytes) !== entry.sha256) throw new Error(`${asset} ${month}: candle file SHA-256 disagrees with the manifest`);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      for (let r = 0; r < bytes.length / ROW_BYTES; r++, at++) {
        const base = r * ROW_BYTES, time = view.getFloat64(base, true), close = view.getFloat64(base + 32, true);
        if (at >= rows || time !== series.time[at] || close !== series.close[at])
          throw new Error(`${asset} ${month}: row ${r} does not match the loaded series`);
        fields.low[at] = view.getFloat64(base + 8, true);
        fields.high[at] = view.getFloat64(base + 16, true);
        fields.open[at] = view.getFloat64(base + 24, true);
        fields.volume[at] = view.getFloat64(base + 40, true);
      }
    }
    if (at !== rows) throw new Error(`${asset}: ${at} candle rows read, the series has ${rows}`);
    out[asset] = fields;
  }
  return out;
}
