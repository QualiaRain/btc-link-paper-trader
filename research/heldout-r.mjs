#!/usr/bin/env node
// The held-out test of setting R-h5-l10-b160-s0 (research/HOLDOUT_R.md): fetch its data once, run it once.
// Simulated cash only. node: built-ins only.
//
//   node research/heldout-r.mjs fetch   download the held-out candles into .research-heldout-r/ (ignored by git)
//   node research/heldout-r.mjs run     run the test once and write research/results/holdout-r.json and
//                                       research/HOLDOUT_R_RESULTS.md
//
// Both refuse, before anything else happens, unless every gate of research/heldout-gate.mjs holds (openHeldout,
// the one function that also opens the HELDOUT_R range of research/dataset.mjs and research/fetch-candles.mjs):
//   * the clock is at or after RUN_AFTER, an hour after the last candle of window 23 closes;
//   * research/HOLDOUT_R.md says "Status: FROZEN" in its status line;
//   * this module, every module the test runs and HOLDOUT_R.md itself are committed and unmodified, and the same as
//     at the freeze commit (the newest commit that changed HOLDOUT_R.md);
//   * no run has started: no output file exists, and no commit on HEAD, origin/main or any other branch touches one.
// So `fetch`, like `run`, refuses once a run has started: one look only. A run that starts and then fails writes its
// record with the label INVALID and the cause. Every receipt in the store must be received at or after the access's
// notBefore (the later of RUN_AFTER and the freeze commit): the fetcher will not reuse a month that breaks this, and a
// run that finds one is INVALID.
//
// The test reuses the exploration's own functions (research/study.mjs) with HELDOUT_PROTOCOL in place of the
// protocol's windows: 24 windows of 28 days from 2025-10-01, all treated as confirmation windows, one nominee, so
// k = 1 and the bar is 0.05. The label is "PASSED" exactly when the exploration's machinery would say "confirmed
// and cost-robust" for this one nominee, and "FAILED" otherwise; HOLDOUT_R.md, "Pass rules", says why that is the
// same rule. Data comes only from the HELDOUT_R range of research/dataset.mjs.
import {execFileSync} from 'node:child_process';
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ASSETS, MINUTE, DAY} from './windows.mjs';
import {HELDOUT_R, earlyReceipts, loadSeries, publicManifest, receiptsFromExchange, receiptsSummary,
  storeCompleteness, SOURCE} from './dataset.mjs';
import {fetchCandles} from './fetch-candles.mjs';
import {MODULES, OUT, RULES_FILE, RUN_AFTER, STARTED_REF, checkHeldoutAccess, headBlobHashes, openHeldout} from './heldout-gate.mjs';
import {familySettings} from './settings.mjs';
import {comparisonReturns, confirmNominees, exactCheck, prepareWindows, referenceFor} from './study.mjs';

const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);

// The gate's constants and pure checks, defined in research/heldout-gate.mjs, re-exported here as before.
export {MODULES, OUT, RULES_FILE, RUN_AFTER};
export {gates, rulesFrozen, uncommittedFiles} from './heldout-gate.mjs';
export const SETTING_ID = 'R-h5-l10-b160-s0';
export const SETTING = familySettings('R').find(s => s.id === SETTING_ID);
if (!SETTING) throw new Error(`${SETTING_ID} is not a setting of research/settings.mjs`);
export const DATA_DIR = '.research-heldout-r';
export const FORMAT = 'paper-trail-holdout-r-v1';
export const BAR = 0.05;                 // one test, so no division by a count of nominees
// research/windows.mjs PROTOCOL's fields, for these windows: 24 windows of 28 days from 2025-10-01, none of them a
// design window, at least 20 valid ones for a pass, the same 90% coverage floor.
export const HELDOUT_PROTOCOL = Object.freeze({from: Date.parse('2025-10-01T00:00:00Z'), windowDays: 28, windowCount: 24,
  designCount: 0, minSharedFraction: 0.9, minValidDesignWindows: 40, minValidConfirmationWindows: 20});
// The last window ends at the close of 2027-08-03 23:59, i.e. HELDOUT_R.to; an hour later its candles are complete.
if (RUN_AFTER !== HELDOUT_R.to + 60 * MINUTE)
  throw new Error('RUN_AFTER of research/heldout-gate.mjs is not an hour after the end of the HELDOUT_R range');
if (HELDOUT_PROTOCOL.from + HELDOUT_PROTOCOL.windowCount * HELDOUT_PROTOCOL.windowDays * DAY !== HELDOUT_R.to)
  throw new Error('HELDOUT_PROTOCOL and the HELDOUT_R range of research/dataset.mjs disagree on where the test ends');

// ---------------------------------------------------------------------------------------------------------------
// The test itself, on a market given as {BTC, LINK} series. Pure apart from its workers; no file is read or written.

// research/study.mjs exactCheck's `expected`: what was recorded for every window above the coverage floor.
function expectedFor(nominee) {
  const expected = new Map();
  for (const w of nominee.perWindow) expected.set(`${SETTING.id}|${w.index}`, {r: w.r, fills: w.fills, b: w.b});
  for (const w of nominee.invalidForSetting) expected.set(`${SETTING.id}|${w.index}`, {r: NaN, fills: 0});
  return expected;
}

