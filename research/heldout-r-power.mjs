#!/usr/bin/env node
// The chance that the held-out test's pass rule says PASSED (research/HOLDOUT_R.md, "Pass rules", 1), under models
// built from setting R-h5-l10-b160-s0's own 24 confirmation windows in research/results/exploration.json. Seeded, so
// every run gives the same numbers. Reads no candle. node: built-ins only.
//
//   node research/heldout-r-power.mjs            print the table as JSON
//   node research/heldout-r-power.mjs --write    also write research/HOLDOUT_R_POWER.md
//
// The rule is the one research/heldout-r.mjs applies: research/study.mjs confirmationLabel with k = 1, at least 20
// valid windows, the default resamples and seed; PASSED exactly when it says "confirmed and cost-robust" (mean of r
// above 0, confirmationP below 0.05, mean at feeBps 10 above 0). Each trial draws n windows, all valid:
//   normal     r ~ Normal(mu, sd), mu and sd those of the 24 confirmation returns; the feeBps 10 return is
//              r - (mu - mean of the 24 feeBps 10 returns), the measured average fee cost per window.
//   resample   n windows drawn with replacement from the 24 measured (r, feeBps 10 return) pairs.
// "Full size" uses the returns as measured. "Half size" subtracts mu / 2 from both returns of every window.
// Also counted on the same draws: the rule with its minimum of valid windows set to n (the only way 15 windows could
// pass, since 15 is below 20), and a plain one-sided Student t-test at p < 0.05 (what the table in HOLDOUT_R.md
// used). The models treat windows as independent and alike; they have no regimes and no trend in trading frequency.
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {mean, mulberry32, sampleSd, tTestGreaterP} from './stats.mjs';
import {confirmationLabel} from './study.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const EXPLORATION_FILE = 'research/results/exploration.json';
export const REPORT_FILE = 'research/HOLDOUT_R_POWER.md';
export const SETTING_ID = 'R-h5-l10-b160-s0';
export const SEED = 20261212;
export const TRIALS = 10000;
export const MIN_VALID = 20;              // HOLDOUT_R.md: "at least 20 windows are valid"
export const WINDOW_COUNTS = Object.freeze([15, 24]);
export const MODELS = Object.freeze(['normal', 'resample']);
export const SIZES = Object.freeze(['full', 'half']);

// The nominee's confirmation returns: r and the feeBps 10 return per window, in window order.
export function confirmationReturns(exploration) {
  const nominee = exploration?.nominees?.find(n => n.id === SETTING_ID);
  if (!nominee) throw new Error(`${EXPLORATION_FILE} has no nominee ${SETTING_ID}`);
  const windows = nominee.confirmation.perWindow;
  const r = windows.map(w => w.r), rFee10 = windows.map(w => w.rFee10);
  if (!r.length || ![...r, ...rFee10].every(Number.isFinite)) throw new Error('the confirmation returns are not all numbers');
  return {windows: windows.map(w => w.index), r, rFee10, label: nominee.confirmation.label, p: nominee.confirmation.p};
}

// One cell: `trials` draws of n windows from `model` at `size`. Returns the share of draws the rule passes, the share
// it would pass with its minimum at n, and the share a plain one-sided t-test passes at p < 0.05.
export function cell({r, rFee10}, {model, size, n, trials = TRIALS, seed = SEED, resamples}) {
  if (!MODELS.includes(model) || !SIZES.includes(size)) throw new Error(`unknown model or size: ${model}, ${size}`);
  const mu = mean(r), sd = sampleSd(r), feeGap = mu - mean(rFee10), shift = size === 'half' ? mu / 2 : 0;
  const random = mulberry32(seed), normal = () => {
    let u = 0;
    while (u === 0) u = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };
  let rule = 0, ruleAtN = 0, plainT = 0;
  const xs = new Float64Array(n), fee = new Float64Array(n);
  for (let trial = 0; trial < trials; trial++) {
    for (let i = 0; i < n; i++) {
      if (model === 'normal') { xs[i] = mu + sd * normal() - shift; fee[i] = xs[i] - feeGap; }
      else { const j = Math.floor(random() * r.length); xs[i] = r[j] - shift; fee[i] = rFee10[j] - shift; }
    }
    const verdict = confirmationLabel({r: xs, rFee10: fee, k: 1, minValidWindows: MIN_VALID, ...(resamples ? {resamples} : {})});
    if (verdict.label === 'confirmed and cost-robust') rule++;
    const c = verdict.conditions;
    if (verdict.test.n >= n && c.positiveMean && c.pBelowThreshold && c.positiveMeanFee10) ruleAtN++;
    if (tTestGreaterP(xs) < 0.05) plainT++;
  }
  return {model, size, n, trials, rule: rule / trials, ruleAtN: ruleAtN / trials, plainT: plainT / trials};
}

// Every cell, each seeded on its own (SEED plus its position), so a cell's numbers do not depend on the others.
export function powerTable(returns, {trials = TRIALS, seed = SEED, resamples} = {}) {
  const cells = [];
  for (const n of WINDOW_COUNTS) for (const model of MODELS) for (const size of SIZES)
    cells.push(cell(returns, {model, size, n, trials, seed: seed + cells.length, resamples}));
  return {setting: SETTING_ID, source: EXPLORATION_FILE, seed, trials, minValid: MIN_VALID,
    inputs: {windows: returns.windows.length, first: returns.windows[0], last: returns.windows.at(-1), meanR: mean(returns.r),
      sdR: sampleSd(returns.r), meanRFee10: mean(returns.rFee10)}, cells};
}

