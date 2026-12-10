#!/usr/bin/env node
// The run command of research/HELDOUT_CONTRACT.md: one look at one setting on fourteen untouched windows.
// Simulated cash only: no orders, keys, wallets or real-money path exist or are added. node: built-ins only.
//
// What it does, in the contract's order:
//   1. Refuses, before it reads the held-out store, when the run cannot be the contract's: the Stage A record in the
//      contract is empty; the JSON fence's SHA-256 differs from the record's "Pinned settings hash"; the fence's
//      setting or costs differ from the exploration's nominee and COSTS.default; research/HELDOUT_RESULTS.md does
//      not start with the saved publication time and run-by date, or the run-by date has passed (the contract is
//      then reported NOT RUN, by hand); the tracked files differ from S outside the contract and the results, or
//      an untracked file exists; or a result or a started run is already on record. Nothing about the held-out
//      data has been read at that point, so no run has happened and nothing is written.
//   2. Writes research/heldout/started.json (the time, S, and the store's manifest SHA-256), so that a run cut
//      short cannot be repeated unnoticed: the next invocation records INVALID instead of running.
//   3. Reads the store and decides INVALID on the contract's causes only: an incomplete store, a receipt not later
//      than the publication time, fewer than 12 valid windows, a failed exact check, a manifest that changed while
//      the run read it, or an earlier run that started and did not finish. Otherwise the label: PASSED AND ROBUST,
//      PASSED AT DEFAULT COSTS ONLY or NOT PASSED, with the buy-and-hold reading beside it.
//   4. Writes research/heldout/result.json and research/HELDOUT_RESULTS.md (keeping its first lines), whatever the
//      outcome. Committing them, and the independent recomputation, are the contract's Stage B steps 3 and 4.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {ASSETS, EXPLORATION, HELDOUT, httpDates, loadSeries, manifestPath, monthPaths, publicManifest, rangeMonths, readManifest,
  sha256Hex, storeCompleteness} from './dataset.mjs';
import {simulate} from './fastsim.mjs';
import {runEngine} from './engine-run.mjs';
import {COSTS, familySettings} from './settings.mjs';
import {autocorrelationAt, buyAndHoldReading, confirmationP, mean} from './stats.mjs';
import {DAY, MINUTE, prepareWindow} from './windows.mjs';

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const FILES = Object.freeze({contract: 'research/HELDOUT_CONTRACT.md', results: 'research/HELDOUT_RESULTS.md',
  out: 'research/heldout', exploration: 'research/results/exploration.json'});
export const FORMAT = 'paper-trail-heldout-result-v1';
export const ID = 'R-h5-l10-b160-s0', SIGN_CHECK_ID = 'P-h5-l10-b160-s0';
// Settled in S (HELDOUT_CONTRACT.md, "Open decisions"): the bar, the minimum of valid windows, the resampling.
export const BAR = 0.05, MIN_VALID_WINDOWS = 12, RESAMPLES = 10000, SEED = 20261118;
export const EXACT_TOLERANCE = 1e-9;
export const RUN_BY_DAYS = 14;
// Fifteen 28-day windows from 2025-10-01; H13 holds the bundled sample and is excluded as already seen.
export const WINDOWS = Object.freeze({from: Date.parse('2025-10-01T00:00:00Z'), days: 28, count: 15, excluded: Object.freeze([13]),
  minSharedFraction: 0.9});
// The comparison account is read from a run that cannot be refused for warmup, as in the exploration (study.mjs
// COMPARISON_CARRIER): its buy-and-hold figure does not depend on the rule.
const CARRIER = familySettings('L').find(setting => setting.id === 'L-h1440-span40320-b320-s0-hold0');

const iso = t => new Date(t).toISOString();
const finiteOrNull = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// ---------------------------------------------------------------------------------------------------------------
// The contract's text: the pinned fence, the Stage A record, the bar.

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

// The Stage A record's fields, from the ```text block after "## Stage A freeze record": {S, settingsHash, ...} with
// every "Name: value" line, and `filled` when S is a full commit hash and the settings hash is 64 hex digits.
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
  return {fields, S, settingsHash, filled: /^[0-9a-f]{40}$/.test(S) && /^[0-9a-f]{64}$/.test(settingsHash)};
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
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) ? Date.parse(value) : NaN;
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
// The windows and the evaluation itself: a pure function of the market, testable on synthetic data.

