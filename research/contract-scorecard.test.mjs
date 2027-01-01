import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contractScorecard } from './contract-scorecard.mjs';
import { mulberry32 } from './synthetic.mjs';

function row(ticker, { call = 'yes', trade = true, outcome = 'yes',
  model = 'synthetic-rule', price = 6000, fee = 100 } = {}) {
  const issued = 1000, closes = 2000, settled = outcome === null ? null : 2200;
  return { ticker, issued, closes, decision: JSON.stringify({
    ticker, issued, closes, call, trade, model, price, fee,
  }), outcome, settled, receipt: outcome === null ? null : JSON.stringify({ outcome, settled }) };
}

test('separates accuracy, executed paper trades, skip, pending and fees', () => {
  const result = contractScorecard({ rows: [
    row('one'),
    row('two', { call: 'no', outcome: 'yes', price: 3000, fee: 150 }),
    row('three', { call: 'no', outcome: 'no', trade: false }),
    row('four', { outcome: null, price: 7000, fee: 200 }),
  ] });
  assert.equal(result.forecasts, 4);
  assert.equal(result.settledForecasts, 3);
  assert.equal(result.correctForecasts, 2);
  assert.equal(result.accuracy, 2 / 3);
  assert.equal(result.settledSimulatedTrades, 2);
  assert.equal(result.pendingSimulatedTrades, 1);
  assert.equal(result.skippedForecasts, 1);
  assert.equal(result.losingTrades, 1);
  assert.equal(result.winningTrades, 1);
  assert.equal(result.entryCostUsd, 0.9);
  assert.equal(result.feeUsd, 0.025);
  assert.equal(result.payoutUsd, 1);
  assert.equal(result.realizedNetUsd, 0.075);
  assert.equal(result.pendingCostUsd, 0.72);
});

test('NO-side winning contract pays a dollar and models are kept separate', () => {
  const result = contractScorecard([
    row('one', { call: 'no', outcome: 'no', model: 'other', price: 5000 }),
    row('two', { outcome: null }),
  ]);
  assert.equal(result.realizedNetUsd, 0.49);
  assert.equal(result.byModel[0].model, 'other');
  assert.equal(result.byModel[0].winningTrades, 1);
  assert.equal(result.byModel[1].accuracy, null);
  assert.equal(result.byModel[1].realizedNetUsd, 0);
  assert.equal(result.byModel[1].returnOnSettledCost, null);
});

test('accepts an empty snapshot without inventing rates', () => {
  const result = contractScorecard([]);
  assert.equal(result.forecasts, 0);
  assert.equal(result.accuracy, null);
  assert.equal(result.returnOnSettledCost, null);
  assert.deepEqual(result.byModel, []);
});

test('rejects duplicates, incomplete exports, inconsistent settlement and invalid amounts', () => {
  const normal = row('one');
  assert.throws(() => contractScorecard([normal, normal]), /Duplicate/);
  assert.throws(() => contractScorecard({ rows: [normal], has_more: true }), /Incomplete/);
  assert.throws(() => contractScorecard({ rows: [normal], model_projection: { next_offset: 1 } }), /Incomplete/);
  assert.throws(() => contractScorecard([{ ...normal, receipt: '{"outcome":"no","settled":2200}' }]), /receipt/);
  assert.throws(() => contractScorecard([{ ...normal, settled: 1900 }]), /settlement/);
  assert.throws(() => contractScorecard([row('one', { price: 10001 })]), /amount|price/);
  assert.throws(() => contractScorecard([row('one', { fee: -1 })]), /amount|price/);
  assert.throws(() => contractScorecard([{ ...normal, issued: 1001 }]), /times/);
  assert.throws(() => contractScorecard([{ ...normal, outcome: null }]), /pending/);
});

// ---------------------------------------------------------------------------------------------------------------
// Added on 2026-12-31 after an independent review of the module. Its four tests above left most of its checks and
// most of its arithmetic unpinned: 53 of 88 one-line changes to the module passed them. The tests below pin every
// output field, every refusal with its own message, the command line, and what `accuracy` can and cannot show.

const DEAD_PROXY = { PATH: process.env.PATH, HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9',
  https_proxy: 'http://127.0.0.1:9', http_proxy: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost',
  no_proxy: '127.0.0.1,localhost', NODE_USE_ENV_PROXY: '1', NODE_OPTIONS: '--disable-warning=UNDICI-EHPA' };
const COMMAND = fileURLToPath(new URL('./contract-scorecard.mjs', import.meta.url));

