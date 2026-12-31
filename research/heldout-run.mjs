#!/usr/bin/env node
// The run command of research/HELDOUT_CONTRACT.md: one look at one setting on fourteen untouched windows.
// Simulated cash only: no orders, keys, wallets or real-money path exist or are added. node: built-ins only.
//
// What it does, in the contract's order:
//   1. Refuses, before it reads the held-out store, when the run cannot be the contract's (preflight below: the
//      Stage A record, the pinned fence, the publication lines, the checkout against S, an earlier result, the
//      store's presence). Nothing about the held-out data has been read then, so no run has happened and nothing is
//      written.
//   2. Writes research/heldout/started.json (the time, S, HEAD, the store's manifest SHA-256 and the attempt logs'),
//      so that a run cut short cannot be repeated unnoticed: the next invocation records INVALID instead of running.
//   3. Reads the store and decides INVALID on the contract's causes only. Otherwise the label: PASSED AND ROBUST,
//      PASSED AT DEFAULT COSTS ONLY or NOT PASSED, with the buy-and-hold reading beside it.
//   4. Writes research/heldout/result.json and research/HELDOUT_RESULTS.md (keeping its first two lines), whatever
//      the outcome. Committing them, and the independent recomputation, are the contract's Stage B steps 3 and 4.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {ASSETS, EXPLORATION, HELDOUT, attemptLogs, httpDates, insideStore, loadSeries, manifestPath, monthPaths, publicManifest,
  rangeMonths, readManifest, sha256Hex, storeCompleteness} from './heldout-dataset.mjs';
import {simulate} from './fastsim.mjs';
import {runEngine} from './engine-run.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {autocorrelationAt, buyAndHoldReading, confirmationP, mean} from './stats.mjs';
import {MINUTE, prepareWindow} from './windows.mjs';

const DAY = 86400000;

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const FILES = Object.freeze({contract: 'research/HELDOUT_CONTRACT.md', results: 'research/HELDOUT_RESULTS.md',
  out: 'research/heldout', exploration: 'research/results/exploration.json'});
export const FORMAT = 'paper-trail-heldout-result-v1';
export const ID = 'R-h5-l10-b160-s0', SIGN_CHECK_ID = 'P-h5-l10-b160-s0';
// Settled in S (HELDOUT_CONTRACT.md, "Decisions"): the bar, the minimum of valid windows, the resampling.
export const BAR = 0.05, MIN_VALID_WINDOWS = 12, RESAMPLES = 10000, SEED = 20261118;
export const EXACT_TOLERANCE = 1e-9;
export const RUN_BY_DAYS = 14;
export const AUTHORIZATION_SCOPE = 'approve S, which authorizes Stage B';
// Fifteen 28-day windows from 2025-10-01; H13 holds the bundled sample and is excluded as already seen.
export const WINDOWS = Object.freeze({from: Date.parse('2025-10-01T00:00:00Z'), days: 28, count: 15, excluded: Object.freeze([13]),
  minSharedFraction: 0.9});
// "Only closes from 2025-09-30T23:00Z on are read" (contract, Data): the 60 warmup minutes before H0.
export const FIRST_CLOSE_READ = WINDOWS.from - 60 * MINUTE;
// The comparison account is read from a run that cannot be refused for warmup, as in the exploration (study.mjs
// COMPARISON_CARRIER): its buy-and-hold figure does not depend on the rule.
const CARRIER = familySettings('L').find(setting => setting.id === 'L-h1440-span40320-b320-s0-hold0');

const iso = t => new Date(t).toISOString();
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const finiteOrNull = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// ---------------------------------------------------------------------------------------------------------------
// The contract's text: the pinned fence, the Stage A record, the publication lines.

// The bytes inside the first ```json fence: from its first `{` through the LF after the final `}`, excluding the
// fence lines, as the contract defines them. Throws when the fence is missing or malformed.
export function pinnedFence(text) {
  const open = '```json\n', at = text.indexOf(open);
  if (at < 0) throw new Error('the contract has no ```json fence');
  const from = at + open.length, close = text.indexOf('\n```', from);
  if (close < 0) throw new Error('the contract\'s ```json fence is not closed');
  const bytes = text.slice(from, close + 1);
  if (!bytes.startsWith('{') || !bytes.endsWith('}\n')) throw new Error('the contract\'s ```json fence does not hold one object');
  return {bytes, sha256: sha256Hex(Buffer.from(bytes, 'utf8')), value: JSON.parse(bytes)};
}

