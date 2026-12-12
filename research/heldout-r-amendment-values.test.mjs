// Tests for research/heldout-r-amendment-values.mjs on synthetic data only, with a scaled-down copy of the
// protocol's windows, and a check that research/HOLDOUT_R_AMENDMENTS_PROPOSED.md quotes the script's committed output.
// No candle store is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OUT_FILE, PHASES, SETTING_ID, UNREVERSED_ID, amendmentValues, reproduction} from './heldout-r-amendment-values.mjs';
import {simulate} from './fastsim.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {confirmationP, mean} from './stats.mjs';
import {syntheticMarket} from './synthetic.mjs';
import {DAY, MINUTE, PROTOCOL, prepareWindow, protocolWindows} from './windows.mjs';

const SMALL = Object.freeze({...PROTOCOL, windowDays: 2, windowCount: 6, designCount: 2, minValidDesignWindows: 1,
  minValidConfirmationWindows: 2});
const market = syntheticMarket({seed: 11, start: PROTOCOL.from - DAY, minutes: 14 * 1440,
  BTC: {missing: 0, gapRate: 0, longGapRate: 0, volatility: 0.004}, LINK: {missing: 0, gapRate: 0, longGapRate: 0, volatility: 0.006}});
const setting = familySettings('R').find(s => s.id === SETTING_ID), unreversed = familySettings('P').find(s => s.id === UNREVERSED_ID);

test('phase m drops the first m scored minutes; phase 0 is the run the exploration records', () => {
  const values = amendmentValues(market, SMALL), windows = protocolWindows(SMALL).filter(w => w.set === 'confirmation');
  assert.deepEqual(values.windows, {first: 2, last: 5, count: 4});
  assert.deepEqual(values.phases.map(p => p.phase), [...PHASES]);
  values.perWindow.forEach((row, i) => {
    const w = windows[i], at = (m, s = setting) => simulate(market, prepareWindow(market, {start: w.start + m * MINUTE, end: w.end}, SMALL), s, COSTS.default);
    assert.equal(row.valid, true);
    assert.equal(row.r, at(0).returnPct);
    assert.equal(row.phases[0], row.r);
    PHASES.forEach(m => assert.equal(row.phases[m], at(m).returnPct));
    assert.equal(row.phaseAverage, mean(row.phases));
    assert.equal(row.unreversed, at(0, unreversed).returnPct);
  });
  const p0 = confirmationP(Float64Array.from(values.perWindow.map(row => row.r)));
  assert.equal(values.phases[0].mean, p0.mean);
  assert.equal(values.phases[0].p, p0.p);
  assert.equal(values.phaseAverage.mean, mean(values.perWindow.map(row => row.phaseAverage)));
});

test('the two best windows are dropped by r; the reproduction check compares phase 0 with a record', () => {
  const values = amendmentValues(market, SMALL);
  const sorted = [...values.perWindow].sort((a, b) => b.r - a.r);
  assert.deepEqual(values.withoutBestTwo.dropped, sorted.slice(0, 2).map(row => row.index));
  assert.equal(values.withoutBestTwo.n, 2);
  assert.equal(values.withoutBestTwo.mean, mean(sorted.slice(2).map(row => row.r)));
  const record = {nominees: [{id: SETTING_ID, confirmation: {perWindow: values.perWindow.map(row => ({index: row.index, r: row.r}))}}]};
  assert.deepEqual(reproduction(values, record), {windowsCompared: 4, maxAbsoluteDifference: 0});
  record.nominees[0].confirmation.perWindow[1].r += 0.5;
  assert.equal(reproduction(values, record).maxAbsoluteDifference, 0.5);
});

test('the Measured values in the proposal are the committed output of this script', () => {
  const root = new URL('..', import.meta.url);
  const values = JSON.parse(readFileSync(new URL(OUT_FILE, root), 'utf8'));
  const text = readFileSync(new URL('research/HOLDOUT_R_AMENDMENTS_PROPOSED.md', root), 'utf8');
  const signed = x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(3)}%`;
  assert.deepEqual(values.reproducesExploration, {windowsCompared: 24, maxAbsoluteDifference: 0});
  assert.deepEqual(values.windows, {first: 50, last: 73, count: 24});
  const phaseRow = values.phases.map(p => signed(p.mean)).concat(signed(values.phaseAverage.mean)).join(' | ');
  assert.ok(text.includes(`| Mean per window | ${phaseRow} |`), phaseRow);
  const pRow = values.phases.map(p => (p.p < 0.1 ? p.p.toFixed(4) : p.p.toFixed(3))).concat(values.phaseAverage.p.toFixed(4)).join(' | ');
  assert.ok(text.includes(`| p | ${pRow} |`), pRow);
  assert.ok(text.includes(`not reversed loses:\n  ${signed(values.unreversed.mean)}, p ${values.unreversed.p.toFixed(3)}`));
  const w = values.withoutBestTwo;
  assert.deepEqual(w.dropped, [64, 59]);
  assert.ok(text.includes(`(${w.dropped.join(', ')}): mean ${signed(w.mean)}, p ${w.p.toFixed(4)} (${w.pKeepingPlaces.toFixed(4)} if`));
  assert.ok(text.includes(`${values.fills} fills (58 round trips); ${values.windowsWithoutFills.length} windows with no fill`));
});
