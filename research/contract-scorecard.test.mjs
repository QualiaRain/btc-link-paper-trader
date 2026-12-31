import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contractScorecard } from './contract-scorecard.mjs';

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
