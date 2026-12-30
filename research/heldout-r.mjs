#!/usr/bin/env node
// The held-out test of setting R-h5-l10-b160-s0 (research/HOLDOUT_R.md): fetch its data once, run it once.
// Simulated cash only. node: built-ins only.
//
//   node research/heldout-r.mjs fetch   download the held-out candles into .research-heldout-r/ (ignored by git)
//   node research/heldout-r.mjs run     run the test once and write research/results/holdout-r.json and
//                                       research/HOLDOUT_R_RESULTS.md
//
// Both refuse, before anything else happens, unless every gate holds (gates() below):
//   * the clock is at or after RUN_AFTER, an hour after the last candle of window 23 closes;
//   * research/HOLDOUT_R.md says "Status: FROZEN" in its status line;
//   * this module, every module the test runs and HOLDOUT_R.md itself are committed and unmodified.
// `run` also refuses when an earlier run started (its marker or its record exists): one look only. A run that
// starts and then fails writes its record with the label INVALID and the cause.
//
// The test reuses the exploration's own functions (research/study.mjs) with HELDOUT_PROTOCOL in place of the
// protocol's windows: 24 windows of 28 days from 2025-10-01, all treated as confirmation windows, one nominee, so
// k = 1 and the bar is 0.05. The label is "PASSED" exactly when the exploration's machinery would say "confirmed
// and cost-robust" for this one nominee, and "FAILED" otherwise; HOLDOUT_R.md, "Pass rules", says why that is the
// same rule. Data comes only from the HELDOUT_R range of research/dataset.mjs.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {ASSETS, MINUTE, DAY} from './windows.mjs';
import {HELDOUT_R, loadSeries, publicManifest, receiptsFromExchange, receiptsSummary, sha256Hex, storeCompleteness,
  SOURCE} from './dataset.mjs';
import {fetchCandles} from './fetch-candles.mjs';
import {familySettings} from './settings.mjs';
import {comparisonReturns, comparisonRow, confirmNominees, exactCheck, prepareWindows, referenceFor} from './study.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);

export const RULES_FILE = 'research/HOLDOUT_R.md';
export const SETTING_ID = 'R-h5-l10-b160-s0';
export const SETTING = familySettings('R').find(s => s.id === SETTING_ID);
if (!SETTING) throw new Error(`${SETTING_ID} is not a setting of research/settings.mjs`);
export const DATA_DIR = '.research-heldout-r';
export const OUT = Object.freeze({record: 'research/results/holdout-r.json', report: 'research/HOLDOUT_R_RESULTS.md',
  started: 'research/results/holdout-r.started.json'});
export const FORMAT = 'paper-trail-holdout-r-v1';
export const BAR = 0.05;                 // one test, so no division by a count of nominees
// research/windows.mjs PROTOCOL's fields, for these windows: 24 windows of 28 days from 2025-10-01, none of them a
// design window, at least 20 valid ones for a pass, the same 90% coverage floor.
export const HELDOUT_PROTOCOL = Object.freeze({from: Date.parse('2025-10-01T00:00:00Z'), windowDays: 28, windowCount: 24,
  designCount: 0, minSharedFraction: 0.9, minValidDesignWindows: 40, minValidConfirmationWindows: 20});
// The last window ends at the close of 2027-08-03 23:59, i.e. HELDOUT_R.to; an hour later its candles are complete.
export const RUN_AFTER = HELDOUT_R.to + 60 * MINUTE;
if (HELDOUT_PROTOCOL.from + HELDOUT_PROTOCOL.windowCount * HELDOUT_PROTOCOL.windowDays * DAY !== HELDOUT_R.to)
  throw new Error('HELDOUT_PROTOCOL and the HELDOUT_R range of research/dataset.mjs disagree on where the test ends');
// Every file whose content decides the result. All must be committed and unmodified before a fetch or a run.
export const MODULES = Object.freeze(['research/heldout-r.mjs', 'research/dataset.mjs', 'research/fetch-candles.mjs',
  'research/study.mjs', 'research/study-worker.mjs', 'research/report.mjs', 'research/stats.mjs', 'research/fastsim.mjs',
  'research/engine-run.mjs', 'research/windows.mjs', 'research/settings.mjs', 'research/holdthrough-oracle.mjs',
  'engine.js', 'report-card.js', RULES_FILE]);