export function labelOf(nominee) {
  if (nominee.label === 'confirmed and cost-robust') return 'PASSED';
  return 'FAILED';
}

export async function evaluate({market, resamples = 10000, workers = 4, protocol = HELDOUT_PROTOCOL, onProgress = () => {}}) {
  for (const asset of ASSETS) {
    const {time} = market[asset];
    if (time.length && time[time.length - 1] > HELDOUT_R.to)
      throw new Error(`${asset}: the market holds a close at ${iso(time[time.length - 1])}, after the test's last minute`);
    if (time.length && time[0] <= HELDOUT_R.from)
      throw new Error(`${asset}: the market holds a close at ${iso(time[0])}, before the test's range`);
  }
  const {windows, prepared, coverage} = prepareWindows(market, protocol);
  if (windows.some(w => w.set !== 'confirmation')) throw new Error('Every held-out window is a confirmation window');
  const b = comparisonReturns({market, windows, prepared});
  const [nominee] = confirmNominees({market, windows, prepared, nominees: [SETTING], protocol, resamples, comparison: b});
  onProgress('simulated; engine check next');
  const exact = await exactCheck({market, windows, nominees: [SETTING], expected: expectedFor(nominee), protocol, workers});
  const fee40 = {mean: nominee.fee40.mean, p: nominee.fee40.p, n: nominee.fee40.n};
  return {setting: SETTING.id, reference: referenceFor(SETTING), label: labelOf(nominee), bar: BAR,
    tooFewValidWindows: !nominee.conditions.enoughWindows,
    conditions: nominee.conditions, buyAndHold: nominee.buyAndHold.reading,
    at40bps: fee40.mean > 0 && fee40.p < BAR ? 'yes' : 'no', fee40,
    nominee, exactCheck: exact, coverage, invalidWindows: coverage.filter(c => !c.valid).map(c => c.index),
    windows: {...protocol, from: iso(protocol.from)}};
}

// ---------------------------------------------------------------------------------------------------------------
// The written record

const num = (x, digits = 3) => (Number.isFinite(x) ? x.toFixed(digits) : 'n/a');
const pct = x => (Number.isFinite(x) ? `${x >= 0 ? '+' : ''}${x.toFixed(3)}%` : 'n/a');

export function renderReport(record) {
  const lines = [`# Held-out test of ${SETTING_ID}: result`, '',
    `Rules: \`${RULES_FILE}\` (SHA-256 \`${record.rules?.sha256 ?? 'n/a'}\`), code commit \`${record.code?.commit ?? 'unknown'}\`. ` +
    'Simulated cash only. Written by `node research/heldout-r.mjs run`, once.', ''];
  if (record.label === 'INVALID') {
    lines.push(`## Label: **INVALID**`, '', `Cause: ${record.cause}`, '');
    return lines.join('\n');
  }
  const n = record.nominee, cond = record.conditions;
  lines.push(`## Label: **${record.label}${record.tooFewValidWindows ? ' (too few valid windows)' : ''}**; ` +
    `more than a share of buy-and-hold: **${record.buyAndHold}**; at 40 bps fees: **${record.at40bps}**`, '',
    `- Valid windows: ${n.n} of ${record.windows.windowCount} (at least ${record.windows.minValidConfirmationWindows} needed). ` +
      `Invalid for every setting: ${record.invalidWindows.length ? record.invalidWindows.join(', ') : 'none'}; ` +
      `refused for this setting: ${n.invalidForSetting.length ? n.invalidForSetting.map(w => w.index).join(', ') : 'none'}.`,
    `- Default costs: mean ${pct(n.mean)} per window, T ${num(n.T, 2)}, confirmation p ${num(n.p, 4)} against ${BAR}.`,
    `- Fee 10 bps: mean ${pct(n.fee10.mean)} (must be above 0).`,
    `- Fee 40 bps: mean ${pct(n.fee40.mean)}, p ${num(n.fee40.p, 4)}.`,
    `- Buy-and-hold: intercept ${pct(n.buyAndHold.fit.intercept)}, slope ${num(n.buyAndHold.fit.slope)}, p ${num(n.buyAndHold.p, 4)}.`,
    `- Conditions: ${Object.entries(cond).map(([k, v]) => `${k} ${v ? 'yes' : 'no'}`).join(', ')}.`,
    `- Engine check: ${record.exactCheck.map(c => `${c.windowsCompared} windows agree with the ${c.reference}`).join('; ')}.`,
    '', '## Per window (default costs)', '', '| Window | r | b | fills |', '|---|--:|--:|--:|',
    ...n.perWindow.map(w => `| ${w.index} | ${pct(w.r)} | ${pct(w.b)} | ${w.fills} |`), '',
    `What this means is fixed by \`${RULES_FILE}\`, "What a result would and would not mean".`, '');
  return lines.join('\n');
}

const replacer = (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null
  : value instanceof Float64Array ? Array.from(value, x => (Number.isFinite(x) ? x : null)) : value);

