// The gate of the held-out test of setting R-h5-l10-b160-s0 (research/HOLDOUT_R.md, Procedure). One function,
// openHeldout, decides whether the held-out range may be fetched or run. research/heldout-r.mjs calls it before a
// fetch or a run, and research/dataset.mjs and research/fetch-candles.mjs refuse the HELDOUT_R range unless they are
// handed the access object it returns. Nothing else issues one. node: built-ins only, and nothing from research/, so
// that research/dataset.mjs can import this file.
//
// openHeldout({purpose, root, now}) refuses, listing every reason, unless all of these hold:
//   1. the clock is at or after RUN_AFTER;
//   2. research/HOLDOUT_R.md says "Status: FROZEN" in its status line;
//   3. every file of MODULES (research/PROTOCOL.md among them) is tracked, unchanged against HEAD by `git diff`, not
//      marked assume-unchanged or skip-worktree, and its bytes on disk have the SHA-256 of its blob at HEAD (a
//      change git hides shows here);
//   4. engine.js is the engine at commit 6f6b693 (REFERENCE_ENGINE, the protocol's reference);
//   5. no run has started: no output file of OUT exists in the working tree, and no commit reachable from HEAD or
//      from origin/main touches one (one look only, for a fetch as for a run, in any full clone). A shallow clone
//      is refused: its history stops early, so it cannot show a run that was committed and then deleted;
//   6. after `git fetch origin main`: HEAD is origin/main or an ancestor of it, and research/HOLDOUT_R.md at HEAD is
//      the same blob as on origin/main. "Status: FROZEN" is a line anyone can write; this ties it to main.
// Checks 1 and 2 need no git and checks 3 to 5 only the local repository (5 for HEAD's history); check 6, and check 5
// for origin/main's history, reach the remote and run only when 1 to 5 hold, so a refusal today never touches the
// network.
//
// The access object records the purpose, the repository, the clock, HEAD, the freeze time and notBefore: the later of
// RUN_AFTER and the freeze time, which is the committer time of the newest commit reachable from HEAD that changed
// research/HOLDOUT_R.md. A held-out receipt received before notBefore is refused: the fetcher does not reuse a month
// that holds one, and a run that finds one is INVALID (research/dataset.mjs earlyReceipts).
//
// What this is not: a security boundary. `root` and `now` can be given from code, so that tests can run against a
// temporary repository and a chosen clock. An access issued that way is marked `test`: the fetcher then refuses any
// host but a loopback one, and the library refuses any directory inside this checkout. The gate stops accidents,
// such as a test, a slip or a script reaching the exchange early; it cannot stop someone set on looking early.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, realpathSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const RULES_FILE = 'research/HOLDOUT_R.md';
// An hour after the last candle of window 23 closes (research/heldout-r.mjs checks that this is HELDOUT_R.to plus
// 60 minutes; research/dataset.mjs is not imported here, so the value is written out).
export const RUN_AFTER = Date.parse('2027-08-04T01:00:00Z');
// What a run writes. Any of them in the working tree or in the history means a run has started.
export const OUT = Object.freeze({record: 'research/results/holdout-r.json', report: 'research/HOLDOUT_R_RESULTS.md',
  started: 'research/results/holdout-r.started.json'});
// Every file whose content decides the result, this gate included, and research/PROTOCOL.md, which HOLDOUT_R.md
// builds on. All must be committed and unmodified before a fetch or a run; a run records the SHA-256 of each.
export const MODULES = Object.freeze(['research/heldout-r.mjs', 'research/heldout-gate.mjs', 'research/dataset.mjs',
  'research/fetch-candles.mjs', 'research/study.mjs', 'research/study-worker.mjs', 'research/report.mjs',
  'research/stats.mjs', 'research/fastsim.mjs', 'research/engine-run.mjs', 'research/windows.mjs',
  'research/settings.mjs', 'research/holdthrough-oracle.mjs', 'engine.js', 'report-card.js', 'research/PROTOCOL.md',
  RULES_FILE]);
// "The reference is the unmodified engine at commit 6f6b693": the SHA-256 of `git show 6f6b693:engine.js`. The same
// value as research/study.mjs REFERENCE_ENGINE (research/heldout-r.test.mjs checks that they are equal; study.mjs
// imports research/dataset.mjs, which imports this file, so the value is written out here).
export const REFERENCE_ENGINE = Object.freeze({commit: '6f6b693',
  sha256: 'aaed70f6e241435c50108927fa625be6f7dc439cfb0bf4006bdabdabf050ea05'});
