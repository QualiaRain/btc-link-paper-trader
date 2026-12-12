// More tests of the held-out gate (research/heldout-gate.mjs) and the commands of research/heldout-r.mjs, added
// after a review: the freeze commit ties the code to the rules, a test access cannot use this checkout, results on
// any branch stop a second run, an answer dated before notBefore is refused, a core.autocrlf clone passes, a
// symlinked parent is followed, `git clean` does not reopen the gate, a test access cannot use a linked worktree
// of this checkout (which shares its refs), and MODULES is the import graph of research/heldout-r.mjs plus the two
// rules files. Hermetic like research/heldout-r.test.mjs:
// synthetic data only, temporary git repositories with a bare local "origin", a clock the test gives, a stub
// exchange on a loopback port, and a guard that refuses and records any other host. The helpers below are copies of
// that file's (it is not changed).
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import net from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {HELDOUT_R, earlyReceipts, readManifest} from './dataset.mjs';
import {fetchCandles} from './fetch-candles.mjs';
import {MODULES, OUT, REFERENCE_ENGINE, RULES_FILE, RUN_AFTER, STARTED_REF, freezeGates, openHeldout, runOnceGates,
  testAccessGates} from './heldout-gate.mjs';
import {DATA_DIR, fetchCommand, runCommand} from './heldout-r.mjs';
import {DAY, MINUTE} from './windows.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const quiet = () => {};
const tmp = t => { const dir = mkdtempSync(join(tmpdir(), 'heldout-gate-')); t.after(() => rmSync(dir, {recursive: true, force: true})); return dir; };
const NOW = RUN_AFTER + DAY;

// The offline guard (as in research/heldout-r.test.mjs): in this process a fetch() or socket to a host that is not
// loopback is refused and recorded; the last test requires none. Child processes (git) may use local files only.
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const contacted = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!LOOPBACK_HOSTS.has(url.hostname.replace(/^\[|\]$/g, ''))) {
    contacted.push(`fetch ${url.origin}`);
    throw new Error(`offline test: a request to ${url.origin} was refused`);
  }
  return realFetch(input, init);
};
const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = first !== null && typeof first === 'object' ? first : {port: first, host: typeof args[1] === 'string' ? args[1] : undefined};
  if (options.path === undefined) {
    const host = String(options.host ?? 'localhost').replace(/^\[|\]$/g, '');
    if (!LOOPBACK_HOSTS.has(host)) {
      contacted.push(`socket ${host}:${options.port}`);
      process.nextTick(() => this.destroy(new Error(`offline test: a connection to ${host} was refused`)));
      return this;
    }
  }
  return realConnect.apply(this, args);
};
process.env.GIT_ALLOW_PROTOCOL = 'file';
const OUTPUTS_AT_START = Object.values(OUT).map(path => existsSync(join(ROOT, path)));
const STORE_AT_START = existsSync(join(ROOT, DATA_DIR));
const refAt = root => { try { execFileSync('git', ['rev-parse', '--verify', '--quiet', STARTED_REF], {cwd: root, stdio: 'ignore'}); return true; } catch { return false; } };
const REF_AT_START = refAt(ROOT);