// The Stage A record: every "Name: value" line of the ```text block after "## Stage A freeze record", and what a
// frozen record must hold. `problems` names each missing item; `filled` is true when there is none. S and the
// settings hash are also checked on their own (sValid, hashValid), so the checks that need them can run.
export function stageARecord(text) {
  const heading = text.indexOf('## Stage A freeze record');
  const open = heading < 0 ? -1 : text.indexOf('```text\n', heading);
  const close = open < 0 ? -1 : text.indexOf('\n```', open + 8);
  if (close < 0) throw new Error('the contract has no Stage A freeze record block');
  const fields = {};
  for (const line of text.slice(open + 8, close).split('\n')) {
    const match = /^([A-Za-z][A-Za-z -]*?):\s+(.*)$/.exec(line);
    if (match) fields[match[1]] = match[2].trim();
  }
  const S = fields['Specification S'] ?? '', settingsHash = fields['Pinned settings hash'] ?? '';
  const sValid = /^[0-9a-f]{40}$/.test(S), hashValid = /^[0-9a-f]{64}$/.test(settingsHash), problems = [];
  if (!/^> \*\*Status: FROZEN/m.test(text) || /^> \*\*Status: PROPOSED/m.test(text)) problems.push('the contract\'s status is not FROZEN');
  if (!/^J, at \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z, in [^<>\s][^<>]*$/.test(fields['Approved by'] ?? ''))
    problems.push('the record\'s "Approved by" is not filled in ("J, at <UTC time>, in <reference>")');
  if (fields['Authorization scope'] !== AUTHORIZATION_SCOPE) problems.push(`the record's "Authorization scope" is not "${AUTHORIZATION_SCOPE}"`);
  if (!sValid) problems.push('the record\'s "Specification S" is not a full commit hash');
  if (!ISO_Z.test(fields['Freeze recorded at'] ?? '')) problems.push('the record\'s "Freeze recorded at" is not a UTC time');
  if (!hashValid) problems.push('the record\'s "Pinned settings hash" is not 64 hex digits');
  return {fields, S, settingsHash, sValid, hashValid, problems, filled: problems.length === 0};
}

// The publication time and run-by date the Stage A reviewer saves as the first lines of HELDOUT_RESULTS.md:
//   Publication time (GitHub-recorded): <ISO time with Z>
//   Run by: <ISO time with Z, exactly 14 days later>
// Returns {publication, runBy} in milliseconds, or throws saying what is missing.
export const PUBLICATION_LINE = 'Publication time (GitHub-recorded): ', RUN_BY_LINE = 'Run by: ';
export function savedPublication(text) {
  const lines = (text ?? '').split('\n').slice(0, 2);
  const read = (line, prefix) => {
    if (!line?.startsWith(prefix)) return NaN;
    const value = line.slice(prefix.length).trim();
    return ISO_Z.test(value) ? Date.parse(value) : NaN;
  };
  const publication = read(lines[0], PUBLICATION_LINE), runBy = read(lines[1], RUN_BY_LINE);
  if (!Number.isSafeInteger(publication) || !Number.isSafeInteger(runBy))
    throw new Error(`${FILES.results} must start with the two lines "${PUBLICATION_LINE}<time>" and "${RUN_BY_LINE}<time>" ` +
      '(UTC, ISO 8601 with Z), saved by the Stage A reviewer after the merge');
  if (runBy !== publication + RUN_BY_DAYS * DAY) throw new Error(`the run-by time must be exactly ${RUN_BY_DAYS} days after the publication time`);
  return {publication, runBy};
}