export const MAIN = Object.freeze({remote: 'origin', branch: 'main', ref: 'refs/remotes/origin/main'});
export const PURPOSES = Object.freeze(['fetch', 'run']);

const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);
const sha256Hex = bytes => createHash('sha256').update(bytes).digest('hex');
const firstLine = error => String(error?.stderr || error?.message || error).trim().split('\n')[0];
const list = (items, count = 5) => items.slice(0, count).join(', ') + (items.length > count ? ` and ${items.length - count} more` : '');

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

// Files git would not show as changed, and the engine against its reference.
export function localGates({flagged = [], differsFromHead = [], engineSha256}) {
  const problems = [];
  if (flagged.length) problems.push(`marked assume-unchanged or skip-worktree, so git does not compare them: ${flagged.join(', ')}`);
  if (differsFromHead.length) problems.push(`the bytes on disk are not the blob at HEAD: ${differsFromHead.join(', ')}`);
  if (engineSha256 !== REFERENCE_ENGINE.sha256)
    problems.push(`engine.js is not the engine at commit ${REFERENCE_ENGINE.commit}, the protocol's reference ` +
      `(SHA-256 ${engineSha256 ?? 'unreadable'}, expected ${REFERENCE_ENGINE.sha256})`);
  return problems;
}

// One look only: an output file in the working tree, or a commit that touches one. A shallow repository cannot
// answer the second question, so it is refused.
export function runOnceGates({startedFiles = [], startedCommits = [], shallow = false}) {
  const problems = [];
  if (shallow)
    problems.push('the repository is a shallow clone, so its history cannot show whether a run has started: ' +
      'fetch the whole history first (git fetch --unshallow)');
  if (startedFiles.length) problems.push(`a run has started: ${startedFiles.join(', ')} exists; the test is never run again`);
  if (startedCommits.length)
    problems.push(`a run has started: commits reachable from HEAD or ${MAIN.remote}/${MAIN.branch} touch ` +
      `${Object.values(OUT).join(' or ')} (${list(startedCommits.map(c => c.slice(0, 12)))}); the test is never run again`);
  return problems;
}