// Temporary repositories (as in research/heldout-r.test.mjs): a copy of every file of MODULES with frozen rules,
// committed with a fixed date and pushed to a bare "origin" beside it.
const GIT_ENV = {...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid'};
const DATE = '2027-01-01T00:00:00Z';
const gitAt = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: {...GIT_ENV, GIT_AUTHOR_DATE: DATE, GIT_COMMITTER_DATE: DATE}});
const DRAFT_STATUS = /^> \*\*Status: DRAFT, not frozen, not run\.\*\*/m;
function fixtureRepo(t) {
  const base = tmp(t), origin = join(base, 'origin.git'), root = join(base, 'repo');
  gitAt(base, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
  gitAt(base, 'init', '--quiet', '--initial-branch=main', root);
  for (const file of MODULES) {
    mkdirSync(dirname(join(root, file)), {recursive: true});
    copyFileSync(join(ROOT, file), join(root, file));
  }
  const draft = readFileSync(join(ROOT, RULES_FILE), 'utf8');
  const frozen = draft.replace(DRAFT_STATUS, '> **Status: FROZEN (a test fixture, not an approval).**');
  assert.notEqual(frozen, draft, 'the rules file no longer starts with the draft status line this fixture replaces');
  writeFileSync(join(root, RULES_FILE), frozen);
  const git = (...args) => gitAt(root, ...args);
  git('add', '--', ...MODULES);
  git('commit', '--quiet', '-m', 'fixture: frozen rules and code');
  git('remote', 'add', 'origin', origin);
  git('push', '--quiet', 'origin', 'main');
  return {base, root, origin, git};
}
const outputs = root => Object.values(OUT).filter(path => existsSync(join(root, path)));
const appendLine = (root, file, line) => writeFileSync(join(root, file), readFileSync(join(root, file), 'utf8') + line);

// A stub exchange on a loopback port (as in research/heldout-r.test.mjs); its Date header follows `clock`.
async function stubExchange(t, {clock}) {
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1'), match = /^\/products\/(BTC|LINK)-USD\/candles$/.exec(url.pathname);
    const start = Date.parse(url.searchParams.get('start')), end = Date.parse(url.searchParams.get('end'));
    requests.push({asset: match?.[1], start, end});
    if (!match || !Number.isFinite(start) || !Number.isFinite(end)) { response.writeHead(404); response.end('[]'); return; }
    const rows = [];
    for (let t = end; t >= start; t -= MINUTE) {
      const m = t / MINUTE, close = (match[1] === 'BTC' ? 60000 : 15) * (1 + 0.004 * Math.sin(m / 37));
      rows.push([t / 1000, close * 0.999, close * 1.001, close, close, 1]);
    }
    response.writeHead(200, {'content-type': 'application/json', date: new Date(clock()).toUTCString()});
    response.end(JSON.stringify(rows));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return {baseUrl: `http://127.0.0.1:${server.address().port}/`, requests};
}

test('the code is tied to the freeze commit: a module changed on main after the freeze is refused', async t => {
  const {root, git} = fixtureRepo(t), freeze = git('rev-parse', 'HEAD').trim();
  // At the freeze commit: allowed, and the access and the run record name the freeze commit.
  assert.equal(openHeldout({purpose: 'fetch', root, now: NOW}).freezeCommit, freeze);
  // A later commit on main changes research/stats.mjs and is pushed; HOLDOUT_R.md is untouched.
  appendLine(root, 'research/stats.mjs', '\n// changed after the freeze\n');
  git('commit', '--quiet', '-am', 'stats changed after the freeze');
  git('push', '--quiet', 'origin', 'main');
  const changed = new RegExp(`changed since the freeze commit ${freeze.slice(0, 12)} \\(the newest commit that changed ` +
    'research/HOLDOUT_R\\.md\\): research/stats\\.mjs; the run uses the code frozen with the rules');
  for (const purpose of ['fetch', 'run']) assert.throws(() => openHeldout({purpose, root, now: NOW}), changed);
  await assert.rejects(runCommand({root, now: NOW, workers: 0, log: quiet}), changed);
  assert.deepEqual(outputs(root), []);
  assert.equal(refAt(root), false);
  // A change that is not a module (a note) does not matter; a new freeze (a commit that also changes the rules)
  // makes the new code the frozen code.
  appendLine(root, RULES_FILE, '\nRe-frozen with the changed stats (a fixture).\n');
  git('commit', '--quiet', '-am', 'a new freeze');
  writeFileSync(join(root, 'notes.txt'), 'a note\n');
  git('add', 'notes.txt');
  git('commit', '--quiet', '-m', 'a note');
  git('push', '--quiet', 'origin', 'main');
  const refreeze = git('rev-parse', 'HEAD~1').trim();
  assert.equal(openHeldout({purpose: 'run', root, now: NOW}).freezeCommit, refreeze);
  const record = await runCommand({root, now: NOW, workers: 0, log: quiet});
  assert.equal(record.label, 'INVALID');                    // no store
  assert.equal(record.rules.freezeCommit, refreeze);
  assert.equal(JSON.parse(readFileSync(join(root, OUT.started), 'utf8')).rules.freezeCommit, refreeze);
  // The pure check.
  assert.deepEqual(freezeGates({freezeCommit: freeze, changedSinceFreeze: []}), []);
  assert.match(freezeGates({freezeCommit: null}).join(), /no commit reachable from HEAD changed research\/HOLDOUT_R\.md/);
});

test('a test access cannot use this checkout: a given clock with the default root is refused, and nothing is written', async t => {
  // A frozen, clean copy on main whose own modules are imported, so that the copy is "this checkout" for them.
  const {root} = fixtureRepo(t);
  copyFileSync(join(ROOT, 'package.json'), join(root, 'package.json'));      // ES modules for engine.js; untracked
  const copy = await import(pathToFileURL(join(root, 'research/heldout-r.mjs')).href);
  const gate = await import(pathToFileURL(join(root, 'research/heldout-gate.mjs')).href);
  const inside = /^(fetch|run) refused: a test access \(a given root or clock\) cannot use .*, which lies inside this checkout: give a root outside it$/;
  const only = error => inside.test(error.message);           // the one reason: everything else holds
  await assert.rejects(copy.runCommand({now: NOW, workers: 0, log: quiet}), only);
  await assert.rejects(copy.fetchCommand({now: NOW, log: quiet}), only);
  assert.throws(() => gate.openHeldout({purpose: 'run', now: NOW}), only);
  assert.throws(() => gate.openHeldout({purpose: 'run', root, now: NOW}), only);
  // A root inside the copy (here its research/ directory) is refused too.
  assert.throws(() => gate.openHeldout({purpose: 'run', root: join(root, 'research'), now: NOW}), /a test access .* lies inside this checkout/);
  assert.deepEqual(outputs(root), []);
  assert.equal(refAt(root), false);
  assert.equal(existsSync(join(root, DATA_DIR)), false);
  // The same copy, opened from this checkout's gate as another repository, is allowed: only the root differs.
  assert.equal(openHeldout({purpose: 'run', root, now: NOW}).test, true);
  // The pure check.
  assert.deepEqual(testAccessGates({test: false, repository: ROOT, realRoot: ROOT}), []);
  assert.deepEqual(testAccessGates({test: true, repository: tmpdir(), realRoot: ROOT}), []);
  assert.equal(testAccessGates({test: true, repository: ROOT, realRoot: ROOT}).length, 1);
});

test('one look only across branches: results committed on a pushed branch, or on a local branch, refuse a second run', async t => {
  const {root, base, origin, git} = fixtureRepo(t);
  // Another full clone, made before the results exist: its gate's fetch must find them.
  const other = join(base, 'other');
  gitAt(base, 'clone', '--quiet', origin, other);
  // The run (INVALID: no store), its files committed on a branch "results" and pushed, as for a pull request.
  await runCommand({root, now: NOW, workers: 0, log: quiet});
  git('checkout', '--quiet', '-b', 'results');
  git('add', '--', ...Object.values(OUT));
  git('commit', '--quiet', '-m', 'the record, on a branch');
  git('push', '--quiet', 'origin', 'results');
  const elsewhere = /a run has started: commits on other branches \((.*)\) touch research\/results\/holdout-r\.json or research\/HOLDOUT_R_RESULTS\.md or research\/results\/holdout-r\.started\.json \([0-9a-f]{12}\); the test is never run again/;
  for (const purpose of ['fetch', 'run']) {
    let message = '';
    try { openHeldout({purpose, root: other, now: NOW}); } catch (error) { message = error.message; }
    assert.match(message, elsewhere);
    assert.equal(elsewhere.exec(message)[1], 'origin/results');
    assert.doesNotMatch(message, /reachable from HEAD or origin\/main/);
  }
  assert.deepEqual(outputs(other), []);
  // A third clone holding the results only on a local branch it has not pushed (origin's branch deleted).
  gitAt(other, 'push', '--quiet', 'origin', '--delete', 'results');
  const third = join(base, 'third');
  gitAt(base, 'clone', '--quiet', origin, third);
  gitAt(third, 'fetch', '--quiet', root, 'results:local-results');
  let message = '';
  try { openHeldout({purpose: 'run', root: third, now: NOW}); } catch (error) { message = error.message; }
  assert.equal(elsewhere.exec(message)?.[1], 'local-results');
  // The pure check.
  assert.deepEqual(runOnceGates({elsewhere: []}), []);
  assert.match(runOnceGates({elsewhere: [{commit: 'a'.repeat(40), branches: ['origin/x', 'y']}]}).join(), /other branches \(origin\/x, y\)/);
});

test('a local clock ahead of the exchange: an answer dated before notBefore is refused, and nothing is stored', async t => {
  const {root} = fixtureRepo(t), local = RUN_AFTER + 30 * 1000;
  // The local clock says 01:00:30; the exchange's Date says 00:59:00. The gate allows; the fetch refuses.
  const stub = await stubExchange(t, {clock: () => RUN_AFTER - 60 * 1000});
  const ahead = /the server dates its answer 2027-08-04T00:59:00\.000Z, before 2027-08-04T01:00:00\.000Z \(the later of the test's RUN_AFTER and the freeze\): this computer's clock is ahead\. Nothing of it was stored\. Correct the clock, wait until the exchange's time is past 2027-08-04T01:00:00\.000Z, and fetch again/;
  await assert.rejects(fetchCommand({root, now: local, log: quiet, baseUrl: stub.baseUrl, pauseMs: 0, clock: () => local}), ahead);
  const dir = join(root, DATA_DIR);
  assert.ok(stub.requests.length >= 1 && stub.requests.length <= 2);       // the first answer of each stream at most
  assert.equal(existsSync(join(dir, 'manifest.json')), false);
  assert.deepEqual(existsSync(dir) ? readdirSync(dir, {recursive: true}).filter(f => !f.endsWith('.tmp')) : [], []);
  // Not retried: one request per stream. Once the exchange's time is at notBefore, the same fetch stores the day
  // and none of its receipts is early.
  const access = openHeldout({purpose: 'fetch', root, now: local});
  const later = await stubExchange(t, {clock: () => RUN_AFTER});
  await fetchCandles({dir, range: HELDOUT_R, access, baseUrl: later.baseUrl, pauseMs: 0, log: quiet, assets: ['BTC'],
    from: '2025-09-30', to: '2025-10-01', clock: () => local, refuseEarlyAnswers: true});
  assert.equal(readManifest(dir, HELDOUT_R, access).assets.BTC.months['2025-09'].rows, 1440);
  assert.deepEqual(earlyReceipts(dir, HELDOUT_R, access.notBefore, access), []);
  await assert.rejects(fetchCandles({dir: tmp(t), range: HELDOUT_R, access, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet,
    assets: ['BTC'], from: '2025-10-01', to: '2025-10-02', refuseEarlyAnswers: 'yes'}), /refuseEarlyAnswers must be true or false/);
});

test('a core.autocrlf=true clone, clean by git status, is allowed; a real change in it is still refused', async t => {
  const {base, origin} = fixtureRepo(t), clone = join(base, 'crlf');
  gitAt(base, 'clone', '--quiet', '-c', 'core.autocrlf=true', origin, clone);
  assert.ok(readFileSync(join(clone, 'engine.js'), 'utf8').includes('\r\n'), 'the checkout should have CRLF line ends');
  assert.equal(gitAt(clone, 'status', '--short'), '');
  const access = openHeldout({purpose: 'fetch', root: clone, now: NOW});
  assert.equal(access.head, gitAt(clone, 'rev-parse', 'HEAD').trim());
  // The run records each module's SHA-256 as stored in git, the same as in an LF checkout.
  const record = await runCommand({root: clone, now: NOW, workers: 0, log: quiet});
  assert.equal(record.code.modules.find(m => m.file === 'engine.js').sha256, REFERENCE_ENGINE.sha256);
  assert.equal(record.rules.sha256, execFileSync('sha256sum', [], {input: gitAt(clone, 'show', `HEAD:${RULES_FILE}`)}).toString().split(' ')[0]);
  // Another clone with CRLF ends: a change, hidden from git diff by skip-worktree, is still refused.
  const second = join(base, 'crlf2');
  gitAt(base, 'clone', '--quiet', '-c', 'core.autocrlf=true', origin, second);
  gitAt(second, 'update-index', '--skip-worktree', 'research/stats.mjs');
  appendLine(second, 'research/stats.mjs', '// a hidden change\r\n');
  assert.throws(() => openHeldout({purpose: 'run', root: second, now: NOW}), /the bytes on disk are not the blob at HEAD: research\/stats\.mjs/);
});

test('a test access is refused a directory inside this checkout reached through a symlinked parent that does not exist yet', async t => {
  const {root} = fixtureRepo(t), access = openHeldout({purpose: 'fetch', root, now: NOW});
  const stub = await stubExchange(t, {clock: () => NOW}), link = join(tmp(t), 'link');
  symlinkSync(ROOT, link);
  const name = `.heldout-symlink-test-${process.pid}`;
  t.after(() => rmSync(join(ROOT, name), {recursive: true, force: true}));
  for (const dir of [join(link, DATA_DIR), join(link, name, 'deeper', 'store')]) {
    await assert.rejects(fetchCandles({range: HELDOUT_R, access, dir, baseUrl: stub.baseUrl, pauseMs: 0, log: quiet,
      assets: ['BTC'], from: '2025-09-30', to: '2025-10-01'}), /a test access .* cannot reach .*, which lies inside this checkout/);
    assert.throws(() => readManifest(dir, HELDOUT_R, access), /lies inside this checkout/);
  }
  assert.equal(stub.requests.length, 0);
  assert.equal(existsSync(join(ROOT, name)), false);
  assert.equal(existsSync(join(ROOT, DATA_DIR)), STORE_AT_START);
});

test('git clean after a run does not reopen the gate: the run writes refs/heldout/started first', async t => {
  const {root, git} = fixtureRepo(t);
  await runCommand({root, now: NOW, workers: 0, log: quiet});
  assert.equal(git('rev-parse', STARTED_REF).trim(), git('rev-parse', 'HEAD').trim());
  git('clean', '-fdxq');
  assert.deepEqual(outputs(root), []);
  assert.equal(git('status', '--short'), '');
  assert.throws(() => openHeldout({purpose: 'run', root, now: NOW}), /run refused: a run has started: refs\/heldout\/started exists; the test is never run again/);
  assert.throws(() => openHeldout({purpose: 'fetch', root, now: NOW}), /fetch refused: a run has started: refs\/heldout\/started exists/);
});

test('a test access cannot use a linked worktree of this checkout kept outside it: refs/heldout/started is shared', async t => {
  // A frozen, clean copy on main whose own modules are imported, so that the copy is "this checkout" for them, and a
  // linked worktree of it in a directory beside it (outside the copy), as this repository's scratch worktrees are.
  const {base, root, git} = fixtureRepo(t), wt = join(base, 'wt');
  copyFileSync(join(ROOT, 'package.json'), join(root, 'package.json'));      // ES modules for engine.js; untracked
  git('worktree', 'add', '--quiet', '--detach', wt);
  copyFileSync(join(ROOT, 'package.json'), join(wt, 'package.json'));
  const copy = await import(pathToFileURL(join(root, 'research/heldout-r.mjs')).href);
  const gate = await import(pathToFileURL(join(root, 'research/heldout-gate.mjs')).href);
  const shared = /^(fetch|run) refused: a test access \(a given root or clock\) cannot use .*, which shares this checkout's git directory \(.*\), so a run there would write this checkout's refs\/heldout\/started: give a root in a separate repository$/;
  const only = error => shared.test(error.message);           // the one reason: everything else holds
  await assert.rejects(copy.runCommand({root: wt, now: NOW, workers: 0, log: quiet}), only);
  await assert.rejects(copy.fetchCommand({root: wt, now: NOW, log: quiet}), only);
  assert.throws(() => gate.openHeldout({purpose: 'run', root: wt, now: NOW}), only);
  assert.equal(refAt(root), false);
  assert.equal(refAt(wt), false);
  assert.deepEqual(outputs(wt), []);
  // The other way round: the worktree's own modules, with the copy's main checkout as the test root.
  const fromWt = await import(pathToFileURL(join(wt, 'research/heldout-gate.mjs')).href);
  assert.throws(() => fromWt.openHeldout({purpose: 'run', root, now: NOW}), only);
  // The main checkout still opens (here as another repository of this checkout's gate): nothing was written to it.
  assert.equal(openHeldout({purpose: 'run', root, now: NOW}).test, true);
  // The pure check.
  assert.deepEqual(testAccessGates({test: true, repository: wt, realRoot: root, commonDir: '/a/.git', realCommonDir: '/b/.git'}), []);
  assert.equal(testAccessGates({test: true, repository: wt, realRoot: root, commonDir: '/a/.git', realCommonDir: '/a/.git'}).length, 1);
  assert.deepEqual(testAccessGates({test: false, repository: wt, realRoot: root, commonDir: '/a/.git', realCommonDir: '/a/.git'}), []);
});

test('MODULES is the import graph of research/heldout-r.mjs, plus research/PROTOCOL.md and research/HOLDOUT_R.md', () => {
  // As research/study.test.mjs checks the study's list: every .js or .mjs file that research/heldout-r.mjs reaches
  // through a relative `from '...'`, `import('...')` or `new URL('...')`, directly or not. The fixture copies above
  // catch a missing static import only; a file reached only by a dynamic import or a worker URL would get past them,
  // and then the gate would not check it and the run record would not hash it. This test fails until MODULES names it.
  const imported = new Set(['research/heldout-r.mjs']);
  for (const file of imported) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const [, specifier] of text.matchAll(/(?:from\s+|import\(|new URL\()'(\.{1,2}\/[^']+\.m?js)'/g)) imported.add(join(dirname(file), specifier));
  }
  assert.equal(new Set(MODULES).size, MODULES.length, 'no file is listed twice');
  assert.deepEqual([...MODULES].sort(), [...imported, 'research/PROTOCOL.md', RULES_FILE].sort(),
    'every file research/heldout-r.mjs imports, directly or not, and the two rules files are in MODULES, and nothing else');
});

test('last: no test in this file reached a host other than loopback, and nothing in this checkout changed', () => {
  assert.deepEqual(contacted, []);
  assert.deepEqual(Object.values(OUT).map(path => existsSync(join(ROOT, path))), OUTPUTS_AT_START);
  assert.equal(existsSync(join(ROOT, DATA_DIR)), STORE_AT_START);
  assert.equal(refAt(ROOT), REF_AT_START);
});
