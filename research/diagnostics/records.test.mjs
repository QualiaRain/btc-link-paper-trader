// The committed records name the code that made them. research/results/diagnostics.json lists every module
// research/diagnostics/run.mjs ran (code.modules), and research/results/cross-venue.json the two files that decide its
// numbers (code), each with its SHA-256 at the time. This test compares those with the files in the tree, so that a
// file cannot change after its record was made without anyone noticing.
//
// A file may differ only if it is listed in CHANGED_SINCE, with its SHA-256 as it was when the change was reviewed
// and the reason why no recorded number depends on the change. A listed file is still watched: if it changes again,
// the test fails until that change has been reviewed too and its entry updated. The records were not made again
// after those changes: that needs the candle store, which is not in the repository, and a fresh download has another
// manifest SHA-256 than the one research/results/stress-crosscheck.json compares. When a record is made again, its
// entries here go; the test fails for a listed file whose SHA-256 is the recorded one again. The recorded versions
// are in git history: research/fastsim.mjs at commit f4fc1cd, the other listed files at 5980b3c.
//
// Reads files only; no market data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const sha256 = file => createHash('sha256').update(readFileSync(join(ROOT, file))).digest('hex');
const record = name => JSON.parse(readFileSync(join(ROOT, 'research/results', name), 'utf8'));

export const CHANGED_SINCE = Object.freeze({
  'research/fastsim.mjs': {sha256: '391734e224059c6a370b08a2aaab1907d19a3f83f0d08bc50757d2dae72c3e64',
    why: 'PR #19 added a `delayed` option. With it off the file takes the branches it took before, and ' +
      'research/diagnostics/run.mjs never sets it. Since then one comment names the test file that now holds the ' +
      'delay\'s hand-computed cases (research/fastsim-delay.test.mjs); no code changed.'},
  'research/diagnostics/variant-sim.mjs': {sha256: 'f8e9469d32278c5e5701681ecaddd254100aea044b227978e609ed9550a849ef',
    why: 'How an open position is marked when detail is asked for with a half-spread variant, and comments. ' +
      'research/diagnostics/run.mjs never asks for detail, and only mark() reads the new value.'},
  'research/diagnostics/render.mjs': {sha256: 'd707842069fbc8195aa6d2b77afdd6d377f83d1bf6d3c991eaae7cbccd337d7a',
    why: 'Wording of the report, and no verdict on the venues when a Binance price is missing. It reads the records ' +
      'and computes none of their numbers.' +
      ' Since then the file also resolves symbolic links before it decides that it was run as a command ' +
      '(research/commands.test.mjs); nothing that computes a number changed.'},
  'research/diagnostics/cross-venue.mjs': {sha256: '80de29099f4f78e829b94108649cefa361c0b5f1f6da742c740c9917720499cd',
    why: 'The report a run writes, and what a run keeps, checks and refuses of the SHA-256 values an earlier record ' +
      'holds. The recorded run completed, and the repricing that makes its numbers is unchanged.' +
      ' Since then the file also resolves symbolic links before it decides that it was run as a command ' +
      '(research/commands.test.mjs); nothing that computes a number changed.'},
  'research/diagnostics/run.mjs': {sha256: '1d9d3756c75875ba36b1026dee73c2fe154c6356105d685445dff65d502fe3cf',
    why: 'Only how the file decides that it was run as a command: it resolves symbolic links first, so that a ' +
      'checkout reached through a link still runs (research/commands.test.mjs). Nothing that computes a number changed.'},
  'research/diagnostics/stress-crosscheck.mjs': {sha256: '9be138d974f21894135c2572200769dba241f378484cf7e25d52010e963feaed',
    why: 'Only how the file decides that it was run as a command: it resolves symbolic links first, so that a ' +
      'checkout reached through a link still runs (research/commands.test.mjs). Nothing that computes a number changed.'},
});

test('the records name the files in the tree, except the listed files changed since they were made', () => {
  const named = [...record('diagnostics.json').code.modules.map(m => ({...m, from: 'diagnostics.json'})),
    ...record('cross-venue.json').code.map(m => ({...m, from: 'cross-venue.json'}))];
  assert.equal(named.length, 15);
  const differing = new Set();
  for (const {file, sha256: recorded, from} of named) {
    const now = sha256(file), same = now === recorded, listed = CHANGED_SINCE[file];
    if (!same) differing.add(file);
    assert.equal(same, !listed, same
      ? `${file} is listed as changed since ${from} was made, but its SHA-256 is the recorded one again: take it off the list`
      : `${file} is not the file ${from} was made with (recorded ${recorded.slice(0, 12)}, now ${now.slice(0, 12)}). ` +
        'Make the record again, or list the file in CHANGED_SINCE with its SHA-256 and the reason why no recorded number depends on the change');
    if (listed) assert.equal(now, listed.sha256, `${file} has changed again since its entry in CHANGED_SINCE was written. ` +
      'Review the change: if no recorded number depends on it, update the SHA-256 and the reason; if one does, make the record again');
  }
  assert.deepEqual([...differing].sort(), Object.keys(CHANGED_SINCE).sort(), 'every listed file is one a record names');
  for (const {why} of Object.values(CHANGED_SINCE)) assert.ok(why.length > 40, 'each listed file says why');
});