// ---------------------------------------------------------------------------------------------------------------
// Gates

// "Status: FROZEN" in the status line, the first line that starts "> **Status:".
export function rulesFrozen(text) {
  const line = String(text).split('\n').find(l => l.startsWith('> **Status:'));
  return Boolean(line) && /^> \*\*Status: FROZEN\b/.test(line);
}

// Which of MODULES are not committed, or differ from HEAD: [] when every one is committed and unmodified. With no
// git, every file counts as not committed.
export function uncommittedFiles(files = MODULES, cwd = REPOSITORY) {
  try {
    const git = (...args) => execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
    const tracked = new Set(git('ls-files', '-z', '--', ...files).split('\0').filter(Boolean));
    const changed = new Set(git('diff', '--name-only', '-z', 'HEAD', '--', ...files).split('\0').filter(Boolean));
    return files.filter(file => !tracked.has(file) || changed.has(file));
  } catch { return [...files]; }
}

// Every reason not to go ahead, [] when there is none. `facts` are read by the caller (or a test), so this is pure.
export function gates({now, rulesText, uncommitted}) {
  const problems = [];
  if (!(Number.isFinite(now) && now >= RUN_AFTER))
    problems.push(`too early: the test's data is complete from ${iso(RUN_AFTER)}, and it is ${iso(now) ?? 'an unknown time'}`);
  if (!rulesFrozen(rulesText)) problems.push(`${RULES_FILE} is not frozen (its status line does not say "Status: FROZEN")`);
  if (uncommitted.length) problems.push(`not committed or modified: ${uncommitted.join(', ')}`);
  return problems;
}

function readGates(now) {
  return gates({now, rulesText: readFileSync(join(REPOSITORY, RULES_FILE), 'utf8'), uncommitted: uncommittedFiles()});
}

// What HOLDOUT_R.md ("Already seen inside the range") says is stated in the result; in the record and the report.
export const DISCLOSURES = Object.freeze([
  'Window 13 contains the bundled 30-hour sample (data/sample.json, 2026-10-10 10:26 to 2026-10-11 16:25 UTC), which ' +
    'was seen before this test. It played no part in choosing the setting, and the window is kept.',
  'On 2026-12-10 an agent on another branch fetched candles of part of this range (2025-09 through at least 2026-06) by ' +
    'accident. By its own report it opened none of them. J accepted this on 2026-12-11.']);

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
  // PROTOCOL.md, "Always reported": the comparison account's own row, over every window above the coverage floor,
  // including one refused for this setting. Did simply holding pass? Reported, never part of the label.
  const comparison = comparisonRow({b, windows, k: 1, minValidWindows: protocol.minValidConfirmationWindows, resamples});
  onProgress('simulated; engine check next');
  const exact = await exactCheck({market, windows, nominees: [SETTING], expected: expectedFor(nominee), protocol, workers});
  const fee40 = {mean: nominee.fee40.mean, p: nominee.fee40.p, n: nominee.fee40.n};
  return {setting: SETTING.id, reference: referenceFor(SETTING), label: labelOf(nominee), bar: BAR,
    tooFewValidWindows: !nominee.conditions.enoughWindows,
    conditions: nominee.conditions, buyAndHold: nominee.buyAndHold.reading,
    at40bps: fee40.mean > 0 && fee40.p < BAR ? 'yes' : 'no', fee40,
    nominee, comparison, disclosures: [...DISCLOSURES], exactCheck: exact, coverage, invalidWindows: coverage.filter(c => !c.valid).map(c => c.index),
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
  const n = record.nominee, cond = record.conditions, c = record.comparison;
  lines.push(`## Label: **${record.label}${record.tooFewValidWindows ? ' (too few valid windows)' : ''}**; ` +
    `more than a share of buy-and-hold: **${record.buyAndHold}**; at 40 bps fees: **${record.at40bps}**`, '',
    `- Valid windows: ${n.n} of ${record.windows.windowCount} (at least ${record.windows.minValidConfirmationWindows} needed). ` +
      `Invalid for every setting: ${record.invalidWindows.length ? record.invalidWindows.join(', ') : 'none'}; ` +
      `refused for this setting: ${n.invalidForSetting.length ? n.invalidForSetting.map(w => w.index).join(', ') : 'none'}.`,
    `- Default costs: mean ${pct(n.mean)} per window, T ${num(n.T, 2)}, confirmation p ${num(n.p, 4)} against ${BAR}.`,
    `- Fee 10 bps: mean ${pct(n.fee10.mean)} (must be above 0).`,
    `- Fee 40 bps: mean ${pct(n.fee40.mean)}, p ${num(n.fee40.p, 4)}.`,
    `- Buy-and-hold: intercept ${pct(n.buyAndHold.fit.intercept)}, slope ${num(n.buyAndHold.fit.slope)}, p ${num(n.buyAndHold.p, 4)}.`,
    `- Simply holding (the comparison account, ${c.n} windows): mean ${pct(c.mean)}, T ${num(c.T, 2)}, p ${num(c.p, 4)}; ` +
      `it would${c.meetsConfirmedConditions ? '' : ' not'} meet the same conditions at default costs. Not part of the label.`,
    `- Conditions: ${Object.entries(cond).map(([k, v]) => `${k} ${v ? 'yes' : 'no'}`).join(', ')}.`,
    `- Engine check: ${record.exactCheck.map(c => `${c.windowsCompared} windows agree with the ${c.reference}`).join('; ')}.`,
    '', '## Already seen inside the range', '', ...record.disclosures.map(d => `- ${d}`),
    '', '## Per window (default costs)', '', '| Window | r | b | fills |', '|---|--:|--:|--:|',
    ...n.perWindow.map(w => `| ${w.index} | ${pct(w.r)} | ${pct(w.b)} | ${w.fills} |`), '',
    `What this means is fixed by \`${RULES_FILE}\`, "What a result would and would not mean".`, '');
  return lines.join('\n');
}