// Only with the access openHeldout issued for this root; a test access never writes inside this checkout.
function write(access, path, text) {
  const root = access.root;
  checkHeldoutAccess(access, join(root, path));
  mkdirSync(dirname(join(root, path)), {recursive: true});
  writeFileSync(join(root, path), text, {flag: 'wx'});     // never replaces a file
}

// ---------------------------------------------------------------------------------------------------------------
// Commands
//
// `root` (the repository), `now` (the clock) and the fetcher's `baseUrl`, `fetchImpl`, `pauseMs`, `backoffMs` and `clock` exist
// for the tests, which run both commands against a temporary repository and a loopback stub exchange. The command
// line passes none of them: the real repository, the real clock and the exchange. An access opened with a given
// root or clock fetches from a loopback host only (research/heldout-gate.mjs).

const FETCH_OPTIONS = ['baseUrl', 'fetchImpl', 'pauseMs', 'backoffMs', 'clock'];

export async function fetchCommand({root, now, log = console.error, ...options} = {}) {
  const unknown = Object.keys(options).filter(key => !FETCH_OPTIONS.includes(key));
  if (unknown.length) throw new Error(`fetchCommand: unknown option ${unknown.join(', ')}`);
  const access = openHeldout({purpose: 'fetch', root, now});
  // An answer the exchange dates before the access's notBefore is refused, nothing of it stored (research/
  // fetch-candles.mjs): a local clock that runs ahead must not turn into an INVALID store.
  return fetchCandles({range: HELDOUT_R, access, dir: join(access.root, DATA_DIR), log, ...options, refuseEarlyAnswers: true});
}

export async function runCommand({root, now, workers = 4, log = console.error} = {}) {
  const access = openHeldout({purpose: 'run', root, now});
  root = access.root; now = access.now;           // openHeldout has refused if any output file exists or is on record
  // The record's times follow the given clock (now, then the time elapsed since), so a test's record is dated by it.
  const began = Date.now(), clock = () => now + (Date.now() - began);
  const dir = join(root, DATA_DIR), commit = access.head;
  // Each file's SHA-256 is that of its blob at HEAD, which the gate has checked against the bytes on disk; it does not
  // depend on the line endings of the checkout.
  const hashes = headBlobHashes(root, MODULES);
  const base = {format: FORMAT, startedAt: new Date(now).toISOString(), receiptsNotBefore: new Date(access.notBefore).toISOString(),
    rules: {file: RULES_FILE, sha256: hashes.get(RULES_FILE), freezeCommit: access.freezeCommit, freezeCommitTime: iso(access.freezeTime)},
    code: {commit, node: process.version, modules: MODULES.map(file => ({file, sha256: hashes.get(file)}))}};
  // The ref first: if git cannot write it, nothing has started. Then the marker file.
  checkHeldoutAccess(access, join(root, OUT.started));
  execFileSync('git', ['update-ref', STARTED_REF, commit], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  write(access, OUT.started, JSON.stringify(base, null, 2) + '\n');
  let record;
  try {
    const early = earlyReceipts(dir, HELDOUT_R, access.notBefore, access);
    if (early.length)
      throw new Error(`receipts received before ${iso(access.notBefore)} (the later of RUN_AFTER and the freeze commit): ` +
        `${early.map(e => `${e.asset} ${e.month}, ${e.early} of ${e.receipts}, first ${e.first}`).join('; ')}; the store holds a fetch made too early`);
    const store = storeCompleteness(dir, HELDOUT_R, access), receipts = receiptsFromExchange(dir, HELDOUT_R, access);
    if (!store.complete || !store.sourceIsExchange || receipts.elsewhere.length || store.source !== SOURCE)
      throw new Error(`the held-out store is not the complete exchange store (${store.problems.length} incomplete months, ` +
        `${receipts.elsewhere.length} months with receipts from elsewhere)`);
    const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dir, asset, {range: HELDOUT_R, access})]));
    const result = await evaluate({market, workers, onProgress: log});
    record = {...base, finishedAt: new Date(clock()).toISOString(), data: {manifest: publicManifest(dir, HELDOUT_R, access),
      receipts: receiptsSummary(dir, HELDOUT_R, access)}, ...result};
  } catch (error) {
    record = {...base, finishedAt: new Date(clock()).toISOString(), label: 'INVALID', cause: error.message};
  }
  write(access, OUT.record, JSON.stringify(record, replacer, 2) + '\n');
  write(access, OUT.report, renderReport(record));
  return record;
}

export async function main(argv) {
  const [command, ...rest] = argv;
  if (rest.length || !['fetch', 'run'].includes(command)) {
    console.error('usage: node research/heldout-r.mjs fetch|run');
    process.exitCode = 2;
    return;
  }
  const result = command === 'fetch' ? await fetchCommand() : await runCommand();
  console.log(command === 'fetch' ? JSON.stringify(result, null, 2)
    : `${result.label}${result.label === 'INVALID' ? `: ${result.cause}` : `; buy-and-hold ${result.buyAndHold}; at 40 bps ${result.at40bps}`}`);
}

let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) main(process.argv.slice(2)).catch(error => { console.error(`heldout-r: ${error.message}`); process.exitCode = 1; });