// HEAD against the fetched origin/main.
export function mainGates({head, main, headOnMain, rulesAtHead, rulesOnMain, fetchError}) {
  if (fetchError) return [`could not fetch ${MAIN.branch} from ${MAIN.remote} (${fetchError}), so HEAD cannot be checked against it`];
  const problems = [];
  if (!headOnMain)
    problems.push(`HEAD (${head}) is not ${MAIN.remote}/${MAIN.branch} (${main}) or an ancestor of it: run from the frozen commit on main`);
  if (!rulesAtHead || rulesAtHead !== rulesOnMain)
    problems.push(`${RULES_FILE} at HEAD (blob ${rulesAtHead ?? 'missing'}) is not the one on ${MAIN.remote}/${MAIN.branch} ` +
      `(blob ${rulesOnMain ?? 'missing'})`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the facts from a repository.

function gitIn(root) {
  return (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26});
}

// Which of `files` are not committed, or differ from HEAD by `git diff`: [] when every one is committed and
// unmodified. With no git, every file counts as not committed. (A file marked assume-unchanged or skip-worktree is
// not seen by `git diff`; localFacts below catches it.)
export function uncommittedFiles(files = MODULES, cwd = REPOSITORY) {
  try {
    const git = gitIn(cwd);
    const tracked = new Set(git('ls-files', '-z', '--', ...files).split('\0').filter(Boolean));
    const changed = new Set(git('diff', '--name-only', '-z', 'HEAD', '--', ...files).split('\0').filter(Boolean));
    return files.filter(file => !tracked.has(file) || changed.has(file));
  } catch { return [...files]; }
}

// The SHA-256 of each file's blob at HEAD (null when HEAD has none), by one `git cat-file --batch`.
function headBlobHashes(root, files) {
  const out = execFileSync('git', ['cat-file', '--batch'], {cwd: root, input: files.map(f => `HEAD:${f}\n`).join(''),
    stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28});
  const hashes = new Map();
  let at = 0;
  for (const file of files) {
    const end = out.indexOf(0x0a, at), header = out.subarray(at, end).toString('utf8');
    at = end + 1;
    const match = /^[0-9a-f]+ blob (\d+)$/.exec(header);
    if (!match) { hashes.set(file, null); continue; }
    const size = Number(match[1]);
    hashes.set(file, sha256Hex(out.subarray(at, at + size)));
    at += size + 1;
  }
  return hashes;
}

// What checks 2 to 5 need, from the working tree and the local repository only.
export function localFacts(root = REPOSITORY) {
  const at = file => join(root, file);
  const facts = {rulesText: existsSync(at(RULES_FILE)) ? readFileSync(at(RULES_FILE), 'utf8') : '',
    uncommitted: uncommittedFiles(MODULES, root), flagged: [], differsFromHead: [], engineSha256: null,
    startedFiles: Object.values(OUT).filter(file => existsSync(at(file))), startedCommits: [], shallow: false, head: null,
    freezeTime: NaN, gitError: null};
  try { facts.engineSha256 = sha256Hex(readFileSync(at('engine.js'))); } catch { /* reported as unreadable */ }
  try {
    const git = gitIn(root);
    facts.head = git('rev-parse', '--verify', 'HEAD^{commit}').trim();
    const shallow = git('rev-parse', '--is-shallow-repository').trim();
    if (shallow !== 'true' && shallow !== 'false') throw new Error(`git rev-parse --is-shallow-repository said ${JSON.stringify(shallow)}`);
    facts.shallow = shallow === 'true';
    // `git ls-files -v`: a lower-case tag is assume-unchanged, S is skip-worktree.
    facts.flagged = git('ls-files', '-v', '-z', '--', ...MODULES).split('\0').filter(Boolean)
      .filter(entry => /^([a-z]|S) /.test(entry)).map(entry => entry.slice(2));
    const blobs = headBlobHashes(root, MODULES);
    facts.differsFromHead = MODULES.filter(file => {
      let bytes;
      try { bytes = readFileSync(at(file)); } catch { return true; }
      return blobs.get(file) !== sha256Hex(bytes);
    });
    facts.startedCommits = git('log', '--format=%H', 'HEAD', '--', ...Object.values(OUT)).split('\n').filter(Boolean);
    const seconds = Number(git('log', '-1', '--format=%ct', 'HEAD', '--', RULES_FILE).trim());
    facts.freezeTime = seconds > 0 ? seconds * 1000 : NaN;
  } catch (error) { facts.gitError = firstLine(error); }
  return facts;
}

// Check 6's facts, and check 5's for origin/main: fetch origin's main into refs/remotes/origin/main, then compare HEAD
// and the rules with it, and list the commits on it that touch an output file.
export function mainFacts(root = REPOSITORY) {
  const git = gitIn(root);
  try { git('fetch', '--quiet', '--no-tags', MAIN.remote, `+refs/heads/${MAIN.branch}:${MAIN.ref}`); }
  catch (error) { return {fetchError: firstLine(error)}; }
  try {
    const facts = {fetchError: null, head: git('rev-parse', '--verify', 'HEAD^{commit}').trim(),
      main: git('rev-parse', '--verify', `${MAIN.ref}^{commit}`).trim()};
    try { git('merge-base', '--is-ancestor', 'HEAD', MAIN.ref); facts.headOnMain = true; } catch { facts.headOnMain = false; }
    const blob = rev => { try { return git('rev-parse', '--verify', `${rev}:${RULES_FILE}`).trim(); } catch { return null; } };
    facts.rulesAtHead = blob('HEAD');
    facts.rulesOnMain = blob(MAIN.ref);
    facts.startedCommits = git('log', '--format=%H', MAIN.ref, '--', ...Object.values(OUT)).split('\n').filter(Boolean);
    return facts;
  } catch (error) { return {fetchError: firstLine(error)}; }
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
  const refuse = problems => { throw new Error(`${purpose} refused: ${problems.join('; ')}`); };
  const local = localFacts(repository);
  const problems = [...gates({now: clock, rulesText: local.rulesText, uncommitted: local.uncommitted})];
  if (local.gitError) problems.push(`git cannot read the repository (${local.gitError})`);
  problems.push(...localGates(local), ...runOnceGates(local));
  if (problems.length) refuse(problems);
  const main = mainFacts(repository);
  problems.push(...mainGates(main));
  if (!main.fetchError) problems.push(...runOnceGates({startedCommits: main.startedCommits}));
  if (main.head && main.head !== local.head) problems.push('HEAD moved while the gate was reading it');
  if (problems.length) refuse(problems);
  const access = Object.freeze({purpose, root: repository, now: clock, head: local.head, freezeTime: local.freezeTime,
    notBefore: Math.max(RUN_AFTER, Number.isFinite(local.freezeTime) ? local.freezeTime : RUN_AFTER),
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
