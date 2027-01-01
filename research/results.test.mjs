// The study's three committed files, tied to each other as they stand in the repository. The study command writes
// research/RESULTS.md from research/results/exploration.json, and the record names research/PROTOCOL.md by its
// SHA-256. The command's own tests check that on scratch runs; until this file, nothing compared the committed three.
// The report shows only some of the record's numbers, so the record itself is held by its SHA-256: it is the record
// of the run of 2026-12-10, committed once and not changed since.
// Reads files only; no market data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {renderResults} from './report.mjs';

const read = name => readFileSync(new URL(name, import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const RECORD = JSON.parse(read('./results/exploration.json').toString('utf8'));

test('the committed exploration record is the record of the run of 2026-12-10, byte for byte', () => {
  assert.equal(sha256(read('./results/exploration.json')), 'f3f2d74b3d4e489c1fefee314417a4693d262fa066ebe80312496bb03a88e7e6',
    'research/results/exploration.json has changed. It is the record of one run and is not edited: a new run makes a new record, ' +
    'and then this SHA-256, RESULTS.md and the diagnostics made from the old record all have to follow');
});

test('the committed RESULTS.md is what the committed exploration record renders to', () => {
  assert.equal(renderResults(RECORD), read('./RESULTS.md').toString('utf8'));
});

test('the committed PROTOCOL.md is the text the exploration record names', () => {
  const now = sha256(read('./PROTOCOL.md'));
  for (const named of [RECORD.protocol, RECORD.code.protocol]) {
    assert.equal(named.file, 'research/PROTOCOL.md');
    assert.equal(now, named.sha256, 'research/PROTOCOL.md is not the text the study was run under. The record and RESULTS.md name it by ' +
      'this hash, so a sentence of the protocol that has gone out of date is not edited: research/README.md says what changed');
  }
});
