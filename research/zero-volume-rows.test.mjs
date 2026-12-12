// Synthetic rows only; no candle store is read and nothing is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {summarizeZeroVolume, zeroVolumeReport} from './zero-volume-rows.mjs';

const t0 = Date.parse('2021-12-31T23:58:00Z');  // close times; a row's year is its bucket start's (close - 1 min)
const row = (minute, close, volume, {open = close, high = close, low = close} = {}) =>
  [t0 + minute * 60000, low, high, open, close, volume];

test('counts zero-volume rows, flat ones, and ones whose close moved from the row before', () => {
  const s = summarizeZeroVolume([
    row(0, 10, 0),                        // zero volume, no previous row
    row(1, 10, 0),                        // flat, same close as before
    row(2, 11, 0),                        // flat, close moved; bucket 2021-12-31T23:59Z
    row(3, 12, 5, {open: 11, high: 12}),  // traded; bucket 2022-01-01T00:00Z
    row(4, 12, 0, {high: 13}),            // not flat, same close
    row(5, 12.5, 0),                      // flat, close moved
  ]);
  assert.deepEqual(s, {rows: 6, zeroVolume: 5, flat: 4, closeDiffersFromPrevious: 2, noPreviousRow: 1,
    byYear: {2021: {zeroVolume: 3, closeDiffersFromPrevious: 1}, 2022: {zeroVolume: 2, closeDiffersFromPrevious: 1}}});
});

test('a store without a manifest is refused, not fetched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zero-volume-'));
  try { assert.throws(() => zeroVolumeReport(dir), /no manifest/); }
  finally { rmSync(dir, {recursive: true, force: true}); }
});