// Two models; a win, a loss, a right and a wrong skipped call, a pending trade and a pending skipped call.
const mixed = () => [
  row('a-win', { model: 'a' }),
  row('a-loss', { model: 'a', call: 'no', outcome: 'yes', price: 3000, fee: 150 }),
  row('a-skip-right', { model: 'a', call: 'no', outcome: 'no', trade: false, price: 4000, fee: 0 }),
  row('a-pending-trade', { model: 'a', outcome: null, price: 7000, fee: 200 }),
  row('b-skip-wrong', { model: 'b', call: 'yes', outcome: 'no', trade: false, price: 5500, fee: 50 }),
  row('b-pending-skip', { model: 'b', outcome: null, trade: false, price: 2000, fee: 10 }),
  row('b-win', { model: 'b', call: 'no', outcome: 'no', price: 2500, fee: 0 }),
];
const MIXED = {
  schema: 'paper-trail-contract-scorecard/v1', simulation: true, market: 'binary-contract', settlement: 'recorded-receipt',
  forecasts: 7, settledForecasts: 5, pendingForecasts: 2, correctForecasts: 3, accuracy: 3 / 5, skippedForecasts: 3,
  settledSimulatedTrades: 3, pendingSimulatedTrades: 1, winningTrades: 2, losingTrades: 1,
  tradeWinRate: 2 / 3, breakEvenWinRate: 11750 / 30000,
  entryCostUsd: 1.15, feeUsd: 0.025, payoutUsd: 2, realizedNetUsd: 0.825, returnOnSettledCost: 8250 / 11750, pendingCostUsd: 0.72,
  byModel: [
    { model: 'a', forecasts: 4, settledForecasts: 3, pendingForecasts: 1, correctForecasts: 2, accuracy: 2 / 3, skippedForecasts: 1,
      settledSimulatedTrades: 2, pendingSimulatedTrades: 1, winningTrades: 1, losingTrades: 1,
      tradeWinRate: 1 / 2, breakEvenWinRate: 9250 / 20000,
      entryCostUsd: 0.9, feeUsd: 0.025, payoutUsd: 1, realizedNetUsd: 0.075, returnOnSettledCost: 750 / 9250, pendingCostUsd: 0.72 },
    { model: 'b', forecasts: 3, settledForecasts: 2, pendingForecasts: 1, correctForecasts: 1, accuracy: 1 / 2, skippedForecasts: 2,
      settledSimulatedTrades: 1, pendingSimulatedTrades: 0, winningTrades: 1, losingTrades: 0,
      tradeWinRate: 1, breakEvenWinRate: 2500 / 10000,
      entryCostUsd: 0.25, feeUsd: 0, payoutUsd: 1, realizedNetUsd: 0.75, returnOnSettledCost: 3, pendingCostUsd: 0 },
  ],
};

test('every field of the scorecard for one mixed snapshot, worked by hand', () => {
  assert.deepEqual(contractScorecard(mixed()), MIXED);
  // The same rows in any order, as an export object, and with decisions and receipts given as objects, not strings.
  assert.deepEqual(contractScorecard({ rows: mixed().reverse(), has_more: false, model_projection: { truncated: false, next_offset: null } }), MIXED);
  const objects = mixed().map(r => ({ ...r, decision: JSON.parse(r.decision), receipt: r.receipt === null ? null : JSON.parse(r.receipt) }));
  assert.deepEqual(contractScorecard(objects), MIXED);
  // A win pays one dollar, so the realized net is the gap between the two rates times the settled trades.
  for (const part of [MIXED, ...MIXED.byModel])
    assert.ok(Math.abs((part.tradeWinRate - part.breakEvenWinRate) * part.settledSimulatedTrades - part.realizedNetUsd) < 1e-12);
});

test('the limits of what is accepted: zero and one dollar, a cost above the payout, settlement at the close', () => {
  const free = contractScorecard([row('one', { price: 0, fee: 0 })]);
  assert.deepEqual([free.realizedNetUsd, free.returnOnSettledCost, free.breakEvenWinRate], [1, null, 0]);
  const feeOnly = contractScorecard([row('one', { price: 0, fee: 100 })]);     // the cost is the fee alone
  assert.deepEqual([feeOnly.realizedNetUsd, feeOnly.returnOnSettledCost, feeOnly.breakEvenWinRate], [0.99, 99, 0.01]);
  const feeLost = contractScorecard([row('one', { call: 'no', outcome: 'yes', price: 0, fee: 100 })]);
  assert.deepEqual([feeLost.realizedNetUsd, feeLost.returnOnSettledCost], [-0.01, -1]);
  const dear = contractScorecard([row('one', { price: 10000, fee: 10000 })]);   // two dollars paid for a one-dollar payout
  assert.deepEqual([dear.realizedNetUsd, dear.returnOnSettledCost, dear.breakEvenWinRate], [-1, -0.5, 2]);
  const atClose = { ...row('one'), settled: 2000, receipt: JSON.stringify({ outcome: 'yes', settled: 2000 }) };
  assert.equal(contractScorecard([atClose]).settledForecasts, 1);
  assert.deepEqual([contractScorecard([]).tradeWinRate, contractScorecard([]).breakEvenWinRate], [null, null]);
});