const replacer = (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null
  : value instanceof Float64Array ? Array.from(value, x => (Number.isFinite(x) ? x : null)) : value);

function write(path, text) {
  mkdirSync(dirname(join(REPOSITORY, path)), {recursive: true});
  writeFileSync(join(REPOSITORY, path), text, {flag: 'wx'});     // never replaces a file
}

// ---------------------------------------------------------------------------------------------------------------
// Commands

export async function fetchCommand({now = Date.now(), log = console.error} = {}) {
  const problems = readGates(now);
  if (problems.length) throw new Error(`fetch refused: ${problems.join('; ')}`);
  return fetchCandles({range: HELDOUT_R, dir: join(REPOSITORY, DATA_DIR), log});
}

export async function runCommand({now = Date.now(), workers = 4, log = console.error} = {}) {
  const problems = readGates(now);
  if (problems.length) throw new Error(`run refused: ${problems.join('; ')}`);
  for (const path of Object.values(OUT))
    if (existsSync(join(REPOSITORY, path)))
      throw new Error(`run refused: ${path} exists, so the test has already started once; it is never run again`);
  const dir = join(REPOSITORY, DATA_DIR), rulesBytes = readFileSync(join(REPOSITORY, RULES_FILE));
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: REPOSITORY, encoding: 'utf8'}).trim();
  const base = {format: FORMAT, startedAt: new Date(now).toISOString(), rules: {file: RULES_FILE, sha256: sha256Hex(rulesBytes)},
    code: {commit, node: process.version,
      modules: MODULES.map(file => ({file, sha256: sha256Hex(readFileSync(join(REPOSITORY, file)))}))}};
  write(OUT.started, JSON.stringify(base, null, 2) + '\n');
  let record;
  try {
    const store = storeCompleteness(dir, HELDOUT_R), receipts = receiptsFromExchange(dir, HELDOUT_R);
    if (!store.complete || !store.sourceIsExchange || receipts.elsewhere.length || store.source !== SOURCE)
      throw new Error(`the held-out store is not the complete exchange store (${store.problems.length} incomplete months, ` +
        `${receipts.elsewhere.length} months with receipts from elsewhere)`);
    const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dir, asset, {range: HELDOUT_R})]));
    const result = await evaluate({market, workers, onProgress: log});
    record = {...base, finishedAt: new Date().toISOString(), data: {manifest: publicManifest(dir, HELDOUT_R),
      receipts: receiptsSummary(dir, HELDOUT_R)}, ...result};
  } catch (error) {
    record = {...base, finishedAt: new Date().toISOString(), label: 'INVALID', cause: error.message};
  }
  write(OUT.record, JSON.stringify(record, replacer, 2) + '\n');
  write(OUT.report, renderReport(record));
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