export function heldoutWindows() {
  return Array.from({length: WINDOWS.count}, (_, index) => {
    const start = WINDOWS.from + index * WINDOWS.days * DAY;
    return {index, name: `H${index}`, start, end: start + WINDOWS.days * DAY - MINUTE, used: !WINDOWS.excluded.includes(index)};
  });
}

const valuesOf = xs => xs.filter(x => x === x);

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

// Every run the contract asks for on the fourteen windows, laid out in 15 slots (NaN where a window is excluded,
// below the coverage floor or refused), and the label. `market` is {BTC, LINK} series; `setting` and `costs` are
// the pinned fence's. The exact check runs only when `exactCheck` is true (tests on long synthetic markets may
// turn it off to save time; the command never does). Returns the record's body; `invalid` lists the INVALID causes
// this part of the run can find (too few valid windows, a failed exact check).
export function evaluate({market, setting, costs, resamples = RESAMPLES, exactCheck = true}) {
  const runs = {default: [], fee10: [], fee40: [], delay: [], sign: [], b: [], bFee10: [], bFee40: []};
  const perWindow = [], exact = {compared: 0, refusedByBoth: 0, maxRelativeDifference: 0, problems: []};
  const fee10 = {...costs, feeBps: COSTS.fee10.feeBps}, fee40 = {...costs, feeBps: COSTS.fee40.feeBps};
  const sign = {...setting, reversal: false};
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
    if (exactCheck) {
      const engine = runEngine(market, prepared, setting, costs);
      if (main.valid !== engine.valid || main.invalidReason !== engine.invalidReason)
        exact.problems.push(`${window.name}: the engine ${engine.valid ? 'ran' : `refused (${engine.invalidReason})`}, ` +
          `the fast simulator ${main.valid ? 'ran' : `refused (${main.invalidReason})`}`);
      else if (!main.valid) exact.refusedByBoth++;
      else {
        const difference = Math.abs(main.finalValue - engine.finalValue) /
          Math.max(Math.abs(main.finalValue), Math.abs(engine.finalValue), Number.MIN_VALUE);
        exact.compared++; exact.maxRelativeDifference = Math.max(exact.maxRelativeDifference, difference);
        if (!(difference <= EXACT_TOLERANCE)) exact.problems.push(`${window.name}: finalValue ${main.finalValue} (fast) against ${engine.finalValue} (engine)`);
        if (main.fills !== engine.fills) exact.problems.push(`${window.name}: fills ${main.fills} (fast) against ${engine.fills} (engine)`);
      }
    }
    if (!main.valid) { row.reason = main.invalidReason; perWindow.push(row); slot({...none, ...b}); continue; }
    const delay = simulate(market, prepared, setting, costs, {detail: true, delayed: true});
    const run = (s, c) => simulate(market, prepared, s, c).returnPct;
    const values = {default: main.returnPct, fee10: run(setting, fee10), fee40: run(setting, fee40), delay: delay.returnPct,
      sign: run(sign, costs), ...b};
    Object.assign(row, {valid: true, r: values.default, b: values.b, rFee10: values.fee10, rFee40: values.fee40,
      rDelay: values.delay, rSign: values.sign, fills: main.fills, fees: main.fees, maxDrawdownPct: main.maxDrawdownPct,
      exposure: main.exposure, delayFills: delay.fills, bFee10: values.bFee10, bFee40: values.bFee40});
    perWindow.push(row); slot(values);
  }

  const r = Float64Array.from(runs.default), test = confirmationP(r, {resamples, seed: SEED});
  const meanOf = key => mean(Float64Array.from(runs[key]));
  const {conditions, computedLabel, failedChecks} = labelOf({n: test.n, mean: test.mean, p: test.p, meanFee10: meanOf('fee10'),
    meanDelay: meanOf('delay')});
  const invalid = [];
  if (!conditions.enoughWindows) invalid.push(`fewer than ${MIN_VALID_WINDOWS} valid windows (${test.n})`);
  if (exact.problems.length) invalid.push(`the exact check failed: ${exact.problems.slice(0, 5).join('; ')}`);

  const b = Float64Array.from(runs.b), fit = buyAndHoldReading(r, b, {resamples, seed: SEED});
  const {reading, conditions: readingConditions} = readingOf(fit);

  const valid = valuesOf([...r]).sort((x, y) => y - x), total = valid.reduce((sum, x) => sum + x, 0);
  const bestTwo = valid.slice(0, 2).reduce((sum, x) => sum + x, 0);
  const comparison = confirmationP(b, {resamples, seed: SEED});
  return {perWindow, series: Object.fromEntries(Object.entries(runs).map(([key, xs]) => [key, xs.map(finiteOrNull)])),
    test, conditions, computedLabel, failedChecks, invalid,
    reading: {reading, conditions: readingConditions, n: fit.n, intercept: fit.intercept, slope: fit.slope,
      seIntercept: fit.seIntercept, seSlope: fit.seSlope, pFit: fit.pFit, pAdjusted: fit.adjusted.p, p: fit.p},
    means: {default: test.mean, fee10: meanOf('fee10'), fee40: meanOf('fee40'), delay: meanOf('delay'), sign: meanOf('sign'),
      b: comparison.mean, bFee10: meanOf('bFee10'), bFee40: meanOf('bFee40')},
    reported: {meanWithoutBestTwo: valid.length > 2 ? mean(Float64Array.from(valid.slice(2))) : NaN,
      shareOfGainFromBestTwo: total > 0 ? bestTwo / total : NaN,
      autocorrelation: [1, 2, 3, 4].map(lag => autocorrelationAt(r, lag)),
      signCheck: (({n, mean: m, p}) => ({n, mean: m, p}))(confirmationP(Float64Array.from(runs.sign), {resamples, seed: SEED})),
      comparison: {n: comparison.n, mean: comparison.mean, sd: comparison.sd, p: comparison.p}},
    exactCheck: exactCheck ? {tolerance: EXACT_TOLERANCE, ...exact} : null};
}