test('every refusal, each with its own message', () => {
  const good = row('one'), decision = patch => ({ ...good, decision: JSON.stringify({ ...JSON.parse(good.decision), ...patch }) });
  // The same change to the row and to its decision, so that the two agree and only the rule itself can refuse it.
  const both = patch => ({ ...decision(patch), ...patch });
  const without = (object, key) => { const copy = { ...object }; delete copy[key]; return copy; };
  const list = ['one'], sharedList = { ...good, ticker: list, decision: { ...JSON.parse(good.decision), ticker: list } };
  const cases = [
    ['Row 1: invalid row', [null], ['text'], [5]],
    ['Invalid JSON in Row 1 decision', [{ ...good, decision: '{' }]],
    ['Expected object in Row 1 decision', [{ ...good, decision: '[]' }], [{ ...good, decision: 'null' }], [{ ...good, decision: 5 }], [without(good, 'decision')]],
    ['Row 1: inconsistent ticker', [both({ ticker: '' })], [both({ ticker: 5 })], [sharedList], [{ ...good, ticker: 'other' }], [decision({ ticker: 'other' })]],
    ['Row 1: inconsistent times', [both({ issued: 0 })], [both({ issued: -5 })], [both({ issued: 0.5 })], [both({ issued: '1000' })],
      [both({ issued: 2000 })], [both({ issued: 3000 })], [both({ closes: 2000.5 })], [both({ closes: '2000' })], [both({ closes: 2 ** 53 })],
      [{ ...good, issued: 1001 }], [decision({ issued: 999 })], [decision({ closes: 2001 })]],
    ['Row 1: invalid forecast', [decision({ model: '' })], [decision({ model: '  ' })], [decision({ model: 7 })], [decision({ call: 'YES' })],
      [decision({ call: true })], [decision({ call: ' yes' })], [decision({ trade: 'false' })], [decision({ trade: 1 })], [decision({ trade: null })]],
    ['Row 1: invalid price or fee units', [decision({ price: '6000' })], [decision({ price: 60.5 })], [decision({ price: null })], [decision({ price: -1 })],
      [decision({ price: 10001 })], [decision({ price: NaN })], [decision({ fee: '100' })], [decision({ fee: 0.5 })], [decision({ fee: null })],
      [decision({ fee: -1 })], [decision({ fee: 10001 })]],
    ['Row 1: pending row has settlement evidence', [{ ...good, outcome: null, receipt: null }], [{ ...good, outcome: null, settled: null }],
      [without({ ...good, outcome: null, receipt: null }, 'settled')], [without({ ...good, outcome: null, settled: null }, 'receipt')]],
    ['Row 1: invalid settlement', [without(good, 'outcome')], [{ ...good, outcome: 'YES' }], [{ ...good, outcome: true }], [{ ...good, settled: null }],
      [{ ...good, settled: 1999 }], [{ ...good, settled: 2200.5 }], [{ ...good, settled: '2200' }]],
    ['Invalid JSON in Row 1 receipt', [{ ...good, receipt: '{' }]],
    ['Expected object in Row 1 receipt', [{ ...good, receipt: null }], [{ ...good, receipt: '[]' }], [without(good, 'receipt')]],
    ['Row 1: inconsistent settlement receipt', [{ ...good, receipt: '{"outcome":"no","settled":2200}' }], [{ ...good, receipt: '{"outcome":"yes","settled":2201}' }],
      [{ ...good, receipt: '{"outcome":"yes"}' }], [{ ...good, receipt: '{}' }]],
    ['Row 2: invalid forecast', [good, { ...row('two'), decision: JSON.stringify({ ...JSON.parse(row('two').decision), call: 'maybe' }) }]],
    ['Expected an array of forecast rows', {}, null, 'rows', { rows: 'text' }, { rows: {} }],
    ['Incomplete or truncated export', { rows: [good], has_more: true }, { rows: [good], model_projection: { truncated: true } },
      { rows: [good], model_projection: { next_offset: 0 } }, { rows: [good], model_projection: { next_offset: 25 } },
      { rows: [good], has_more: 1 }, { rows: [good], has_more: 'true' }, { rows: [good], model_projection: { truncated: 1 } },
      { rows: [good], model_projection: { truncated: 'yes' } }],
    // One row per contract: a second forecast of the same contract is refused, also from another model.
    ['Duplicate contract ticker', [good, good], [good, row('one', { model: 'other' })]],
  ];
  let checked = 0;
  for (const [message, ...inputs] of cases)
    for (const input of inputs) {
      assert.throws(() => contractScorecard(input), { name: 'Error', message }, `${message}: ${JSON.stringify(input)}`);
      checked++;
    }
  assert.equal(checked, 80);
});

