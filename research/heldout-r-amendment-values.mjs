#!/usr/bin/env node
// Exploration values for the proposal in research/HOLDOUT_R_AMENDMENTS_PROPOSED.md that the committed simulator can
// compute without any change: setting R-h5-l10-b160-s0 on the exploration's confirmation windows (50 to 73) with
// its decision grid shifted by 0 to 4 minutes, the average of those five runs per window, the same setting with the
// forecast not reversed (P-h5-l10-b160-s0), and the confirmation mean without its two best windows. Reads the
// exploration candle store only (bucket starts before 2025-09-30, through research/dataset.mjs); nothing held out.
// Diagnostics on seen data: they say how fragile the exploration's result is, not whether the rule works.
// node: built-ins only.
//
//   node research/heldout-r-amendment-values.mjs --data <exploration store> [--write]
//
// --write puts the result in research/results/holdout-r-amendment-values.json.
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {DEFAULT_DIR, loadSeries, manifestPath, sha256Hex, storeCompleteness} from './dataset.mjs';
import {simulate} from './fastsim.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {confirmationP, mean} from './stats.mjs';
import {ASSETS, MINUTE, PROTOCOL, prepareWindow, protocolWindows} from './windows.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const OUT_FILE = 'research/results/holdout-r-amendment-values.json';
export const EXPLORATION_FILE = 'research/results/exploration.json';
export const SETTING_ID = 'R-h5-l10-b160-s0';
export const UNREVERSED_ID = 'P-h5-l10-b160-s0';
export const PHASES = Object.freeze([0, 1, 2, 3, 4]);
const settingOf = id => {
  const setting = familySettings(id[0]).find(s => s.id === id);
  if (!setting) throw new Error(`${id} is not a setting of research/settings.mjs`);
  return setting;
};

// confirmationP's summary of a series aligned to the windows (NaN where a window is invalid).
const summary = xs => { const {n, mean: m, p} = confirmationP(Float64Array.from(xs)); return {n, mean: m, p}; };

// Every value, on a market of {BTC, LINK} series and a protocol's confirmation windows. A window's validity is
// decided on the unshifted window (coverage, then the setting's own refusal), as the exploration decided it; a phase
// m run drops the first m scored minutes, which moves every decision of the five-minute grid by m minutes.
export function amendmentValues(market, protocol = PROTOCOL) {
  const setting = settingOf(SETTING_ID), unreversed = settingOf(UNREVERSED_ID);
  const windows = protocolWindows(protocol).filter(w => w.set === 'confirmation');
  const rows = windows.map(window => {
    const full = prepareWindow(market, window, protocol), base = full.valid ? simulate(market, full, setting, COSTS.default) : null;
    const valid = Boolean(base?.valid);
    const phases = PHASES.map(m => {
      if (!valid) return NaN;
      const run = simulate(market, prepareWindow(market, {start: window.start + m * MINUTE, end: window.end}, protocol), setting, COSTS.default);
      return run.valid ? run.returnPct : NaN;
    });
    const p = full.valid ? simulate(market, full, unreversed, COSTS.default) : null;
    return {index: window.index, valid, r: valid ? base.returnPct : NaN, fills: valid ? base.fills : 0, phases,
      phaseAverage: phases.some(x => x !== x) ? NaN : mean(phases), unreversed: p?.valid ? p.returnPct : NaN};
  });
  const r = rows.map(row => row.r);
  const best = rows.filter(row => row.valid).sort((a, b) => b.r - a.r).slice(0, 2).map(row => row.index);
  return {setting: SETTING_ID, windows: {first: windows[0].index, last: windows.at(-1).index, count: windows.length},
    costs: COSTS.default,
    phases: PHASES.map(m => ({phase: m, ...summary(rows.map(row => row.phases[m]))})),
    phaseAverage: summary(rows.map(row => row.phaseAverage)),
    // The two best windows left out. The headline keeps them as gaps, in their places, as Reading 7 treats an invalid
    // window (research/PROTOCOL.md); pJoinedUp is the p-value with the other windows joined up, as the review that
    // first reported it computed it. Only the adjacent pairs of the autocorrelation differ: n and mean are the same.
    withoutBestTwo: {dropped: best, ...summary(rows.map(row => (best.includes(row.index) ? NaN : row.r))),
      pJoinedUp: summary(rows.filter(row => !best.includes(row.index)).map(row => row.r)).p},
    unreversed: {setting: UNREVERSED_ID, ...summary(rows.map(row => row.unreversed))},
    fills: rows.reduce((sum, row) => sum + row.fills, 0), windowsWithoutFills: rows.filter(row => row.valid && row.fills === 0).map(row => row.index),
    perWindow: rows};
}

// The phase 0 returns against what the exploration recorded for the nominee: the largest absolute difference.
export function reproduction(values, exploration) {
  const recorded = new Map(exploration.nominees.find(n => n.id === SETTING_ID).confirmation.perWindow.map(w => [w.index, w.r]));
  const differences = values.perWindow.filter(row => row.valid).map(row => Math.abs(row.r - recorded.get(row.index)));
  return {windowsCompared: differences.length, maxAbsoluteDifference: Math.max(...differences)};
}

const replacer = (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value);

export function main(argv) {
  const {values: args} = parseArgs({args: argv, strict: true, options: {data: {type: 'string'}, write: {type: 'boolean'}}});
  const dir = args.data ?? DEFAULT_DIR, store = storeCompleteness(dir);
  if (!store.complete || !store.sourceIsExchange) throw new Error(`${dir} is not the complete exploration store from the exchange`);
  const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dir, asset)]));
  const values = amendmentValues(market);
  const exploration = JSON.parse(readFileSync(join(REPOSITORY, EXPLORATION_FILE), 'utf8'));
  const record = {format: 'paper-trail-holdout-r-amendment-values-v1', script: 'research/heldout-r-amendment-values.mjs',
    data: {manifestSha256: sha256Hex(readFileSync(manifestPath(dir))), complete: store.complete, source: store.source,
      explorationManifestSha256: exploration.data?.manifestSha256 ?? null},
    reproducesExploration: reproduction(values, exploration), ...values};
  const text = JSON.stringify(record, replacer, 2) + '\n';
  if (args.write) writeFileSync(join(REPOSITORY, OUT_FILE), text);
  process.stdout.write(text);
  return record;
}

let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(`heldout-r-amendment-values: ${error.message}`); process.exitCode = 1; }
}
