// How strong is the held-out test in research/HELDOUT_CONTRACT.md? Simulated cash only; reads no held-out data.
//
// Part 1 (power): resamples this setting's own valid exploration window returns (research/results/exploration.json),
// shifted to a chosen true mean, into simulated held-out runs. Part 2 (false passes): no-skill window returns of
// the protocol's calibration shapes (research/calibration.mjs ROWS; at commit cf6f877 they also held the two regime
// rows the contract quotes, which the calibration of Amendment 3 no longer offers here). Both apply the contract's decision rule to the contract's layout: a 15-slot array in window
// order H0..H14 with NaN at H13 (excluded), mean of the valid entries above 0 and confirmationP below the bar.
// p-values use 10,000 resamples, as the contract's run does (seeds differ per simulated run).
// Usage: node research/heldout-power.mjs [--runs 2000]
import {readFileSync} from 'node:fs';
import {confirmationP, mulberry32} from './stats.mjs';
import {ROWS, simulatedReturns} from './calibration.mjs';

const ID = 'R-h5-l10-b160-s0', SLOTS = 15, EXCLUDED = 13, RESAMPLES = 10000, BARS = [0.05, 0.025];
const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || 2000;
const record = JSON.parse(readFileSync(new URL('./results/exploration.json', import.meta.url)));
const nominee = record.nominees.find(n => n.id === ID);
const valid = perWindow => perWindow.map(w => w.r).filter(r => typeof r === 'number' && Number.isFinite(r));
const confirmation = valid(nominee.confirmation.perWindow), design = valid(nominee.design.perWindow);
const mean = xs => { const v = xs.filter(Number.isFinite); return v.reduce((a, b) => a + b, 0) / v.length; };

const layout = xs => xs.map((x, w) => (w === EXCLUDED ? NaN : x));
const passes = (xs, bar, run) => mean(xs) > 0 && confirmationP(xs, {resamples: RESAMPLES, seed: 1 + run}).p < bar;
const percent = (count, total) => `${(100 * count / total).toFixed(1)}%`;

function resampled(base, trueMean, bar, seed) {
  const random = mulberry32(seed), centred = base.map(x => x - mean(base) + trueMean);
  let pass = 0;
  for (let run = 0; run < runs; run++)
    if (passes(layout(Array.from({length: SLOTS}, () => centred[Math.floor(random() * centred.length)])), bar, run)) pass++;
  return percent(pass, runs);
}

function noSkill(row, bar, seed) {
  const random = mulberry32(seed);
  let pass = 0;
  for (let run = 0; run < runs; run++) if (passes(layout(simulatedReturns(row, random, SLOTS)), bar, run)) pass++;
  return percent(pass, runs);
}

const observed = mean(confirmation);
console.log(`${ID}: ${confirmation.length} valid confirmation windows (mean ${observed.toFixed(3)}%), ` +
  `${design.length} valid design windows (mean ${mean(design).toFixed(3)}%); ${runs} simulated runs per line, ` +
  `14 scored windows in 15 slots, ${RESAMPLES} resamples per p-value.`);
for (const bar of BARS) {
  console.log(`\nbar ${bar}. Power, resampling this setting's exploration windows:`);
  console.log(`  true mean 0, confirmation-set shape:                ${resampled(confirmation, 0, bar, 7)}`);
  console.log(`  true mean ${observed.toFixed(3)}%, confirmation-set shape:      ${resampled(confirmation, observed, bar, 7)}`);
  console.log(`  true mean ${(observed / 2).toFixed(3)}%, confirmation-set shape:      ${resampled(confirmation, observed / 2, bar, 7)}`);
  console.log(`  true mean ${observed.toFixed(3)}%, design-set shape (wider):    ${resampled(design, observed, bar, 7)}`);
  console.log(`False passes with no skill, the protocol's calibration shapes:`);
  ROWS.filter(row => !row.rising).forEach((row, i) => console.log(`  ${row.label}: ${noSkill(row, bar, 101 + i)}`));
}
