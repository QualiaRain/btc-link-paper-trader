// Tests for research/heldout-r-power.mjs: its inputs, its determinism, the 15-window case, and that the committed
// research/HOLDOUT_R_POWER.md is what the script renders from the table it holds. Reads no candle and no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXPLORATION_FILE, MIN_VALID, REPORT_FILE, SEED, TRIALS, WINDOW_COUNTS, cell, confirmationReturns, powerTable,
  renderReport} from './heldout-r-power.mjs';
import {confirmationLabel} from './study.mjs';
import {mean, sampleSd} from './stats.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const returns = confirmationReturns(JSON.parse(readFileSync(join(ROOT, EXPLORATION_FILE), 'utf8')));

test('the inputs are the nominee\'s 24 confirmation windows, and the rule passes them as the exploration did', () => {
  assert.deepEqual(returns.windows, Array.from({length: 24}, (_, i) => 50 + i));
  assert.equal(returns.label, 'confirmed and cost-robust');
  // The rule this script counts, on the measured windows, gives the exploration's own label.
  const verdict = confirmationLabel({r: Float64Array.from(returns.r), rFee10: Float64Array.from(returns.rFee10), k: 1, minValidWindows: MIN_VALID});
  assert.equal(verdict.label, 'confirmed and cost-robust');
  assert.equal(verdict.test.p, returns.p);
  assert.throws(() => confirmationReturns({nominees: []}), /has no nominee R-h5-l10-b160-s0/);
});

test('cells are seeded: the same call gives the same numbers; 15 windows can never meet the 20-window minimum', () => {
  const small = {trials: 40, resamples: 200};
  for (const model of ['normal', 'resample']) {
    const a = cell(returns, {model, size: 'full', n: 24, ...small}), b = cell(returns, {model, size: 'full', n: 24, ...small});
    assert.deepEqual(a, b);
    for (const key of ['rule', 'ruleAtN', 'plainT']) assert.ok(a[key] >= 0 && a[key] <= 1);
    assert.equal(a.rule, a.ruleAtN);                         // at 24 windows the two minimums agree
    const fifteen = cell(returns, {model, size: 'full', n: 15, ...small});
    assert.equal(fifteen.rule, 0);
  }
  assert.throws(() => cell(returns, {model: 'other', size: 'full', n: 24, trials: 1}), /unknown model/);
  const table = powerTable(returns, {trials: 5, resamples: 100});
  assert.equal(table.cells.length, WINDOW_COUNTS.length * 4);
  assert.deepEqual(table.cells.map(c => c.n), [15, 15, 15, 15, 24, 24, 24, 24]);
});

test('research/HOLDOUT_R_POWER.md is the script\'s rendering of the table it holds, from today\'s inputs', () => {
  const text = readFileSync(join(ROOT, REPORT_FILE), 'utf8');
  const table = JSON.parse(/```json\n(.*)\n```/.exec(text)[1]);
  assert.equal(renderReport(table), text);
  assert.equal(table.seed, SEED);
  assert.equal(table.trials, TRIALS);
  assert.equal(table.minValid, MIN_VALID);
  assert.deepEqual(table.inputs, {windows: 24, first: 50, last: 73, meanR: mean(returns.r), sdR: sampleSd(returns.r),
    meanRFee10: mean(returns.rFee10)});
  assert.deepEqual(table.cells.map(c => [c.n, c.model, c.size, c.trials]), WINDOW_COUNTS.flatMap(n =>
    ['normal', 'resample'].flatMap(model => ['full', 'half'].map(size => [n, model, size, TRIALS]))));
  assert.ok(table.cells.filter(c => c.n === 15).every(c => c.rule === 0));
});