// ---------------------------------------------------------------------------------------------------------------
// The command: gates, the run, the record.

function git(root, ...args) {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}

// The gates that come before the held-out store is read. Returns what the run needs, or throws a refusal.
export function preflight({root = REPOSITORY, dataDir = join(root, HELDOUT.dir), now = Date.now()} = {}) {
  const at = file => join(root, file), problems = [];
  // The fetch comes before the run (Stage B step 1): a store that is not there yet, or a directory that is not a
  // held-out store, is refused here, before anything is started, so that a slip cannot spend the one run.
  if (resolve(dataDir) === resolve(root, EXPLORATION.dir)) problems.push(`${dataDir} is the exploration store, not the held-out store`);
  else try { if (!readManifest(dataDir, HELDOUT)) problems.push(`${dataDir} holds no held-out store yet: fetch with research/fetch-heldout.mjs first`); }
  catch (error) { problems.push(error.message); }
  const contractText = readFileSync(at(FILES.contract), 'utf8'), record = stageARecord(contractText);
  if (!record.filled) problems.push('the Stage A freeze record in the contract is not filled in (Specification S and Pinned settings hash)');
  const fence = pinnedFence(contractText);
  if (record.filled && fence.sha256 !== record.settingsHash)
    problems.push(`the JSON fence hashes to ${fence.sha256}, the Stage A record says ${record.settingsHash}`);
  problems.push(...settingProblems(fence.value, JSON.parse(readFileSync(at(FILES.exploration), 'utf8'))));
  let publication = null;
  try {
    publication = savedPublication(existsSync(at(FILES.results)) ? readFileSync(at(FILES.results), 'utf8') : '');
    if (!(now < publication.runBy)) problems.push(`the run-by time ${iso(publication.runBy)} has passed: the contract is NOT RUN; ` +
      `report it so in ${FILES.results} and docs/HOW_THIS_WAS_BUILT.md`);
  } catch (error) { problems.push(error.message); }
  if (record.filled) {
    try {
      const excluded = [FILES.contract, FILES.results, FILES.out].map(file => `:!${file}`);
      const changed = git(root, 'diff', '--name-only', record.S, '--', '.', ...excluded).trim();
      if (changed) problems.push(`tracked files differ from S (${record.S}): ${changed.split('\n').slice(0, 10).join(', ')}`);
      const untracked = git(root, 'ls-files', '--others', '--exclude-standard', '--', '.', `:!${FILES.out}`).trim();
      if (untracked) problems.push(`untracked files exist: ${untracked.split('\n').slice(0, 10).join(', ')}`);
    } catch (error) { problems.push(`git could not compare the checkout with S: ${error.stderr?.trim?.() || error.message}`); }
  }
  if (existsSync(at(join(FILES.out, 'result.json')))) problems.push(`${FILES.out}/result.json exists: the contract has been run; it is never run again`);
  const started = at(join(FILES.out, 'started.json'));
  if (problems.length) throw new Error(`heldout-run: refused before reading the held-out store; no run has happened:\n  - ${problems.join('\n  - ')}`);
  return {contractText, record, fence, publication, startedBefore: existsSync(started) ? JSON.parse(readFileSync(started, 'utf8')) : null};
}