const pct = x => `${(100 * x).toFixed(1)}%`;

export function renderReport(table) {
  const {inputs} = table, at = (n, model, size) => table.cells.find(c => c.n === n && c.model === model && c.size === size);
  const rows = table.cells.map(c => `| ${c.n} | ${c.model} | ${c.size} | ${pct(c.rule)} | ${pct(c.ruleAtN)} | ${pct(c.plainT)} |`);
  const n24 = (model, size) => pct(at(24, model, size).rule);
  return [`# Held-out test of ${table.setting}: chance of passing`, '',
    `> **Measured** by \`node research/heldout-r-power.mjs --write\` (seed ${table.seed}, ${table.trials} trials per row). ` +
      'The numbers are outputs of a stated model, so what they say about the real test is **Inferred**. This file is an ' +
      'agent\'s work for J. It changes no rule, window or decision in `research/HOLDOUT_R.md`.', '',
    '## What this is', '',
    'The chance that the pass rule of `research/HOLDOUT_R.md` ("Pass rules", 1) says PASSED, if the held-out windows ' +
      `behave like a model built from the setting's ${inputs.windows} confirmation windows (${inputs.first} to ${inputs.last}) ` +
      `in \`${table.source}\`. The table in HOLDOUT_R.md ("How many windows") is plain t-test power, not this rule.`, '',
    `The rule, as \`research/heldout-r.mjs\` applies it: \`research/study.mjs\` \`confirmationLabel\` with k = 1. PASSED needs ` +
      `at least ${table.minValid} valid windows, a mean of r above 0, \`confirmationP(r)\` below 0.05 and a mean at feeBps 10 above 0.`, '',
    `Inputs (Measured, from \`${table.source}\`): mean of r ${inputs.meanR.toFixed(3)}% per window, standard deviation ` +
      `${inputs.sdR.toFixed(3)}, mean at feeBps 10 ${inputs.meanRFee10.toFixed(3)}%.`, '',
    '## Models', '',
    '- **normal:** each window\'s r is drawn from a normal distribution with that mean and standard deviation. Its ' +
      'feeBps 10 return is r minus the measured average fee cost per window (mean of r minus mean at feeBps 10).',
    `- **resample:** windows are drawn with replacement from the ${inputs.windows} measured pairs (r, feeBps 10 return).`,
    '- **full size:** returns as measured. **half size:** half the mean of r is taken off both returns of every window.',
    '- Every drawn window is valid. Windows are independent and alike: no regimes, no change in how often the rule trades.', '',
    '## Result', '',
    `| Windows | Model | Size | Pass rule (at least ${table.minValid} valid) | Pass rule, minimum set to the number of windows | Plain one-sided t-test, p < 0.05 |`,
    '|--:|---|---|--:|--:|--:|', ...rows, '',
    `Each figure is a share of ${table.trials} trials, so it carries Monte Carlo error: a standard error of ` +
      `sqrt(p(1 - p) / ${table.trials}), at most ${(100 * Math.sqrt(0.25 / table.trials)).toFixed(1)} points (largest here ` +
      `${(100 * Math.max(...table.cells.map(c => Math.sqrt(c.rule * (1 - c.rule) / c.trials)))).toFixed(2)} points, pass rule column). ` +
      `A 95% interval is about ±${(196 * Math.sqrt(0.25 / table.trials)).toFixed(1)} points, so read the figures to the whole percent ` +
      '(Measured: computed by `renderReport` from the trial count and each figure).', '',
    '## Reading', '',
    `- With 24 windows the rule passes ${n24('normal', 'full')} (normal) or ${n24('resample', 'full')} (resample) of the time ` +
      `at full size, and ${n24('normal', 'half')} or ${n24('resample', 'half')} at half size.`,
    `- With 15 windows the rule cannot pass: it needs at least ${table.minValid} valid windows. The middle column shows ` +
      'what it would give with the minimum lowered to 15; that is not the rule in HOLDOUT_R.md.',
    '- The last column is the kind of figure the table in HOLDOUT_R.md gives. The rule is stricter: its p-value is the ' +
      'larger of a t-test on a score that discounts lag-1 autocorrelation and a resampled test, and it also needs the ' +
      'feeBps 10 mean above 0.',
    '- "Full size" assumes the held-out mean equals the exploration\'s confirmation mean. That mean belongs to the best ' +
      'setting of a large search, which usually looks better than it is, so the half-size rows are the more cautious reading.',
    '', '## Table data', '', 'The rows above, as the script returned them (`research/heldout-r-power.test.mjs` re-renders ' +
      'this file from it):', '', '```json', JSON.stringify(table), '```', ''].join('\n');
}

export function main(argv) {
  const write = argv.includes('--write'), unknown = argv.filter(a => a !== '--write');
  if (unknown.length) { console.error('usage: node research/heldout-r-power.mjs [--write]'); process.exitCode = 2; return null; }
  const returns = confirmationReturns(JSON.parse(readFileSync(join(REPOSITORY, EXPLORATION_FILE), 'utf8')));
  const table = powerTable(returns);
  console.log(JSON.stringify(table, null, 2));
  if (write) writeFileSync(join(REPOSITORY, REPORT_FILE), renderReport(table));
  return table;
}

let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) main(process.argv.slice(2));