// The fence's setting and costs against the exploration's nominee and COSTS.default: a list of differences.
export function settingProblems(pinned, exploration) {
  const problems = [], nominee = exploration?.nominees?.find(n => n.id === ID)?.setting;
  if (!nominee) return [`${FILES.exploration} has no nominee ${ID}`];
  const setting = pinned?.setting ?? {}, costs = pinned?.costs ?? {};
  const expected = {...Object.fromEntries(Object.entries(nominee).filter(([key]) => !['id', 'family', 'grid'].includes(key))),
    allocationFraction: 0.5, initialCash: 1000};
  for (const key of new Set([...Object.keys(expected), ...Object.keys(setting)]))
    if (setting[key] !== expected[key]) problems.push(`setting.${key} is ${JSON.stringify(setting[key])}, the nominee's is ${JSON.stringify(expected[key])}`);
  for (const key of new Set([...Object.keys(COSTS.default), ...Object.keys(costs)]))
    if (costs[key] !== COSTS.default[key]) problems.push(`costs.${key} is ${JSON.stringify(costs[key])}, COSTS.default's is ${JSON.stringify(COSTS.default[key])}`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// The windows, the label and the evaluation: pure functions of the market, testable on synthetic data.

export function heldoutWindows() {
  return Array.from({length: WINDOWS.count}, (_, index) => {
    const start = WINDOWS.from + index * WINDOWS.days * DAY;
    return {index, name: `H${index}`, start, end: start + WINDOWS.days * DAY - MINUTE, used: !WINDOWS.excluded.includes(index)};
  });
}

// The contract's label on its numbers (Labels table), apart from INVALID, which the caller decides first: at least
// MIN_VALID_WINDOWS valid windows (inclusive), then a mean strictly above 0 and p strictly below BAR; robust when
// the feeBps 10 mean and the one-minute-delay mean are each strictly above 0. NaN meets no strict condition.
export function labelOf({n, mean: m, p, meanFee10, meanDelay}) {
  const conditions = {enoughWindows: n >= MIN_VALID_WINDOWS, positiveMean: m > 0, pBelowBar: p < BAR,
    positiveMeanFee10: meanFee10 > 0, positiveMeanDelay: meanDelay > 0};
  const failedChecks = [!conditions.positiveMeanFee10 && 'higher fee (feeBps 10)', !conditions.positiveMeanDelay && 'one-minute delay'].filter(Boolean);
  const computedLabel = !(conditions.positiveMean && conditions.pBelowBar) ? 'NOT PASSED'
    : failedChecks.length ? 'PASSED AT DEFAULT COSTS ONLY' : 'PASSED AND ROBUST';
  return {conditions, failedChecks, computedLabel};
}

// The buy-and-hold reading's yes or no (contract, Labels): at least MIN_VALID_WINDOWS windows valid for both r and
// b (inclusive), an intercept strictly above 0 and the reading's p strictly below BAR.
export function readingOf({n, intercept, p}) {
  const conditions = {enoughWindows: n >= MIN_VALID_WINDOWS, positiveIntercept: intercept > 0, pBelowBar: p < BAR};
  return {reading: conditions.enoughWindows && conditions.positiveIntercept && conditions.pBelowBar ? 'yes' : 'no', conditions};
}

// The exact check of one window (contract, The test): the engine and the fast simulator must agree on refusal and
// its reason, finalValue within EXACT_TOLERANCE relative, and fills exactly (research/study.mjs compareExact).
export function compareWindow(name, fast, engine, exact) {
  if (fast.valid !== engine.valid || fast.invalidReason !== engine.invalidReason) {
    exact.problems.push(`${name}: the engine ${engine.valid ? 'ran' : `refused (${engine.invalidReason})`}, ` +
      `the fast simulator ${fast.valid ? 'ran' : `refused (${fast.invalidReason})`}`);
    return;
  }
  if (!fast.valid) { exact.refusedByBoth++; return; }
  const difference = Math.abs(fast.finalValue - engine.finalValue) /
    Math.max(Math.abs(fast.finalValue), Math.abs(engine.finalValue), Number.MIN_VALUE);
  exact.compared++; exact.maxRelativeDifference = Math.max(exact.maxRelativeDifference, difference);
  if (!(difference <= EXACT_TOLERANCE)) exact.problems.push(`${name}: finalValue ${fast.finalValue} (fast) against ${engine.finalValue} (engine)`);
  if (fast.fills !== engine.fills) exact.problems.push(`${name}: fills ${fast.fills} (fast) against ${engine.fills} (engine)`);
}

const detailOf = run => ({returnPct: run.returnPct, fills: run.fills, fees: run.fees, maxDrawdownPct: run.maxDrawdownPct, exposure: run.exposure});

// Every run the contract asks for on the fourteen windows, laid out in 15 slots (NaN where a window is excluded,
// below the coverage floor or refused), and the label. `market` is {BTC, LINK} series; `setting` and `costs` are
// the pinned fence's; each derived run changes one thing (feeBps 10, feeBps 40, the delay, reversal false). The
// exact check runs unless `exactCheck` is false (tests on long synthetic markets may turn it off to save time; the
// command never does); `engine` replaces the engine runner for tests that make it disagree. `invalid` lists the
// INVALID causes this part of the run can find (too few valid windows, a failed exact check).
export function evaluate({market, setting, costs, resamples = RESAMPLES, exactCheck = true, engine = runEngine}) {
  const runs = {default: [], fee10: [], fee40: [], delay: [], sign: [], b: [], bFee10: [], bFee40: []};
  const perWindow = [], exact = {compared: 0, refusedByBoth: 0, maxRelativeDifference: 0, problems: []};
  const fee10 = {...costs, feeBps: COSTS.fee10.feeBps}, fee40 = {...costs, feeBps: COSTS.fee40.feeBps};
  const sign = {...setting, reversal: false};
  const derived = {fee10: {setting, costs: fee10}, fee40: {setting, costs: fee40}, delay: {setting, costs, options: {delayed: true}},
    sign: {id: SIGN_CHECK_ID, setting: sign, costs}, comparison: {id: CARRIER.id, read: 'buyHoldReturnPct', costs: [costs, fee10, fee40]}};
  for (const window of heldoutWindows()) {
    const row = {index: window.index, name: window.name, start: iso(window.start), end: iso(window.end), used: window.used};
    const slot = values => Object.entries(values).forEach(([key, value]) => runs[key].push(value));
    const none = {default: NaN, fee10: NaN, fee40: NaN, delay: NaN, sign: NaN, b: NaN, bFee10: NaN, bFee40: NaN};
    if (!window.used) { row.reason = 'excluded as already seen'; perWindow.push(row); slot(none); continue; }
    const prepared = prepareWindow(market, window, {minSharedFraction: WINDOWS.minSharedFraction});
    Object.assign(row, {expected: prepared.expected, observed: {...prepared.observed}, shared: prepared.shared,
      sharedFraction: prepared.sharedFraction, aboveFloor: prepared.valid});
    if (!prepared.valid) { row.reason = prepared.invalidReason; perWindow.push(row); slot(none); continue; }
    const carrier = c => simulate(market, prepared, CARRIER, c).buyHoldReturnPct;
    const b = {b: carrier(costs), bFee10: carrier(fee10), bFee40: carrier(fee40)};
    const main = simulate(market, prepared, setting, costs, {detail: true});
    if (exactCheck) compareWindow(window.name, main, engine(market, prepared, setting, costs), exact);
    if (!main.valid) { row.reason = main.invalidReason; Object.assign(row, {b: b.b}); perWindow.push(row); slot({...none, ...b}); continue; }
    const full = (s, c, options = {}) => simulate(market, prepared, s, c, {detail: true, ...options});
    const at = {fee10: full(setting, fee10), fee40: full(setting, fee40), delay: full(setting, costs, {delayed: true}), sign: full(sign, costs)};
    const values = {default: main.returnPct, fee10: at.fee10.returnPct, fee40: at.fee40.returnPct, delay: at.delay.returnPct,
      sign: at.sign.returnPct, ...b};
    Object.assign(row, {valid: true, r: values.default, b: values.b, rFee10: values.fee10, rFee40: values.fee40,
      rDelay: values.delay, rSign: values.sign, bFee10: values.bFee10, bFee40: values.bFee40, ...detailOf(main),
      at: Object.fromEntries(Object.entries(at).map(([key, run]) => [key, detailOf(run)]))});
    delete row.returnPct;
    perWindow.push(row); slot(values);
  }

  const r = Float64Array.from(runs.default), test = confirmationP(r, {resamples, seed: SEED});
  const meanOf = key => mean(Float64Array.from(runs[key]));
  const {conditions, computedLabel, failedChecks} = labelOf({n: test.n, mean: test.mean, p: test.p, meanFee10: meanOf('fee10'),
    meanDelay: meanOf('delay')});
  const invalid = [];
  if (!conditions.enoughWindows) invalid.push(`fewer than ${MIN_VALID_WINDOWS} valid windows (${test.n})`);
  if (exact.problems.length) invalid.push(`the exact check failed: ${exact.problems.slice(0, 5).join('; ')}`);

  // research/stats.mjs buyAndHoldReading with one setting (k 1, so its threshold is 0.05, the bar) and the contract's
  // minimum of 12 windows; its fit and p are read here and readingOf applies the contract's rule to them.
  const b = Float64Array.from(runs.b), bh = buyAndHoldReading({r, b, k: 1, minValidWindows: MIN_VALID_WINDOWS, resamples, seed: SEED});
  const fit = {n: bh.fit.n, intercept: bh.fit.intercept, slope: bh.fit.slope, seIntercept: bh.fit.seIntercept,
    seSlope: bh.fit.seSlope, pFit: bh.pIntercept, adjusted: bh.adjusted, p: bh.p};
  const {reading, conditions: readingConditions} = readingOf(fit);
  const valid = [...r].filter(x => x === x).sort((x, y) => y - x), total = valid.reduce((sum, x) => sum + x, 0);
  const bestTwo = valid.slice(0, 2).reduce((sum, x) => sum + x, 0);
  const comparison = confirmationP(b, {resamples, seed: SEED});
  const signTest = confirmationP(Float64Array.from(runs.sign), {resamples, seed: SEED});
  return {perWindow, derived, series: Object.fromEntries(Object.entries(runs).map(([key, xs]) => [key, xs.map(finiteOrNull)])),
    test, conditions, computedLabel, failedChecks, invalid,
    reading: {reading, conditions: readingConditions, n: fit.n, intercept: fit.intercept, slope: fit.slope,
      seIntercept: fit.seIntercept, seSlope: fit.seSlope, pFit: fit.pFit, pAdjusted: fit.adjusted.p, p: fit.p},
    means: {default: test.mean, fee10: meanOf('fee10'), fee40: meanOf('fee40'), delay: meanOf('delay'), sign: meanOf('sign'),
      b: comparison.mean, bFee10: meanOf('bFee10'), bFee40: meanOf('bFee40')},
    reported: {meanWithoutBestTwo: valid.length > 2 ? mean(Float64Array.from(valid.slice(2))) : NaN,
      shareOfGainFromBestTwo: total > 0 ? bestTwo / total : NaN,
      autocorrelation: [1, 2, 3, 4].map(lag => autocorrelationAt(r, lag)),
      signCheck: {n: signTest.n, mean: signTest.mean, p: signTest.p},
      comparison: {n: comparison.n, mean: comparison.mean, sd: comparison.sd, p: comparison.p}},
    exactCheck: exactCheck ? {tolerance: EXACT_TOLERANCE, ...exact} : null};
}

// ---------------------------------------------------------------------------------------------------------------
// The command: preflight, the run, the record.

function git(root, ...args) {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}
const firstLines = (text, count = 10) => text.trim().split('\n').slice(0, count).join(', ');

// The checks before the held-out store is read (contract, "Refused before the run starts"). Returns what the run
// needs, or throws a refusal listing every reason. Writes nothing.
export function preflight({root = REPOSITORY, dataDir = join(root, HELDOUT.dir), now = Date.now()} = {}) {
  const at = file => join(root, file), problems = [];
  // The fetch comes before the run (Stage B step 1): a store that is not there yet, or a directory that is not a
  // held-out store, is refused here, before anything is started, so that a slip cannot spend the one run.
  if (insideStore(dataDir, resolve(root, EXPLORATION.dir))) problems.push(`${dataDir} is the exploration store, not the held-out store`);
  else try { if (!readManifest(dataDir, HELDOUT)) problems.push(`${dataDir} holds no held-out store yet: fetch with research/fetch-heldout.mjs first`); }
  catch (error) { problems.push(error.message); }
  const contractText = readFileSync(at(FILES.contract), 'utf8'), record = stageARecord(contractText);
  problems.push(...record.problems);
  const fence = pinnedFence(contractText);
  if (record.hashValid && fence.sha256 !== record.settingsHash)
    problems.push(`the JSON fence hashes to ${fence.sha256}, the Stage A record says ${record.settingsHash}`);
  problems.push(...settingProblems(fence.value, JSON.parse(readFileSync(at(FILES.exploration), 'utf8'))));
  const resultsText = existsSync(at(FILES.results)) ? readFileSync(at(FILES.results), 'utf8') : '';
  let publication = null;
  try {
    publication = savedPublication(resultsText);
    if (!(now < publication.runBy)) problems.push(`the run-by time ${iso(publication.runBy)} has passed: the contract is NOT RUN; ` +
      `report it so in ${FILES.results} and docs/HOW_THIS_WAS_BUILT.md`);
  } catch (error) { problems.push(error.message); }
  // A result already on record, wherever it shows: the label in the results file, the output directory tracked or
  // anywhere in the history, or a label in any earlier version of the results file.
  if (/^## Label:/m.test(resultsText)) problems.push(`${FILES.results} already carries a label: a result is on record; it is never run again`);
  if (existsSync(at(join(FILES.out, 'result.json')))) problems.push(`${FILES.out}/result.json exists: the contract has been run; it is never run again`);
  let head = null;
  try {
    head = git(root, 'rev-parse', 'HEAD').trim();
    // The record and the publication lines the run reads are the committed ones.
    const dirty = git(root, 'status', '--porcelain', '--untracked-files=all', '--', FILES.contract, FILES.results).trim();
    if (dirty) problems.push(`${FILES.contract} or ${FILES.results} differs from HEAD (${firstLines(dirty)}): commit the record and the publication lines first`);
    if (git(root, 'ls-files', '--', FILES.out).trim()) problems.push(`${FILES.out} has tracked files: a run is on record`);
    if (git(root, 'log', '--all', '--format=%H', '--', FILES.out).trim()) problems.push(`${FILES.out} appears in the history: a run is on record`);
    if (git(root, 'log', '--all', '--format=%H', '-G', '^## Label:', '--', FILES.results).trim())
      problems.push(`${FILES.results} carried a label in an earlier commit: a result is on record`);
    if (record.sValid) {
      try { git(root, 'merge-base', '--is-ancestor', record.S, 'HEAD'); }
      catch { problems.push(`S (${record.S}) is not an ancestor of HEAD`); }
      const excluded = [FILES.contract, FILES.results, FILES.out].map(file => `:!${file}`);
      const changed = git(root, 'diff', '--name-only', record.S, '--', '.', ...excluded).trim();
      if (changed) problems.push(`tracked files differ from S (${record.S}): ${firstLines(changed)}`);
    }
    // Files git would not show: tracked ones marked assume-unchanged or skip-worktree, and untracked ones hidden by
    // a local exclude list (only the committed .gitignore files count).
    const flagged = git(root, 'ls-files', '-v', '--', '.').split('\n').filter(line => /^([a-z]|S) /.test(line)).map(line => line.slice(2));
    if (flagged.length) problems.push(`tracked files are marked assume-unchanged or skip-worktree: ${flagged.slice(0, 10).join(', ')}`);
    const untracked = git(root, 'ls-files', '--others', '--exclude-per-directory=.gitignore', '--', '.', `:!${FILES.out}`).trim();
    if (untracked) problems.push(`untracked files exist: ${firstLines(untracked)}`);
  } catch (error) { problems.push(`git could not compare the checkout with S: ${error.stderr?.trim?.() || error.message}`); }
  if (problems.length) throw new Error(`heldout-run: refused before reading the held-out store; no run has happened:\n  - ${problems.join('\n  - ')}`);
  // An earlier start: a marker, readable or not, or a marker half written.
  const started = at(join(FILES.out, 'started.json'));
  let startedBefore = null;
  if (existsSync(started)) { try { startedBefore = JSON.parse(readFileSync(started, 'utf8')); } catch { startedBefore = {startedAt: 'unknown (started.json unreadable)'}; } }
  else if (existsSync(`${started}.tmp`)) startedBefore = {startedAt: 'unknown (started.json.tmp left behind)'};
  return {contractText, record, fence, publication, head, startedBefore};
}

// What the store's receipts and attempt logs say against the publication time. `late`: every bound receipt and
// every logged answer not received after it with an HTTP Date after it (INVALID). `deviations`: retried requests,
// failed attempts, and a store with no attempt log (recorded beside the label; they decide nothing).
export function receiptsReview(dir, publication) {
  const late = [], retried = [], failed = [];
  const afterPublication = receipt => {
    const dates = httpDates(receipt?.httpDate, receipt?.receivedAt);
    return receipt?.receivedAt > publication && dates.length > 0 && dates.every(date => date > publication);
  };
  const lines = file => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } });
  for (const asset of ASSETS) for (const month of rangeMonths(HELDOUT)) {
    const file = monthPaths(dir, asset, month).receipts;
    if (!existsSync(file)) continue;              // storeCompleteness reports a missing receipts file
    lines(file).forEach((receipt, i) => {
      if (!afterPublication(receipt)) late.push(`${asset} ${month} receipt ${i + 1}`);
      if (receipt?.attempts > 1) retried.push(`${asset} ${month} receipt ${i + 1} (${receipt.attempts} attempts)`);
    });
  }
  const logs = attemptLogs(dir);
  for (const log of logs) lines(log).forEach((entry, i) => {
    const name = `${log.slice(dir.length + 1)} line ${i + 1}`;
    if (entry && 'receivedAt' in entry) { if (!afterPublication(entry)) late.push(name); }
    else failed.push(`${name}${entry?.error ? ` (${entry.error})` : ''}`);
  });
  const deviations = [...retried.map(x => `retried request: ${x}`), ...failed.map(x => `failed attempt: ${x}`)];
  if (!logs.length) deviations.push('the store holds no attempt log');
  return {late, deviations};
}