// Every receipt of the store against the publication time: received after it, with an HTTP Date after it.
export function receiptsBefore(dir, publication) {
  const late = [];
  for (const asset of ASSETS) for (const month of rangeMonths(HELDOUT)) {
    const file = monthPaths(dir, asset, month).receipts;
    if (!existsSync(file)) continue;              // storeCompleteness reports a missing receipts file
    readFileSync(file, 'utf8').split('\n').filter(Boolean).forEach((line, i) => {
      let receipt = null;
      try { receipt = JSON.parse(line); } catch {}
      const dates = httpDates(receipt?.httpDate, receipt?.receivedAt);
      if (!(receipt?.receivedAt > publication && dates.length && dates.every(date => date > publication)))
        late.push(`${asset} ${month} receipt ${i + 1}`);
    });
  }
  return late;
}

// The whole command. Options are for tests: root (a repository checkout), dataDir, now.
export function runHeldout({root = REPOSITORY, dataDir = join(root, HELDOUT.dir), now = Date.now(), resamples = RESAMPLES} = {}) {
  const gate = preflight({root, dataDir, now}), at = file => join(root, file), out = at(FILES.out);
  const manifestHash = () => (existsSync(manifestPath(dataDir)) ? sha256Hex(readFileSync(manifestPath(dataDir))) : null);
  const startedAt = iso(now), manifestAtStart = manifestHash();
  mkdirSync(out, {recursive: true});
  const invalid = [];
  if (gate.startedBefore) invalid.push(`an earlier run started at ${gate.startedBefore.startedAt} and did not finish`);
  else writeFileSync(join(out, 'started.json'), JSON.stringify({startedAt, S: gate.record.S, manifestSha256: manifestAtStart}, null, 2) + '\n');

  let store = null, late = [], body = null, manifest = null;
  if (!invalid.length) {
    try { store = storeCompleteness(dataDir, HELDOUT); } catch (error) { store = {usable: false, problems: [{problem: error.message}]}; }
    if (!store.usable) invalid.push(`the store is incomplete: ${store.problems.slice(0, 5).map(p => p.problem).join('; ') || 'not labelled as fetched from the exchange'}`);
    else {
      late = receiptsBefore(dataDir, gate.publication.publication);
      if (late.length) invalid.push(`${late.length} receipt(s) not later than the publication time (${late.slice(0, 3).join(', ')})`);
    }
  }
  if (!invalid.length) {
    manifest = publicManifest(dataDir, HELDOUT);
    const market = Object.fromEntries(ASSETS.map(asset => [asset, loadSeries(dataDir, asset, {range: HELDOUT})]));
    body = evaluate({market, setting: gate.fence.value.setting, costs: gate.fence.value.costs, resamples});
    invalid.push(...body.invalid);
    if (manifestHash() !== manifestAtStart) invalid.push('the store\'s manifest changed while the run read it');
  }
  const label = invalid.length ? 'INVALID' : body.computedLabel;
  const result = {format: FORMAT, status: 'Simulated cash only. A held-out test of one setting, not evidence of future profit.',
    contract: FILES.contract, S: gate.record.S, settingsHash: gate.fence.sha256, setting: gate.fence.value.setting,
    costs: gate.fence.value.costs, publication: iso(gate.publication.publication), runBy: iso(gate.publication.runBy),
    startedAt, finishedAt: iso(Date.now()), node: process.version, store: {dir: HELDOUT.dir, manifestSha256: manifestAtStart, manifest},
    bar: BAR, minValidWindows: MIN_VALID_WINDOWS, resamples, seed: SEED, label, invalid,
    computedLabel: body?.computedLabel ?? null, ...(body ?? {})};
  delete result.invalid; result.invalidCauses = invalid;
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value), 2) + '\n');
  const head = readFileSync(at(FILES.results), 'utf8').split('\n').slice(0, 2).join('\n');
  writeFileSync(at(FILES.results), `${head}\n\n${reportText(result)}`);
  return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The written report.

