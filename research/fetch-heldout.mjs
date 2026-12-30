#!/usr/bin/env node
// The held-out fetch of research/HELDOUT_CONTRACT.md ("Data"): Coinbase Exchange public one-minute candles for
// BTC-USD and LINK-USD, bucket starts from 2025-09-30T00:00:00Z up to, but not including, 2026-11-25T00:00:00Z,
// into the held-out store (.heldout-data, ignored by git). Public read-only market data: no orders, credentials,
// keys or wallets. node: built-ins only.
//
// The range is fixed in code (research/dataset.mjs HELDOUT) and this command has no option that changes it: no
// --from, no --to, no base URL. The work is research/fetch-candles.mjs fetchRange, the exploration's own fetcher,
// with the held-out range in place of the exploration range: the same requests, receipts, checks and resumable
// month-by-month store. The exploration store (.research-data) is refused as a directory, and the exploration's
// fetcher, loader and study keep refusing every bucket from 2025-09-30T00:00:00Z on.
//
// Run it only as Stage B step 1 of the contract, after S and F are published on main and the publication time is
// saved: every receipt must be later than that time, or the run command records INVALID. Retries (running this
// again) are allowed until the run command starts; it fetches only the months not yet complete.
import {realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {HELDOUT} from './heldout-dataset.mjs';
import {fetchRange, proxyHints} from './heldout-fetcher.mjs';

// The whole held-out range into `dir` (default .heldout-data). The options are the fetcher's own, less the range:
// assets, dir, pauseMs, maxAttempts, backoffMs, timeoutMs, and for tests baseUrl, fetchImpl and log. A from or to
// option is refused rather than ignored.
export function fetchHeldout(options = {}) {
  for (const key of ['from', 'to', 'range'])
    if (options?.[key] !== undefined) return Promise.reject(new Error(`fetchHeldout takes no ${key}: the held-out range is fixed; refused`));
  return fetchRange(HELDOUT, options);
}

const USAGE = 'usage: node research/fetch-heldout.mjs [--dir path] [--pause-ms n]';

async function main(argv, env) {
  const {values} = parseArgs({args: argv, strict: true, allowPositionals: false,
    options: {dir: {type: 'string'}, 'pause-ms': {type: 'string'}, help: {type: 'boolean'}}});
  if (values.help) { console.log(USAGE); return null; }
  const options = {};
  if (values.dir !== undefined) options.dir = values.dir;
  if (values['pause-ms'] !== undefined) {
    if (!/^\d+(\.\d+)?$/.test(values['pause-ms'])) throw new Error('--pause-ms must be a number of milliseconds');
    options.pauseMs = Number(values['pause-ms']);
  }
  proxyHints(env);
  return fetchHeldout(options);
}

let invoked = false;
try { invoked = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (invoked) {
  main(process.argv.slice(2), process.env).then(summary => {
    if (summary) console.log(JSON.stringify({ok: true, ...summary}, null, 2));
  }, error => {
    console.error(`fetch-heldout: ${error.message}`);
    if (error.code?.startsWith?.('ERR_PARSE_ARGS')) console.error(USAGE);
    console.log(JSON.stringify({ok: false, error: error.message}, null, 2));
    process.exitCode = 1;
  });
}