// The whole command. Options are for tests: root (a repository checkout), dataDir, now, resamples, engine (handed
// to evaluate), afterLoad (called once the market is loaded).
export function runHeldout({root = REPOSITORY, dataDir = join(root, HELDOUT.dir), now = Date.now(), resamples = RESAMPLES,
  engine = runEngine, afterLoad = () => {}} = {}) {
  const gate = preflight({root, dataDir, now}), at = file => join(root, file), out = at(FILES.out);
  const manifestHash = () => (existsSync(manifestPath(dataDir)) ? sha256Hex(readFileSync(manifestPath(dataDir))) : null);
  const logHashes = () => attemptLogs(dataDir).map(log => ({file: log.slice(dataDir.length + 1), sha256: sha256Hex(readFileSync(log))}));
  const startedAt = iso(now), manifestAtStart = manifestHash(), logsAtStart = logHashes();
  mkdirSync(out, {recursive: true});
  const invalid = [], deviations = [];
  if (gate.startedBefore) invalid.push(`an earlier run started at ${gate.startedBefore.startedAt} and did not finish`);
  else {
    const marker = join(out, 'started.json');
    writeFileSync(`${marker}.tmp`, JSON.stringify({startedAt, S: gate.record.S, head: gate.head, manifestSha256: manifestAtStart,
      attemptLogs: logsAtStart}, null, 2) + '\n', {flag: 'wx'});
    renameSync(`${marker}.tmp`, marker);
  }

  let store = null, body = null, manifest = null, review = null;
  try {
    if (!invalid.length) {
      try { store = storeCompleteness(dataDir, HELDOUT); } catch (error) { store = {usable: false, problems: [{problem: error.message}]}; }
      if (!store.usable) invalid.push(`the store is incomplete: ${store.problems.slice(0, 5).map(p => p.problem).join('; ') || 'not labelled as fetched from the exchange'}`);
      else {
        review = receiptsReview(dataDir, gate.publication.publication);
        deviations.push(...review.deviations,
          ...store.emptyResponseMonths.map(m => `empty answers: ${m.asset} ${m.month} (${m.emptyResponses})`),
          ...store.lastBucketMissingMonths.map(m => `no candle for the last wanted minute: ${m.asset} ${m.month}`));
        if (review.late.length) invalid.push(`${review.late.length} receipt(s) not later than the publication time (${review.late.slice(0, 3).join(', ')})`);
      }
    }
    if (!invalid.length) {
      manifest = publicManifest(dataDir, HELDOUT);
      const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dataDir, asset, {range: HELDOUT, fromClose: FIRST_CLOSE_READ})]));
      afterLoad();
      body = evaluate({market, setting: gate.fence.value.setting, costs: gate.fence.value.costs, resamples, engine});
      invalid.push(...body.invalid);
      if (manifestHash() !== manifestAtStart || JSON.stringify(logHashes()) !== JSON.stringify(logsAtStart))
        invalid.push('the store\'s manifest or attempt logs changed while the run read it');
    }
  } catch (error) {
    invalid.push(`the run stopped with an error before writing its record: ${error.message}`);
  }
  const label = invalid.length ? 'INVALID' : body.computedLabel;
  const {invalid: ignored, ...rest} = body ?? {};
  const result = {format: FORMAT, status: 'Simulated cash only. A held-out test of one setting, not evidence of future profit.',
    contract: FILES.contract, S: gate.record.S, code: {head: gate.head, S: gate.record.S}, settingsHash: gate.fence.sha256,
    setting: gate.fence.value.setting, costs: gate.fence.value.costs, publication: iso(gate.publication.publication),
    runBy: iso(gate.publication.runBy), startedAt, finishedAt: iso(Date.now()), node: process.version,
    store: {dir: HELDOUT.dir, firstCloseRead: iso(FIRST_CLOSE_READ), manifestSha256: manifestAtStart, attemptLogs: logsAtStart, manifest},
    bar: BAR, minValidWindows: MIN_VALID_WINDOWS, resamples, seed: SEED, label, invalidCauses: invalid, deviations,
    computedLabel: body?.computedLabel ?? null, ...rest};
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value), 2) + '\n');
  const head = readFileSync(at(FILES.results), 'utf8').split('\n').slice(0, 2).join('\n');
  writeFileSync(at(FILES.results), `${head}\n\n${reportText(result)}`);
  return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The written report.