test('the command line: one line on stderr and exit 1 for anything wrong, the scorecard and exit 0 otherwise', t => {
  const dir = mkdtempSync(join(tmpdir(), 'scorecard-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [COMMAND, ...args], { cwd: dir, env: DEAD_PROXY, encoding: 'utf8', timeout: 60000 });
    return { status, stdout, stderr };
  };
  const usage = { status: 1, stdout: '', stderr: 'Usage: node research/contract-scorecard.mjs <snapshot.json>\n' };
  assert.deepEqual(run(), usage);
  assert.deepEqual(run('one.json', 'two.json'), usage);
  const missing = run('missing.json');
  assert.deepEqual([missing.status, missing.stdout], [1, '']);
  assert.match(missing.stderr, /^ENOENT: no such file or directory, open '.*missing\.json'\n$/);
  // Invalid JSON: one fixed line. Node's own message would quote the file, which is a private snapshot.
  writeFileSync(join(dir, 'broken.json'), '[\n1,\n2,\nxyz PRIVATE\n]');
  assert.deepEqual(run('broken.json'), { status: 1, stdout: '', stderr: 'The snapshot is not valid JSON\n' });
  // A bad row after good ones: nothing is printed, so no partial scorecard can be read.
  writeFileSync(join(dir, 'bad-row.json'), JSON.stringify([...mixed(), { ...row('late'), outcome: 'maybe' }]));
  assert.deepEqual(run('bad-row.json'), { status: 1, stdout: '', stderr: 'Row 8: invalid settlement\n' });
  writeFileSync(join(dir, 'mixed.json'), JSON.stringify({ rows: mixed() }));
  assert.deepEqual(run('mixed.json'), { status: 0, stdout: `${JSON.stringify(MIXED, null, 2)}\n`, stderr: '' });
});

// The control. Contracts are not priced at even odds, so `accuracy` has no fixed level that means "no skill".
// Synthetic contracts, twenty seeds of 3,000 each; `price` is the price of the called side.
//   No skill: the called side costs 51 to 95 cents and wins with exactly the probability its price implies.
//   A real advantage: the called side costs 5 to 49 cents and wins five points more often than its price implies;
//   one cent of fee per contract.
function draws({ low, high, advantage, fee, count = 20, contracts = 3000 }) {
  return Array.from({ length: count }, (_, seed) => {
    const next = mulberry32(20261231 + seed), rows = [];
    for (let i = 0; i < contracts; i++) {
      const price = low + Math.floor(next() * (high - low + 1));
      rows.push(row(`synthetic-${i}`, { outcome: next() < price / 10000 + advantage ? 'yes' : 'no', price, fee }));
    }
    const card = contractScorecard(rows);
    return { accuracy: card.accuracy, gap: card.tradeWinRate - card.breakEvenWinRate, net: card.realizedNetUsd };
  });
}
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

test('control: accuracy ranks a forecaster with no skill above one with a real advantage; the two win rates do not', () => {
  const noSkill = draws({ low: 5100, high: 9500, advantage: 0, fee: 0 });
  const advantage = draws({ low: 500, high: 4900, advantage: 0.05, fee: 100 });
  for (const { accuracy, gap } of noSkill) {
    assert.ok(accuracy > 0.70 && accuracy < 0.76, `no skill, accuracy ${accuracy}`);
    assert.ok(Math.abs(gap) < 0.03, `no skill, win rate less break-even ${gap}`);
  }
  for (const { accuracy, gap, net } of advantage) {
    assert.ok(accuracy > 0.29 && accuracy < 0.35, `advantage, accuracy ${accuracy}`);
    assert.ok(gap > 0.02 && gap < 0.065, `advantage, win rate less break-even ${gap}`);
    assert.ok(net > 0, `advantage, net ${net}`);
  }
  // The figures the README quotes: the two mean accuracies, and that before fees no skill shows a profit about half
  // the time (200 draws of 1,000 contracts).
  assert.deepEqual([mean(noSkill.map(d => d.accuracy)).toFixed(2), mean(advantage.map(d => d.accuracy)).toFixed(2)], ['0.73', '0.32']);
  const many = draws({ low: 5100, high: 9500, advantage: 0, fee: 0, count: 200, contracts: 1000 });
  const profitable = many.filter(d => d.net > 0).length / many.length;
  assert.ok(profitable > 0.42 && profitable < 0.58, `no skill, share of draws with a profit ${profitable}`);
});
