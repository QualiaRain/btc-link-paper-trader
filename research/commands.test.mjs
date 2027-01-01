// Every research command must still run when its file is reached through a symbolic link. Each decides whether it
// was started as a command by comparing its own path with the one node was given. Compared without resolving links,
// seven of them did not recognise themselves when reached through a linked folder: they did nothing and exited 0,
// on bad input too. (A checkout under a linked folder is ordinary: on macOS /tmp is one.)
//
// Each case below stops at once, writes nothing in the repository and asks nothing of the network; the commands get
// a dead proxy all the same. research/fetch-candles.mjs is left out: it compares by real path already, and this
// file starts no command that could fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const RESEARCH = fileURLToPath(new URL('.', import.meta.url));
const ENV = {PATH: process.env.PATH, HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9',
  http_proxy: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', NODE_USE_ENV_PROXY: '1',
  NODE_OPTIONS: '--disable-warning=UNDICI-EHPA'};

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'commands-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return dir;
}
const run = (cwd, file, args) => {
  const {status, stdout, stderr} = spawnSync(process.execPath, [file, ...args], {cwd, env: ENV, encoding: 'utf8', timeout: 60000});
  return {status, stdout, stderr};
};

// [file under research/, arguments, exit code, what stderr says]. Every one of these is refused before any work.
const REFUSED = [
  ['contract-scorecard.mjs', [], 1, /^Usage: node research\/contract-scorecard\.mjs <snapshot\.json>\n$/],
  ['calibration.mjs', ['--no-such-option'], 1, /^Unknown option --no-such-option\. Usage: node research\/calibration\.mjs /],
  ['zero-volume-rows.mjs', ['--no-such-option'], 2, /^usage: node research\/zero-volume-rows\.mjs /],
  ['study.mjs', ['--no-such-option'], 1, /^Unknown or incomplete argument: --no-such-option\nUsage: node research\/study\.mjs /],
  ['diagnostics/run.mjs', ['--no-such-option'], 1, /Error: Unknown or incomplete option: --no-such-option\n/],
  ['diagnostics/stress-crosscheck.mjs', ['--no-such-option'], 1, /Error: Unknown or incomplete option: --no-such-option\n/],
  ['diagnostics/cross-venue.mjs', ['--offline', '--no-such-option', 'x'], 1, /Error: Unknown or incomplete option: --no-such-option\n/],
];

for (const [file, args, status, says] of REFUSED) {
  test(`research/${file} runs when reached through a symbolic link, as it does directly`, t => {
    const dir = scratch(t);
    symlinkSync(RESEARCH, join(dir, 'linked'), 'dir');
    const direct = run(dir, join(RESEARCH, file), args), linked = run(dir, join(dir, 'linked', file), args);
    assert.equal(direct.status, status);
    assert.match(direct.stderr, says);
    assert.deepEqual(linked, direct);
  });
}

// The other direction: a file that is only imported must not run its command, also when the path node was started
// with cannot be resolved at all.
for (const file of ['contract-scorecard.mjs', 'calibration.mjs', 'zero-volume-rows.mjs', 'diagnostics/run.mjs', 'diagnostics/stress-crosscheck.mjs',
  'diagnostics/cross-venue.mjs', 'diagnostics/render.mjs']) {
  test(`research/${file} does not run its command when it is only imported`, t => {
    const code = `process.argv[1] = '/no/such/file'; await import(${JSON.stringify(join(RESEARCH, file))}); console.log('imported');`;
    const {status, stdout, stderr} = spawnSync(process.execPath, ['--input-type=module', '-e', code], {cwd: scratch(t), env: ENV, encoding: 'utf8', timeout: 60000});
    assert.deepEqual({status, stdout, stderr}, {status: 0, stdout: 'imported\n', stderr: ''});
  });
}

test('research/contract-scorecard.mjs prints its scorecard when reached through a symbolic link', t => {
  const dir = scratch(t), decision = {ticker: 'SYNTHETIC-1', issued: 1000, closes: 2000, model: 'synthetic-rule', call: 'yes', trade: true, price: 6000, fee: 100};
  symlinkSync(RESEARCH, join(dir, 'linked'), 'dir');
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify([{ticker: 'SYNTHETIC-1', issued: 1000, closes: 2000, decision, outcome: 'yes',
    settled: 2200, receipt: {outcome: 'yes', settled: 2200}}]));
  const direct = run(dir, join(RESEARCH, 'contract-scorecard.mjs'), ['snapshot.json']);
  const linked = run(dir, join(dir, 'linked', 'contract-scorecard.mjs'), ['snapshot.json']);
  assert.deepEqual([direct.status, direct.stderr], [0, '']);
  assert.equal(JSON.parse(direct.stdout).winningTrades, 1);
  assert.deepEqual(linked, direct);
});

// The report renderer takes no argument and writes research/DIAGNOSTICS.md, so it runs on a copy of this folder.
test('research/diagnostics/render.mjs writes the report when reached through a symbolic link', t => {
  const dir = scratch(t), copy = join(dir, 'copy', 'research'), report = join(copy, 'DIAGNOSTICS.md');
  cpSync(RESEARCH, copy, {recursive: true});
  symlinkSync(copy, join(dir, 'linked'), 'dir');
  for (const file of [join(copy, 'diagnostics', 'render.mjs'), join(dir, 'linked', 'diagnostics', 'render.mjs')]) {
    rmSync(report);
    assert.deepEqual(run(dir, file, []), {status: 0, stdout: 'wrote research/DIAGNOSTICS.md\n', stderr: ''});
    assert.equal(readFileSync(report, 'utf8'), readFileSync(join(RESEARCH, 'DIAGNOSTICS.md'), 'utf8'));
  }
});