const pct = x => (x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : `${x >= 0 ? '+' : ''}${x.toFixed(3)}%`);
const num = (x, digits = 4) => (x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : x.toFixed(digits));

export function reportText(result) {
  const lines = ['# Held-out results', '',
    `Written by \`node research/heldout-run.mjs\` together with \`research/heldout/result.json\`, from which every number ` +
    `below is taken. The rules are \`${FILES.contract}\` at S \`${result.S}\`. Simulated cash only: no orders, keys or wallets ` +
    'exist. Whatever the label, this is a test of one setting on fourteen windows with modeled costs, not a trading edge, ' +
    'not executable fills and not future profit.', '',
    `## Label: ${result.label}${result.computedLabel ? `; more than a share of buy-and-hold: ${result.reading.reading}` : ''}`, ''];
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
      `share of the total gain from the two best: ${result.reported.shareOfGainFromBestTwo === null || !Number.isFinite(result.reported.shareOfGainFromBestTwo) ? 'n/a' : `${(100 * result.reported.shareOfGainFromBestTwo).toFixed(1)}%`}.`,
      `- Sign check (${SIGN_CHECK_ID}, the same setting unreversed): mean ${pct(result.reported.signCheck.mean)}, p ${num(result.reported.signCheck.p)}.`,
      `- Comparison account (half BTC, half LINK, held): mean ${pct(result.reported.comparison.mean)}, p ${num(result.reported.comparison.p)} over ${result.reported.comparison.n} windows.`,
      `- Autocorrelation of r at lags 1 to 4: ${result.reported.autocorrelation.map(x => num(x, 2)).join(', ')}. Every p-value assumes independent windows.`,
      `- Exact check: ${result.exactCheck ? `${result.exactCheck.compared} windows compared, ${result.exactCheck.refusedByBoth} refused by both, largest relative difference ${result.exactCheck.maxRelativeDifference.toExponential(1)}, ${result.exactCheck.problems.length} problem(s)` : 'not run'}.`, '',
      '| Window | First minute | Shared minutes | r | b | feeBps 10 | feeBps 40 | delay | unreversed | fills |', '|---|---|---|---|---|---|---|---|---|---|',
      ...result.perWindow.map(w => (!w.used ? `| ${w.name} | ${w.start.slice(0, 10)} | excluded as already seen | | | | | | | |`
        : !w.valid ? `| ${w.name} | ${w.start.slice(0, 10)} | ${w.shared ?? 'n/a'} (${w.reason}) | | | | | | | |`
          : `| ${w.name} | ${w.start.slice(0, 10)} | ${w.shared} | ${pct(w.r)} | ${pct(w.b)} | ${pct(w.rFee10)} | ${pct(w.rFee40)} | ${pct(w.rDelay)} | ${pct(w.rSign)} | ${w.fills} |`)), '');
  }
  lines.push('## Record', '', `- S: \`${result.S}\`; pinned settings hash \`${result.settingsHash}\`.`,
    `- Publication time ${result.publication}; run by ${result.runBy}; started ${result.startedAt}; Node ${result.node}.`,
    `- Store manifest SHA-256 at the start: \`${result.store.manifestSha256 ?? 'none'}\`.`, '',
    'Stage B steps 3 and 4 remain: an independent recomputation of the label and the reading from `research/heldout/result.json`, ' +
    'and a commit of both files whatever they say, with the outcome added to `docs/HOW_THIS_WAS_BUILT.md`.', '');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Command line: no option changes the windows, the setting, the bar or the store's range.

const USAGE = 'usage: node research/heldout-run.mjs (from the repository root; it reads .heldout-data)';
let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) {
  try {
    const {values} = parseArgs({args: process.argv.slice(2), strict: true, allowPositionals: false,
      options: {help: {type: 'boolean'}}});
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
