// The gate of the held-out test of setting R-h5-l10-b160-s0 (research/HOLDOUT_R.md, Procedure). One function,
// openHeldout, decides whether the held-out range may be fetched or run. research/heldout-r.mjs calls it before a
// fetch or a run, and research/dataset.mjs and research/fetch-candles.mjs refuse the HELDOUT_R range unless they are
// handed the access object it returns. Nothing else issues one. node: built-ins only, and nothing from research/, so
// that research/dataset.mjs can import this file.
//
// openHeldout({purpose, root, now}) refuses, listing every reason, unless all of these hold:
//   1. the clock is at or after RUN_AFTER;
//   2. research/HOLDOUT_R.md says "Status: FROZEN" in its status line;
//   3. every file of MODULES is tracked and unchanged against HEAD by `git diff`.
//
// What this is not: a security boundary. `root` and `now` can be given from code, so that tests can run against a
// temporary repository and a chosen clock. An access issued that way is marked `test`: the fetcher then refuses any
// host but a loopback one, and the library refuses any directory inside this checkout. The gate stops accidents,
// such as a test, a slip or a script reaching the exchange early; it cannot stop someone set on looking early.
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, realpathSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const RULES_FILE = 'research/HOLDOUT_R.md';
// An hour after the last candle of window 23 closes (research/heldout-r.mjs checks that this is HELDOUT_R.to plus
// 60 minutes; research/dataset.mjs is not imported here, so the value is written out).
export const RUN_AFTER = Date.parse('2027-08-04T01:00:00Z');
// What a run writes.
export const OUT = Object.freeze({record: 'research/results/holdout-r.json', report: 'research/HOLDOUT_R_RESULTS.md',
  started: 'research/results/holdout-r.started.json'});
// Every file whose content decides the result, this gate included. All must be committed and unmodified before a
// fetch or a run; a run records the SHA-256 of each.
export const MODULES = Object.freeze(['research/heldout-r.mjs', 'research/heldout-gate.mjs', 'research/dataset.mjs',
  'research/fetch-candles.mjs', 'research/study.mjs', 'research/study-worker.mjs', 'research/report.mjs',
  'research/stats.mjs', 'research/fastsim.mjs', 'research/engine-run.mjs', 'research/windows.mjs',
  'research/settings.mjs', 'research/holdthrough-oracle.mjs', 'engine.js', 'report-card.js', RULES_FILE]);
export const PURPOSES = Object.freeze(['fetch', 'run']);

const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);
const firstLine = error => String(error?.stderr || error?.message || error).trim().split('\n')[0];

// ---------------------------------------------------------------------------------------------------------------
// Pure checks: each takes facts a caller has read and returns the reasons to refuse, [] when there is none.

// "Status: FROZEN" in the status line, the first line that starts "> **Status:".
export function rulesFrozen(text) {
  const line = String(text).split('\n').find(l => l.startsWith('> **Status:'));
  return Boolean(line) && /^> \*\*Status: FROZEN\b/.test(line);
}

// The first three gates: the clock, the status line, and files that are not committed or differ from HEAD.
export function gates({now, rulesText, uncommitted}) {
  const problems = [];
  if (!(Number.isFinite(now) && now >= RUN_AFTER))
    problems.push(`too early: the test's data is complete from ${iso(RUN_AFTER)}, and it is ${iso(now) ?? 'an unknown time'}`);
  if (!rulesFrozen(rulesText)) problems.push(`${RULES_FILE} is not frozen (its status line does not say "Status: FROZEN")`);
  if (uncommitted.length) problems.push(`not committed or modified: ${uncommitted.join(', ')}`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the facts from a repository.

function gitIn(root) {
  return (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26});
}

// Which of `files` are not committed, or differ from HEAD by `git diff`: [] when every one is committed and
// unmodified. With no git, every file counts as not committed.
export function uncommittedFiles(files = MODULES, cwd = REPOSITORY) {
  try {
    const git = gitIn(cwd);
    const tracked = new Set(git('ls-files', '-z', '--', ...files).split('\0').filter(Boolean));
    const changed = new Set(git('diff', '--name-only', '-z', 'HEAD', '--', ...files).split('\0').filter(Boolean));
    return files.filter(file => !tracked.has(file) || changed.has(file));
  } catch { return [...files]; }
}

// What the gates need, from the working tree and the local repository.
export function localFacts(root = REPOSITORY) {
  const at = file => join(root, file);
  const facts = {rulesText: existsSync(at(RULES_FILE)) ? readFileSync(at(RULES_FILE), 'utf8') : '',
    uncommitted: uncommittedFiles(MODULES, root), head: null, gitError: null};
  try { facts.head = gitIn(root)('rev-parse', '--verify', 'HEAD^{commit}').trim(); }
  catch (error) { facts.gitError = firstLine(error); }
  return facts;
}

// ---------------------------------------------------------------------------------------------------------------
// The one gate, and the access it issues.

const issued = new WeakSet();
const canonical = path => { try { return realpathSync(path); } catch { return resolve(path); } };
const inside = (path, directory) => path === directory || path.startsWith(directory.endsWith(sep) ? directory : directory + sep);

// Refuses with every reason, or returns a frozen access object that research/dataset.mjs and
// research/fetch-candles.mjs accept for HELDOUT_R. `purpose` is 'fetch' or 'run'. `root` and `now` are for tests
// (see the header): leave them out for the real fetch and run.
export function openHeldout({purpose, root, now} = {}) {
  if (!PURPOSES.includes(purpose)) throw new Error(`openHeldout: purpose must be one of ${PURPOSES.join(', ')}`);
  const realRoot = canonical(REPOSITORY), repository = root === undefined ? realRoot : canonical(root);
  const clock = now === undefined ? Date.now() : now;
  const local = localFacts(repository);
  const problems = [...gates({now: clock, rulesText: local.rulesText, uncommitted: local.uncommitted})];
  if (local.gitError) problems.push(`git cannot read the repository (${local.gitError})`);
  if (problems.length) throw new Error(`${purpose} refused: ${problems.join('; ')}`);
  const access = Object.freeze({purpose, root: repository, now: clock, head: local.head,
    test: repository !== realRoot || now !== undefined});
  issued.add(access);
  return access;
}

// What research/dataset.mjs and research/fetch-candles.mjs ask before they touch a held-out store: that `access` is
// one openHeldout issued in this process, and, for a test access, that `dir` lies outside this checkout. Throws.
export function checkHeldoutAccess(access, dir) {
  if (!issued.has(access))
    throw new Error('the held-out range (HELDOUT_R) is refused without the access that openHeldout in ' +
      'research/heldout-gate.mjs issues once every gate of research/HOLDOUT_R.md holds; there is no override');
  if (access.test && dir !== undefined && inside(canonical(String(dir)), canonical(REPOSITORY)))
    throw new Error(`a test access (another repository or a given clock) cannot reach ${dir}, which lies inside this checkout`);
  return access;
}
