// research/diagnostics/run.mjs hashes every module that runs into diagnostics.json (MODULES). This checks that the
// list is the import graph of run.mjs, as research/study.test.mjs checks the study's list. If a module that run.mjs
// reaches starts importing another one (for example research/dataset.mjs importing a new research module), this test
// fails until MODULES names it. Reads source files only; no market data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MODULES} from './run.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('MODULES in research/diagnostics/run.mjs is the import graph of run.mjs, every file once', () => {
  const imported = new Set(['research/diagnostics/run.mjs']);
  for (const file of imported) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const [, specifier] of text.matchAll(/(?:from\s+|import\(|new URL\()'(\.{1,2}\/[^']+\.m?js)'/g)) imported.add(join(dirname(file), specifier));
  }
  assert.equal(new Set(MODULES).size, MODULES.length, 'no file is listed twice');
  assert.deepEqual([...MODULES].sort(), [...imported].sort(), 'every file run.mjs imports, directly or not, is hashed, and nothing else');
});
