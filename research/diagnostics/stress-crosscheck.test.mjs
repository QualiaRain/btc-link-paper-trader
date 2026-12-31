// research/diagnostics/stress-crosscheck.mjs compares PR #18's stress output with research/results/diagnostics.json.
// These tests build an output of PR #18's shape from the committed diagnostics, so they need neither PR #18's files nor
// market data. Nothing is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crossCheck, ourFigures, stressCheckMatches, FORMAT} from './stress-crosscheck.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const DIAG = read('../results/diagnostics.json');
const RECORD = read('../results/stress-crosscheck.json');

// An output with the fields of PR #18's research/heldout-r-stress-values.mjs, filled from the committed diagnostics.
function stressLike(d) {
  const conf = d.baseline.default.confirmation, tc = d.trades.confirmation;
  const s = x => ({n: x.n, mean: x.mean, p: x.p, fills: x.fills});
  return {
    base: s(conf),
    delay: {oneFrame: s(d.latency.delay1Close.confirmation), nextOpen: s(d.latency.delay1Open.confirmation),
      twoFrames: s(d.latency.delay2Close.confirmation)},
    halfSpread: [3, 10, 20, 30, 40].map(bps => ({bps, ...s(d.halfSpread.find(x => x.halfSpreadBps === bps).confirmation)})),
    rangeLinked: s(d.rangeLinked.confirmation),
    fixedFee: [40, 90].map(bps => ({bps, ...s(d.fees.fixedTradeSet.find(x => x.feeBps === bps).confirmation)})),
    fixedFeeBreakEvenBps: d.fees.breakEven.sameFrame.confirmation.feeBps,
    ruleFee: [40, 50, 60, 70, 80, 90].map(bps => ({bps, ...s(d.fees.protocol.find(x => x.feeBps === bps).confirmation)})),
    roundTrips: {count: tc.summary.trades, byAsset: {BTC: tc.summary.byAsset.BTC.trades, LINK: tc.summary.byAsset.LINK.trades},
      netPct: tc.summary.netPct, maxGapToWindowReturn: d.trades.checks.tradeSumVsReturnMaxDiff.confirmation},
    topTrades: {netPct: tc.summary.top.pnlPct, shareOfNet: tc.summary.top.share},
    episodes: {count: tc.episodes.count, positive: tc.episodes.positive,
      deep: {count: tc.episodes.deep.count, netPct: tc.episodes.deep.pnlPct, shareOfNet: tc.episodes.deep.share}},
    perWindow: conf.perWindow.map(w => ({index: w.index, r: w.r, fills: w.fills})),
  };
}

test('the same figures compare equal bit for bit, and one changed figure is named with its difference', () => {
  const same = crossCheck(stressLike(DIAG), DIAG);
  assert.deepEqual([same.compared, same.same, same.largestDifference], [same.pairs.length, same.pairs.length, 0]);
  const changed = stressLike(DIAG);
  changed.fixedFeeBreakEvenBps += 1e-10;
  const result = crossCheck(changed, DIAG);
  assert.equal(result.same, result.compared - 1);
  assert.deepEqual(result.pairs.filter(x => !x.same).map(x => x.name), ['fixedFeeBreakEvenBps']);
  assert.equal(result.largestDifference, Math.abs(changed.fixedFeeBreakEvenBps - DIAG.fees.breakEven.sameFrame.confirmation.feeBps));
});

test('the committed comparison covers the figures the code compares, and still matches diagnostics.json', () => {
  assert.equal(RECORD.format, FORMAT);
  assert.deepEqual(RECORD.pairs.map(x => x.name), crossCheck(stressLike(DIAG), DIAG).pairs.map(x => x.name));
  const ours = ourFigures(DIAG);
  for (const x of RECORD.pairs) {
    assert.ok(Object.is(x.ours, ours.get(x.name)), x.name);
    assert.equal(x.same, Object.is(x.theirs, x.ours), x.name);
  }
  assert.ok(stressCheckMatches(DIAG, RECORD));
  assert.match(RECORD.source.commit, /^[0-9a-f]{40}$/);
  assert.equal(RECORD.source.pullRequest, 18);
});

test('a comparison stops matching once one of its numbers changes in diagnostics.json', () => {
  const copy = JSON.parse(JSON.stringify(DIAG));
  copy.trades.confirmation.episodes.count += 1;
  assert.equal(stressCheckMatches(copy, RECORD), false);
  assert.equal(stressCheckMatches(DIAG, {...RECORD, format: 'another format'}), false);
  assert.equal(stressCheckMatches(DIAG, null), false);
});
