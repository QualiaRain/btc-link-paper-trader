// How strong is the held-out test in research/HELDOUT_CONTRACT.md? Simulated cash only; reads no held-out data.
// Resamples this setting's own exploration window returns (research/results/exploration.json), shifted to a chosen
// true mean, into simulated held-out runs of N windows, and applies the contract's decision rule (mean above 0 and
// confirmationP below the bar). Usage: node research/heldout-power.mjs [--runs 1000]
import {readFileSync} from 'node:fs';
import {confirmationP, mulberry32} from './stats.mjs';

const ID = 'R-h5-l10-b160-s0', WINDOWS = 14;
const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || 1000;
const record = JSON.parse(readFileSync(new URL('./results/exploration.json', import.meta.url)));
const nominee = record.nominees.find(n => n.id === ID);
const confirmation = nominee.confirmation.perWindow.map(w => w.r), design = nominee.design.perWindow.map(w => w.r);
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const rng = mulberry32(7);

function passRate(base, trueMean, bar) {
  const centred = base.map(x => x - mean(base) + trueMean);
  let pass = 0;
  for (let run = 0; run < runs; run++) {
    const xs = Array.from({length: WINDOWS}, () => centred[Math.floor(rng() * centred.length)]);
    if (mean(xs) > 0 && confirmationP(xs, {resamples: 1000, seed: 1 + run}).p < bar) pass++;
  }
  return `${(100 * pass / runs).toFixed(1)}%`;
}

const observed = mean(confirmation);
for (const bar of [0.05, 0.025]) {
  console.log(`bar ${bar}, ${WINDOWS} windows, ${runs} runs each:`);
  console.log(`  true mean 0, confirmation-set spread:            ${passRate(confirmation, 0, bar)}`);
  console.log(`  true mean ${observed.toFixed(3)}%, confirmation-set spread:  ${passRate(confirmation, observed, bar)}`);
  console.log(`  true mean ${(observed / 2).toFixed(3)}%, confirmation-set spread:  ${passRate(confirmation, observed / 2, bar)}`);
  console.log(`  true mean ${observed.toFixed(3)}%, design-set spread:        ${passRate(design, observed, bar)}`);
}