const pct = x => (x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : `${x >= 0 ? '+' : ''}${x.toFixed(3)}%`);
const num = (x, digits = 4) => (x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(digits));
const share = x => (x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : `${(100 * x).toFixed(1)}%`);
const held = exposure => (exposure ? `${share(exposure.BTC)} / ${share(exposure.LINK)}` : 'n/a');

export function reportText(result) {
  const lines = ['# Held-out results', '',
    `Written by \`node research/heldout-run.mjs\` together with \`research/heldout/result.json\`, from which every number ` +
    `below is taken. The rules are \`${FILES.contract}\` at S \`${result.S}\`. Simulated cash only: no orders, keys or wallets ` +
    'exist. Whatever the label, this is a test of one setting on fourteen windows with modeled costs, not a trading edge, ' +
    'not executable fills and not future profit.', '',
    `## Label: ${result.label}${result.computedLabel ? `; more than a share of buy-and-hold: ${result.reading.reading}` : ''}`, '',
    'Evidence grade: **Measured** by this run (simulated cash, modeled costs, one look). The independent recomputation of ' +
    'Stage B step 3 is recorded separately when it is done.', ''];
  if (result.invalidCauses.length) {
    lines.push('INVALID, for these causes (the only ones the contract allows):', '', ...result.invalidCauses.map(cause => `- ${cause}`), '');
    if (result.computedLabel) lines.push(`The label the run computed before INVALID was decided: ${result.computedLabel}.`, '');
  }
  if (result.test) {
    const t = result.test, m = result.means;
    lines.push(`- Valid windows: ${t.n} (at least ${result.minValidWindows} needed).`,
      `- Mean return per window at default costs: ${pct(t.mean)}; sd ${num(t.sd, 3)}; lag-1 autocorrelation ${num(t.lag1, 2)}; ` +
      `score T ${num(t.score, 2)}; p (Student t) ${num(t.pT)}, p (resample) ${num(t.pResample)}, confirmation p ${num(t.p)} against the bar ${result.bar}.`,
      `- Robustness: mean at feeBps 10 ${pct(m.fee10)}; mean with the one-minute delay ${pct(m.delay)}` +
      `${result.failedChecks.length ? `; failed: ${result.failedChecks.join(', ')}` : ''}.`,
      `- Buy-and-hold reading: ${result.reading.reading}; intercept ${pct(result.reading.intercept)}, slope ${num(result.reading.slope, 3)}, ` +
      `p ${num(result.reading.p)} over ${result.reading.n} windows. *No* means the return cannot be told apart from holding the ` +
      'fraction `slope` of the comparison account.', '',
      '## Reported, not deciding', '',
      `- Mean at feeBps 40: ${pct(m.fee40)}. Mean without the two best windows: ${pct(result.reported.meanWithoutBestTwo)}; ` +
      `share of the total gain from the two best: ${share(result.reported.shareOfGainFromBestTwo)}.`,
      `- Sign check (${SIGN_CHECK_ID}, the same setting unreversed): mean ${pct(result.reported.signCheck.mean)}, p ${num(result.reported.signCheck.p)}.`,
      `- Comparison account (half BTC, half LINK, held): mean ${pct(result.reported.comparison.mean)}, p ${num(result.reported.comparison.p)} over ${result.reported.comparison.n} windows.`,
      `- Autocorrelation of r at lags 1 to 4: ${result.reported.autocorrelation.map(x => num(x, 2)).join(', ')}. Every p-value assumes independent windows.`,
      `- Exact check: ${result.exactCheck ? `${result.exactCheck.compared} windows compared, ${result.exactCheck.refusedByBoth} refused by both, largest relative difference ${result.exactCheck.maxRelativeDifference.toExponential(1)}, ${result.exactCheck.problems.length} problem(s)` : 'not run'}.`, '',
      'Default costs, per window (time in market is the share of scored minutes BTC / LINK was held):', '',
      '| Window | First day | Shared minutes | r | b | fills | fees | time in market | max drawdown |', '|---|---|---|---|---|---|---|---|---|',
      ...result.perWindow.map(w => (!w.used ? `| ${w.name} | ${w.start.slice(0, 10)} | excluded as already seen | | | | | | |`
        : !w.valid ? `| ${w.name} | ${w.start.slice(0, 10)} | ${w.shared ?? 'n/a'} (${w.reason}) | | ${pct(w.b)} | | | | |`
          : `| ${w.name} | ${w.start.slice(0, 10)} | ${w.shared} | ${pct(w.r)} | ${pct(w.b)} | ${w.fills} | ${num(w.fees, 2)} | ${held(w.exposure)} | ${num(w.maxDrawdownPct, 2)}% |`)), '',
      'The derived runs, per valid window (return; fills; fees; time in market; max drawdown):', '',
      '| Window | feeBps 10 | feeBps 40 | one-minute delay | unreversed |', '|---|---|---|---|---|',
      ...result.perWindow.filter(w => w.valid).map(w => `| ${w.name} | ${['fee10', 'fee40', 'delay', 'sign'].map(key => {
        const d = w.at[key];
        return `${pct(d.returnPct)}; ${d.fills}; ${num(d.fees, 2)}; ${held(d.exposure)}; ${num(d.maxDrawdownPct, 2)}%`;
      }).join(' | ')} |`), '');
  }
  lines.push('## Deviations', '', ...(result.deviations.length ? result.deviations.map(x => `- ${x}`) : ['- none']), '',
    '## Record', '', `- S: \`${result.S}\`; checked-out commit (HEAD): \`${result.code.head}\`; tracked files outside the contract, ` +
    'the results and research/heldout equal S.', `- Pinned settings hash \`${result.settingsHash}\`.`,
    `- Publication time ${result.publication}; run by ${result.runBy}; started ${result.startedAt}; Node ${result.node}.`,
    `- Store manifest SHA-256 at the start: \`${result.store.manifestSha256 ?? 'none'}\`; attempt logs: ` +
    `${result.store.attemptLogs.length ? result.store.attemptLogs.map(log => `\`${log.file}\` (\`${log.sha256}\`)`).join(', ') : 'none'}.`, '',
    'Stage B steps 3 and 4 remain: an independent recomputation of the label and the reading from `research/heldout/result.json`, ' +
    'and a commit of both files whatever they say, with the outcome added to `docs/HOW_THIS_WAS_BUILT.md`.', '');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Command line: no option changes the windows, the setting, the bar or the store.

const USAGE = 'usage: node research/heldout-run.mjs (from the repository root; it reads .heldout-data)';
let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) {
  try {
    const {values} = parseArgs({args: process.argv.slice(2), strict: true, allowPositionals: false, options: {help: {type: 'boolean'}}});
    if (values.help) console.log(USAGE);
    else {
      const result = runHeldout();
      console.log(`${result.label}${result.computedLabel ? `; more than a share of buy-and-hold: ${result.reading.reading}` : ''}` +
        `${result.invalidCauses.length ? ` (${result.invalidCauses.join('; ')})` : ''}`);
      console.log(`wrote ${FILES.out}/result.json and ${FILES.results}`);
    }
  } catch (error) {
    console.error(error.message);
    if (error.code?.startsWith?.('ERR_PARSE_ARGS')) console.error(USAGE);
    process.exitCode = 1;
  }
}
