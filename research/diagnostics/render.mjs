// research/DIAGNOSTICS.md from research/results/diagnostics.json (research/diagnostics/run.mjs) and, when it exists
// for the same trade set, research/results/cross-venue.json (research/diagnostics/cross-venue.mjs). When
// research/results/stress-crosscheck.json (research/diagnostics/stress-crosscheck.mjs) still matches diagnostics.json,
// the held-out section also states its comparison with PR #18's stress output.
// renderDiagnostics() is a pure function of the records: every number it prints is read from them, and
// research/diagnostics/render.test.mjs checks that the committed report is what the committed records render to.
//
//   node research/diagnostics/render.mjs     rewrites research/DIAGNOSTICS.md from the committed records
//
// Wording rules: diagnostics on data already seen, not evidence of skill, cannot change the label; every section
// carries an evidence grade (Measured, Inferred, Self-reported); the label is printed only with its buy-and-hold
// reading beside it. Simulated cash only. Nothing here trades, fetches or reads market data.
import {existsSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {stressCheckMatches} from './stress-crosscheck.mjs';

export const TITLE = 'Diagnostics of R-h5-l10-b160-s0 after the exploration run';
export const SECTIONS = Object.freeze(['What this is', 'Reproduction', 'Summary',
  'The held-out test of this setting (stopped by J on 2026-12-30)', '1. Baseline', '2. Delay', '3. The unreversed rule',
  '4. Half-spread at fills', '5. Fees', '6. Decision-grid phase', '7. Leaving windows out', '8. Zero-volume rows',
  '9. Trades: assets and concentration', '10. Episodes', '11. Cross-venue: Binance closes', 'Conventions',
  'Code and data']);

// The cross-venue record belongs to these diagnostics only when it was made from the same confirmation trades.
export function crossVenueMatches(diagnostics, cross) {
  return Boolean(cross && diagnostics?.trades?.confirmationTradeSetSha256 &&
    cross.tradeSetSha256 === diagnostics.trades.confirmationTradeSetSha256);
}

const pct = (x, d = 3) => {
  if (x === null || x === undefined) return 'n/a';
  const text = x.toFixed(d);
  return Number(text) === 0 ? `${(0).toFixed(d)}%` : `${x > 0 ? '+' : ''}${text}%`;
};
const pv = p => (p === null || p === undefined ? 'n/a' : p.toFixed(4));
const bps = x => x.toFixed(1);
const share = x => `${Math.round(100 * x)}%`;
const num = n => n.toLocaleString('en-US');
const size = (x, d = 3) => `${Math.abs(x).toFixed(d)}%`;
const pts = (x, d = 2) => `${x > 0 ? '+' : ''}${x.toFixed(d)}`;
const list = xs => (xs.length ? xs.join(', ') : 'none');
const words = xs => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const row = cells => `| ${cells.join(' | ')} |`;
const table = (head, rows, align) => [row(head), row(head.map((_, i) => (align?.[i] === 'l' ? '---' : '--:'))), ...rows.map(row)];
const grade = text => `*Evidence: ${text}.*`;
// A summary heading says "survives" when the mean is above zero and p is below this. A reading, not a protocol rule.
export const HOLDS_P = 0.05;
// The summary says "concentrated" when the best trades make this share of the net or more. A reading, not a rule.
export const CONCENTRATED_SHARE = 0.5;
const span = set => `${set.perWindow[0].index} to ${set.perWindow.at(-1).index}`;
const sci = x => (x === 0 ? '0' : x.toExponential(1));
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
// Plain names for the figures research/diagnostics/stress-crosscheck.mjs compares, and why a known one can differ in
// its last digits (read from the two scripts' code).
const STRESS_FIGURES = {
  fixedFeeBreakEvenBps: {label: 'the fee per fill at which the mean reaches zero',
    reason: 'the two bisections use different brackets and step counts, so they stop at different points'},
  'episodes.deep.shareOfNet': {label: 'the deep episodes\' share of the net',
    reason: 'the net under that share is summed by episode here and by trade in PR #18\'s script'},
};

// The held-out section's line on PR #18's stress implementation: its comparison with this record when the committed
// research/results/stress-crosscheck.json still matches diagnostics.json, and otherwise only that none is included.
function stressLine(st) {
  const intro = 'PR #18, a proposal to harden the test, was closed without merging on 2026-12-31. Its files are not on ' +
    '`main`. It held a second stress implementation: `research/fastsim-stress.mjs`, run by ' +
    '`research/heldout-r-stress-values.mjs`.';
  if (!st) return `${intro} No comparison of it with this record is included here.`;
  const differ = st.pairs.filter(x => !x.same), known = differ.map(x => STRESS_FIGURES[x.name]);
  return `${intro} On ${st.date} its committed output at commit ${st.source.commit.slice(0, 7)} was compared with this ` +
    'record, figure by figure (Measured: `research/results/stress-crosscheck.json`, made by ' +
    '`research/diagnostics/stress-crosscheck.mjs`).' +
    (st.source.rerunEqualsFile === true ? ' Rerun at that commit, its script gave that output byte for byte.' : '') +
    (st.source.storeManifestSha256Same === true
      ? ' That output and this record were made from the same candle store (the same manifest SHA-256).' : '') +
    ` Of the ${st.compared} figures both compute for the confirmation windows, ${st.same} are equal bit for bit.` +
    (differ.length
      ? ` The other ${differ.length === 1 ? 'one differs' : `${COUNT_WORDS[differ.length] ?? differ.length} differ`} by at ` +
        `most ${sci(st.largestDifference)}, each in its own unit: ` +
        `${words(differ.map((x, k) => known[k]?.label ?? `\`${x.name}\``))}.` +
        (known.some(Boolean) ? ` Why, read from the code (Inferred): ${known.filter(Boolean).map(x => x.reason).join('; ')}.` : '')
      : '');
}

export function renderDiagnostics(d, cross = null, stress = null) {
  const c = crossVenueMatches(d, cross) ? cross : null;
  const st = stressCheckMatches(d, stress) ? stress : null;
  const s = d.nominee.setting, base = d.baseline.default, conf = base.confirmation, des = base.design;
  const lat = d.latency, fees = d.fees, even = fees.breakEven, ph = d.phases.byPhase, lo = d.leaveOut, zv = d.zeroVolume;
  const tc = d.trades.confirmation, td = d.trades.design, rep = d.reproduction, par = d.parameters;
  const half = h => d.halfSpread.find(x => x.halfSpreadBps === h);
  const pfee = f => fees.protocol.find(x => x.feeBps === f), xfee = f => fees.fixedTradeSet.find(x => x.feeBps === f);
  const noTrades = fees.protocol.filter(x => x.confirmation.fills === 0 && x.design.fills === 0).map(x => x.feeBps);
  const tradingFees = fees.protocol.filter(x => x.confirmation.fills > 0).map(x => x.feeBps);
  const out = [];
  const add = (...lines) => out.push(...lines);

  add(`# ${TITLE}`, '',
    'Generated by `research/diagnostics/run.mjs` from `research/results/diagnostics.json`; the cross-venue section ' +
    'comes from `research/results/cross-venue.json` (`research/diagnostics/cross-venue.mjs`), and the comparison with ' +
    'the stress output of PR #18 (closed, not merged) from `research/results/stress-crosscheck.json` ' +
    '(`research/diagnostics/stress-crosscheck.mjs`). ' +
    'Do not edit by hand. Rerun the scripts, or `node research/diagnostics/render.mjs` to rebuild this file from the ' +
    'records.', '');

  add('## What this is', '',
    '- These are diagnostics on exploration data that was already seen. They were run after the study\'s one look at ' +
    'the confirmation windows.',
    '- They are not evidence of skill. They cannot change the record\'s label. The record keeps its label: ' +
    `**${rep.labelWithReading}** (\`research/results/exploration.json\`).`,
    `- One setting: ${d.nominee.id}, the reversed trend rule with a ${s.horizonMs / 60000}-minute horizon, a lookback ` +
    `of ${s.lookback} observations, a ${s.bufferBps} bps buffer and no stop. Design windows ${span(des)}, confirmation ` +
    `windows ${span(conf)}. Simulated cash only.`,
    '- Evidence grades. **Measured**: computed by these scripts from the exploration store (Coinbase one-minute ' +
    `candles, ${d.data.firstBucketStart.BTC.slice(0, 7)} to ${d.data.lastBucketStart.BTC.slice(0, 7)}) or, in section 11, ` +
    'from the named Binance files. **Inferred**: a reading of measured ' +
    'numbers. **Self-reported**: taken from another document, not measured here.',
    '- "Mean" is the mean return per window, in percent. "p" is the study\'s confirmation p-value. Section ' +
    '"Conventions" says how both are computed.', '');

  add('## Reproduction', '', grade('Measured'), '',
    `Before any diagnostic, the run reran the nominee with \`research/fastsim.mjs\` and compared it with the committed ` +
    `record. It compared ${rep.windowsCompared} windows (${rep.design} design, ${rep.confirmation} confirmation)` +
    `${rep.refusedForSetting.length ? `; window ${list(rep.refusedForSetting.map(x => x.index))} is refused for ` +
      `${words([...new Set(rep.refusedForSetting.map(x => x.reason))])} here and in the record` : ''}. ` +
    `It compared r and fills on every window, and b, rFee10 and rFee40 on the confirmation windows. ` +
    `${rep.exact ? 'All are equal' : 'They differ'}: the largest difference is ${rep.maxAbsDiff}.`, '',
    `The store's candle files have the record's SHA-256 in ${rep.candles.monthsCompared - rep.candles.monthsDiffering} ` +
    `of ${rep.candles.monthsCompared} asset-months. ` +
    (rep.sameManifest ? 'Its manifest file is the record\'s.'
      : 'Its manifest file has another SHA-256 than the record\'s; that file also holds fetch times and receipt hashes, ' +
        'which are not candles.'), '');

  // ---- Summary
  // The venues are compared only when every trade has a Binance price. With one missing, the Binance summaries leave
  // out that trade's whole window and its points while the Coinbase ones keep them: two different samples.
  const incomplete = Boolean(c && c.status === 'ran' && c.missingTrades > 0);
  const deepShare = tc.episodes.deep.share, ex = c && c.status === 'ran' && !incomplete ? c : null;
  // The headings are read from the numbers (HOLDS below), not fixed strings, so other numbers print other verdicts.
  const holds = x => x.mean > 0 && x.p < HOLDS_P;
  const dflt = par.costs.default, widest = d.halfSpread.at(-1);
  const delayHolds = holds(lat.delay1Close.confirmation);
  const retailUp = fees.retail.confirmation.mean > 0, widestUp = widest.confirmation.mean > 0;
  const costHeading = [holds(conf) ? 'Survives the default costs.' : 'Does not survive the default costs.',
    !retailUp && !widestUp
      ? `Does not survive wide spreads or entry-tier fees such as Coinbase Advanced's ${par.retailFeeBps} bps.`
      : retailUp && widestUp
        ? `Survives every spread and fee tried, up to ${widest.halfSpreadBps} bps half-spread and ${par.retailFeeBps} bps fee.`
        : `Above zero at ${widestUp ? `a ${widest.halfSpreadBps} bps half-spread` : `${par.retailFeeBps} bps per fill`} only, not at ` +
          `${widestUp ? `${par.retailFeeBps} bps per fill` : `a ${widest.halfSpreadBps} bps half-spread`}.`]
    .join(' ');
  const phaseFails = ph.filter(x => !holds(x.confirmation)).length;
  // The cross-venue heading: whether the same trades did worse at Binance closes, and on which premium days.
  const venueLower = ex ? ex.summary.sameSpend.mean < ex.summary.coinbase.mean : false;
  const premium = ex ? ex.premiumDays.days.map(x => ({...x, ...ex.byDay.find(y => y.date === x.date && y.asset === x.asset)}))
    .map(x => ({...x, difference: x.coinbasePct - x.venuePct})) : [];
  const premiumSign = premium.every(x => x.largestPremiumPct > 0) ? 'at a premium' : 'far from Binance';
  const venueHeading = !ex ? 'Binance closes.'
    : `${venueLower ? 'Lower' : 'Not lower'} at Binance closes${premium.length ? `; Coinbase traded ${premiumSign} on some trade days` : ''}.`;
  const carrier = [...premium].sort((a, b) => b.difference - a.difference)[0];
  const binanceBetter = premium.filter(x => x.difference < 0);
  const premiumSum = ex ? ex.premiumDays.coinbasePct - ex.premiumDays.venuePct : 0;
  add('## Summary', '', grade('Inferred from the Measured sections below'), '',
    `Each heading is a reading of the numbers, not a protocol rule. "Survives" means a mean above zero and p below ` +
    `${HOLDS_P}. The cost heading reads the default costs that way, then the widest half-spread row ` +
    `(${widest.halfSpreadBps} bps) and the ${par.retailFeeBps} bps fee row: "does not survive" there means both means ` +
    `are at or below zero. "Concentrated" means the ${tc.summary.top.count} best trades make ` +
    `${share(CONCENTRATED_SHARE)} or more of the net. "Depends on grid alignment" means at least one phase does not ` +
    `survive. The cross-venue heading compares the same-spend mean at Binance with the recorded mean, and its premium ` +
    `days are days on which Coinbase traded ${ex ? ex.premiumDays.thresholdPct : 7}% or more from Binance at some minute, ` +
    'a line drawn after looking at the data.', '',
    `- **${delayHolds ? 'Survives' : 'Does not survive'} a one-minute delay.** Filling at the next minute's close ` +
    `gives ${pct(lat.delay1Close.confirmation.mean)} per window (p ${pv(lat.delay1Close.confirmation.p)}). A two-minute ` +
    `delay leaves ${pct(lat.delay2Close.confirmation.mean)} (p ${pv(lat.delay2Close.confirmation.p)}). As recorded: ` +
    `${pct(conf.mean)} (p ${pv(conf.p)}). The next minute's open is the first price after the decision close, so it is ` +
    `close to an immediate fill, not a delay; it gives ${pct(lat.delay1Open.confirmation.mean)} ` +
    `(p ${pv(lat.delay1Open.confirmation.p)}).`,
    `- **${costHeading}** The record's own costs are ${dflt.feeBps} bps fee, ${dflt.slippageBps} bps slippage and a ` +
    `${dflt.halfSpreadBps} bps half-spread per fill (Self-reported: README's defaults for a retail Binance.US account). ` +
    `With the same trades, the confirmation mean falls to zero at a half-spread of ` +
    `${bps(even.sameFrame.confirmation.halfSpreadBps)} bps per fill, or at a fee of ` +
    `${bps(even.sameFrame.confirmation.feeBps)} bps per fill. No spread was measured on any venue; every half-spread ` +
    `here is an assumption. A half-spread of half the minute's high-low range (at least ${par.rangeHalfSpreadMinBps} bps), ` +
    `a pessimistic proxy (section 4), gives ${pct(d.rangeLinked.confirmation.mean)} (p ` +
    `${pv(d.rangeLinked.confirmation.p)}). At ${par.retailFeeBps} bps per fill, the entry taker fee README quotes for ` +
    `Coinbase Advanced (Self-reported), the same trades return ${pct(fees.retail.confirmation.mean)} per window. Under ` +
    `the protocol's own mechanics, a fee of ${Math.min(...noTrades)} bps or more leaves no trade at all.`,
    `- **${tc.summary.top.share >= CONCENTRATED_SHARE ? 'Concentrated.' : 'Not concentrated.'}** The ${tc.summary.top.count} best of ` +
    `${tc.summary.trades} confirmation trades make ` +
    `${share(tc.summary.top.share)} of the net. ${tc.summary.byAsset.LINK.trades} of the ${tc.summary.trades} trades are ` +
    `LINK. Without the two best windows (${list(lo.leaveTop2.windows)}) the mean is ${pct(lo.leaveTop2.mean)} (p ` +
    `${pv(lo.leaveTop2.p)}, or ${pv(lo.leaveTop2.consecutive.p)} with the other windows joined up; section 7). Episodes with a fall of ${size(par.deepFallPct, 0)} or more are ${tc.episodes.deep.count} ` +
    `of ${tc.episodes.count} and make ${share(deepShare)} of the P&L.`,
    `- **${phaseFails ? 'Depends on grid alignment.' : 'Holds at every grid phase.'}** Starting the ` +
    `${s.horizonMs / 60000}-minute decision grid ` +
    `${words(ph.slice(1).map(x => String(x.phaseMinutes)))} minutes later gives ` +
    `${words(ph.slice(1).map(x => pct(x.confirmation.mean)))} (p ${words(ph.slice(1).map(x => pv(x.confirmation.p)))}). ` +
    `Dropping the zero-volume rows also moves the grid, and gives ${pct(zv.asMissing.confirmation.mean)} (p ` +
    `${pv(zv.asMissing.confirmation.p)}).`,
    ex ? `- **${venueHeading}** At Binance (global, USDT pairs; not Binance.US) closes the same ${ex.perTrade.length} trades give ` +
      `${pct(ex.summary.sameSpend.mean)} per window (p ${pv(ex.summary.sameSpend.p)}), or ${pct(ex.summary.replay.mean)} ` +
      `(p ${pv(ex.summary.replay.p)}) with budgets recomputed from cash.` + (premium.length
        ? ` On ${premium.length === 1 ? 'one trade day' : `${premium.length} trade days`} Coinbase ` +
          `${words([...new Set(premium.map(x => x.asset))])} traded ${premiumSign} at some minute: up to ` +
          `${words(premium.map(x => `${size(x.largestPremiumPct, 1)} (${x.date})`))}` +
          `${premium.every(x => x.largestPremiumPct > 0) ? ' above Binance' : ''}. These are each day's largest gaps; at ` +
          `the trades themselves the largest gaps were ${words(premium.map(x => pct(x.largestTradeGapPct, 2)))}. The ` +
          `${ex.premiumDays.thresholdPct}% line that picks these days was drawn after looking at them. Their ` +
          `${ex.premiumDays.trades} trades make ${pts(ex.premiumDays.coinbasePct)} points at Coinbase and ` +
          `${pts(ex.premiumDays.venuePct)} at Binance: ${pts(premiumSum)} of the ` +
          `${pts(ex.totals.coinbasePct - ex.totals.venuePct)}-point gap between the venues over all trades. The days pull ` +
          `in different directions. ${carrier.date} alone carries ${pts(carrier.difference)} points` +
          `${carrier.difference > premiumSum ? `, more than all ${premium.length} together` : ''}.` +
          (binanceBetter.length ? ` Binance did better on ${words(binanceBetter.map(x => `${x.date}, by ${Math.abs(x.difference).toFixed(2)} points`))}.` : '')
        : ` No trade day had Coinbase ${ex.premiumDays.thresholdPct}% or more from Binance at any minute.`)
      : `- **Binance closes.** Not measured in this record: ${incomplete
        ? `${c.missingTrades} of ${c.perTrade.length} trades lack a Binance price, so the venues were not compared (section 11)`
        : c ? `the cross-venue check did not run (${c.reason})` : 'the cross-venue check has not been run for this trade set'}.`,
    '');

  // ---- Held-out
  const phase2 = ph.find(x => x.phaseMinutes === 2);
  add('## The held-out test of this setting (stopped by J on 2026-12-30)', '',
    '*Evidence: the decision is as recorded in `research/HOLDOUT_R.md`. The readings are Inferred from the Measured ' +
    'sections, except where a line says otherwise.*', '',
    'J stopped the held-out test of this setting on 2026-12-30. `research/HOLDOUT_R.md` records the decision and the ' +
    'reasons; it says an agent recommended stopping and J agreed. The rules were never frozen and the test was never ' +
    'run, so there is no evidence from new data about this setting, for or against.', '',
    'These diagnostics were made before that decision, on windows already seen. They do not show that the setting ' +
    'fails on new data. The record\'s label stands as written.', '',
    'Three of the four reasons in the decision record rest on figures in this report (Measured, confirmation windows):', '',
    `- **Costs.** The same trades break even at a fee of ${bps(even.sameFrame.confirmation.feeBps)} bps per fill. At ` +
    `${par.retailFeeBps} bps per fill they return ${pct(fees.retail.confirmation.mean)} per window (section 5).`,
    `- **Few trades.** The ${tc.summary.top.count} best of ${tc.summary.trades} trades make ` +
    `${share(tc.summary.top.share)} of the net (section 9).`,
    `- **Timing.** Starting the decision grid two minutes later gives ${pct(phase2.confirmation.mean)} per window, ` +
    `against ${pct(conf.mean)} as recorded (section 6).`, '',
    'The fourth is not measured here. If the real gain were half the measured one, the planned test would have missed ' +
    'it about two times in three (Self-reported: `research/HOLDOUT_R.md`, and the draft rules at commit c637265).', '',
    'What the test could and could not have shown:', '',
    '- A pass at the modeled fills would have been consistent with closes after sharp falls bouncing within ' +
    `${s.horizonMs / 60000} minutes on new data. It would not have shown that those closes could be filled. On the ` +
    `confirmation windows the margin for that is a half-spread of about ${bps(even.sameFrame.confirmation.halfSpreadBps)} ` +
    `bps or a fee of about ${bps(even.sameFrame.confirmation.feeBps)} bps per fill.`,
    `- A pass would not have changed the arithmetic at ${par.retailFeeBps} bps per fill (Self-reported: README's ` +
    'Coinbase Advanced entry taker fee).',
    `- The result moved with the grid's phase (${words(ph.map(x => pct(x.confirmation.mean)))} for phases 0 to 4). A ` +
    'single run would have read one phase.',
    '- A fail would not have shown that there is no gain: by the fourth reason above, the test would often have ' +
    'missed a smaller one.', '',
    'What the decision leaves:', '',
    '- Whether the bounce holds on new data is open. It was not tested.',
    '- No held-out test has used the held-out period, so a different pre-registered question could still use it. It ' +
    'is not wholly unseen: `research/README.md`, under "Runs and records", lists what of it has been seen or fetched.',
    '- Testing this setting again would need new rules and J\'s go-ahead (`research/HOLDOUT_R.md`).', '',
    stressLine(st), '');

  // ---- 1. Baseline
  const cost = name => d.baseline[name];
  add('## 1. Baseline', '', grade('Measured'), '',
    ...table(['Costs', 'Confirmation mean', 'p', 'Fills', 'Windows without a fill', 'Design mean', 'p', 'Fills'],
      [['default', 'default'], ['feeBps 10', 'fee10'], ['feeBps 40', 'fee40']].map(([label, key]) => [label,
        pct(cost(key).confirmation.mean), pv(cost(key).confirmation.p), cost(key).confirmation.fills,
        cost(key).confirmation.zeroFillWindows.length, pct(cost(key).design.mean), pv(cost(key).design.p), cost(key).design.fills]),
      ['l']), '',
    `At default costs the confirmation windows hold ${tc.summary.trades} round trips (${tc.summary.byAsset.LINK.trades} LINK, ` +
    `${tc.summary.byAsset.BTC.trades} BTC) and ${tc.summary.fills} fills. ${conf.zeroFillWindows.length} windows have no ` +
    `fill: ${list(conf.zeroFillWindows)}. Default costs are fee ${par.costs.default.feeBps}, slippage ` +
    `${par.costs.default.slippageBps} and half-spread ${par.costs.default.halfSpreadBps} bps per fill.`, '');

  // ---- 2. Delay
  const latRows = [['Same minute\'s close (as recorded)', lat.sameFrame], ['Next minute\'s close (1 frame)', lat.delay1Close],
    ['Next minute\'s open (1 frame)', lat.delay1Open], ['Close two minutes later (2 frames)', lat.delay2Close]];
  add('## 2. Delay', '', grade('Measured'), '',
    ...table(['Fill', 'Confirmation mean', 'p', 'Fills', 'Trades not made', 'Design mean', 'p'],
      latRows.map(([label, x]) => [label, pct(x.confirmation.mean), pv(x.confirmation.p), x.confirmation.fills,
        x.confirmation.skippedTrades + x.design.skippedTrades, pct(x.design.mean), pv(x.design.p)]), ['l']), '',
    'The buy test is the decision\'s own. Its trades are made k shared minutes later, in the engine\'s order: sell ' +
    'everything, size the budget from the cash, then BTC and LINK. If that minute is the window\'s last, or at or after ' +
    'the next decision, the trades are not made. The close-out at the end of a window stays at the last close. The ' +
    'one-minute case is robustness check 2 of the superseded 14-window contract, `research/HELDOUT_CONTRACT.md`, ' +
    'which was never frozen or run. The later 24-window draft (commit c637265) defined no delay. No engine checks the ' +
    'delay. On synthetic markets the one-frame case gives the same results as the `delayed` option of ' +
    '`research/fastsim.mjs`, bit for bit (`research/diagnostics/variant-sim.test.mjs`). The two follow the same draft, ' +
    'so that shows they agree, not that both are right. "Trades not made" counts only decisions that had something ' +
    'to trade: a held position or a passing buy test.', '');

  // ---- 3. Unreversed
  const un = d.unreversed.default;
  add('## 3. The unreversed rule', '', grade('Measured'), '',
    `${d.nominee.unreversed} is the same setting without the reversal: it buys after rises. Confirmation ` +
    `${pct(un.confirmation.mean)} (p ${pv(un.confirmation.p)}, ${un.confirmation.fills} fills); design ` +
    `${pct(un.design.mean)} (p ${pv(un.design.p)}, ${un.design.fills} fills).`, '');

  // ---- 4. Half-spread
  add('## 4. Half-spread at fills', '', grade('Measured'), '',
    ...table(['Half-spread per fill (bps)', 'Confirmation mean', 'p', 'Design mean', 'p'],
      par.halfSpreadsBps.map(h => [`${h}${h === par.costs.default.halfSpreadBps ? ' (as recorded)' : ''}`,
        pct(half(h).confirmation.mean), pv(half(h).confirmation.p), pct(half(h).design.mean), pv(half(h).design.p)]), ['l']), '',
    `The buy test still sees ${par.costs.default.halfSpreadBps} bps, so every row prices the same trades ` +
    `(${half(par.halfSpreadsBps.at(-1)).confirmation.fills} confirmation fills). A half-spread of max(` +
    `${par.rangeHalfSpreadMinBps} bps, (high - low) / (2 x close)) of each fill minute's candle gives ` +
    `${pct(d.rangeLinked.confirmation.mean)} (p ${pv(d.rangeLinked.confirmation.p)}) on the confirmation windows and ` +
    `${pct(d.rangeLinked.design.mean)} (p ${pv(d.rangeLinked.design.p)}) on the design windows. A crash minute's range ` +
    'includes the move itself, so this proxy is pessimistic (Inferred).', '');

  // ---- 5. Fees
  add('## 5. Fees', '', grade(`Measured; the ${par.retailFeeBps} bps fee is Self-reported (${par.retailFeeSource})`), '',
    '**Protocol mechanics.** The fee is in the costs object, so the buy test sees it and re-decides, as the study\'s ' +
    'feeBps 10 and 40 reruns do.', '',
    ...table(['Fee per fill (bps)', 'Confirmation mean', 'p', 'Fills', 'Design mean', 'p', 'Fills'],
      par.protocolFeesBps.map(f => [f, pct(pfee(f).confirmation.mean), pv(pfee(f).confirmation.p), pfee(f).confirmation.fills,
        pct(pfee(f).design.mean), pv(pfee(f).design.p), pfee(f).design.fills])), '',
    `From ${Math.min(...noTrades)} bps the rule never trades. The highest fee with a trade here is ` +
    `${Math.max(...tradingFees)} bps. The reason (Inferred from \`research/fastsim.mjs\`): the forecast is clipped at 3% ` +
    `per horizon, and after the ${s.bufferBps} bps buffer and the round-trip costs no forecast passes the buy test.`, '',
    '**Fixed trade set.** The default-cost trades are priced again at each fee (`research/diagnostics/repricer.mjs`); ' +
    'the buy test is not asked again.', '',
    ...table(['Fee per fill (bps)', 'Confirmation mean', 'p', 'Design mean', 'p'],
      par.fixedFeesBps.map(f => [f, pct(xfee(f).confirmation.mean), pv(xfee(f).confirmation.p), pct(xfee(f).design.mean),
        pv(xfee(f).design.p)])), '',
    'Break-even, the same trades, by bisection on the mean:', '',
    ...table(['Trades', 'Set', 'Fee per fill (bps)', 'Half-spread per fill (bps)'],
      [['Same minute', 'confirmation', even.sameFrame.confirmation], ['Same minute', 'design', even.sameFrame.design],
        ['One-frame delay', 'confirmation', even.delay1Close.confirmation], ['One-frame delay', 'design', even.delay1Close.design]]
        .map(([a, b, x]) => [a, b, bps(x.feeBps), bps(x.halfSpreadBps)]), ['l', 'l']), '',
    `Checks: replaying the logged trades at default costs gives every window's recorded value (largest difference ` +
    `${fees.checks.repricedDefaultMaxDiff}); repricing at a 20 bps half-spread equals the variant simulator's run at ` +
    `20 bps (largest difference ${fees.checks.repricedHalf20VsVariant}).`, '');

  // ---- 6. Phase
  add('## 6. Decision-grid phase', '', grade('Measured'), '',
    ...table(['Phase (minutes)', 'Confirmation mean', 'p', 'Fills', 'Design mean', 'p'],
      ph.map(x => [`${x.phaseMinutes}${x.phaseMinutes === 0 ? ' (as recorded)' : ''}`, pct(x.confirmation.mean),
        pv(x.confirmation.p), x.confirmation.fills, pct(x.design.mean), pv(x.design.p)]), ['l']), '',
    `Phase m replays each window from m minutes after its start, so the decisions fall on other minutes. Validity is read ` +
    `on the unshifted window. The average of the five phases, window by window: confirmation ` +
    `${pct(d.phases.average.confirmation.mean)} (p ${pv(d.phases.average.confirmation.p)}), design ` +
    `${pct(d.phases.average.design.mean)} (p ${pv(d.phases.average.design.p)}).`, '');

  // ---- 7. Leave out
  add('## 7. Leaving windows out', '', grade('Measured'), '',
    `Leaving one confirmation window out at a time: the lowest mean is ${pct(lo.worstMean.mean)} (without window ` +
    `${lo.worstMean.index}) and the highest p is ${pv(lo.worstP.p)} (without window ${lo.worstP.index}).`, '',
    `Leaving out the two best windows (${words(lo.leaveTop2.windows.map((w, k) => `${w}: ${pct(lo.leaveTop2.r[k])}`))}) ` +
    `leaves ${lo.leaveTop2.n} windows with a mean of ${pct(lo.leaveTop2.mean)}. Its p is ${pv(lo.leaveTop2.p)} when the ` +
    `left-out windows are kept as gaps, as Reading 7 treats an invalid window, and ${pv(lo.leaveTop2.consecutive.p)} ` +
    'when the other windows are treated as consecutive. The two differ only in which windows count as adjacent pairs ' +
    'for the autocorrelation.', '');

  // ---- 8. Zero volume
  const zt = zv.touches, grid = zv.asMissing.grid;
  add('## 8. Zero-volume rows', '', grade('Measured'), '',
    `The store holds ${num(zv.rows.BTC.rows)} BTC rows and ${num(zv.rows.LINK.rows)} LINK rows with zero volume, of ` +
    (zv.rows.BTC.ofRows === zv.rows.LINK.ofRows ? `${num(zv.rows.BTC.ofRows)} rows each. `
      : `${num(zv.rows.BTC.ofRows)} and ${num(zv.rows.LINK.ofRows)} rows. `) +
    `${zv.rows.BTC.flat === zv.rows.BTC.rows && zv.rows.LINK.flat === zv.rows.LINK.rows ? 'All of them are flat: open, high, low and close are equal.'
      : `${num(zv.rows.BTC.flat)} BTC and ${num(zv.rows.LINK.flat)} LINK of them are flat.`}`, '',
    `Of the ${zt.confirmation.trades} confirmation trades, ${zt.confirmation.fillOnZeroVolumeRow} fill on such a row and ` +
    `${zt.confirmation.signalSpanWithZeroVolumeRow} have one among the ${s.lookback + 1} rows the lookback reads. Of the ` +
    `${zt.design.trades} design trades, ${zt.design.fillOnZeroVolumeRow} fill on such a row and ` +
    `${zt.design.signalSpanWithZeroVolumeRow} have one among those rows.`, '',
    `Treating them as missing: confirmation ${pct(zv.asMissing.confirmation.mean)} (p ${pv(zv.asMissing.confirmation.p)}, ` +
    `${zv.asMissing.validWindows.confirmation} valid windows); design ${pct(zv.asMissing.design.mean)} (p ` +
    `${pv(zv.asMissing.design.p)}, ${zv.asMissing.validWindows.design} valid windows). Dropping rows changes which ` +
    `minutes are frames, so the decision grid moved in ${grid.windowsWhoseGridChanged} of ${grid.confirmationWindows} ` +
    `confirmation windows: ${num(grid.keptDecisionMinutes)} of ${num(grid.baseDecisionMinutes)} decision minutes stayed.`, '');

  // ---- 9. Trades
  const tradeRow = (label, t) => [label, t.summary.trades, pts(t.summary.netPct), t.summary.wins,
    `${t.summary.byAsset.LINK.trades} / ${pts(t.summary.byAsset.LINK.pnlPct)}`, `${t.summary.byAsset.BTC.trades} / ${pts(t.summary.byAsset.BTC.pnlPct)}`,
    share(t.summary.top.share), share(t.summary.top1Share)];
  add('## 9. Trades: assets and concentration', '', grade('Measured'), '',
    ...table(['Set', 'Trades', 'Net (points)', 'Winning trades', 'LINK: trades / points', 'BTC: trades / points',
      `Best ${par.topTrades} trades' share of net`, 'Best trade\'s share'],
    [tradeRow('confirmation', tc), tradeRow('design', td)], ['l']), '',
    `A point is one percentage point of the ${num(par.initialCash)} starting cash in one window. A window's trades add ` +
    `up to its return: the largest difference is ${sci(d.trades.checks.tradeSumVsReturnMaxDiff.confirmation)} over the ` +
    `confirmation windows and ${sci(d.trades.checks.tradeSumVsReturnMaxDiff.allWindows)} over all windows. So the ` +
    `confirmation net divided by its ${conf.n} windows is the mean (difference ` +
    `${sci(Math.abs(d.trades.checks.confirmationNetPerWindowVsMean))}). Without its ${par.topTrades} best trades the ` +
    `confirmation net is ${pts(tc.summary.restAfterTopPct)} points.`, '');

  // ---- 10. Episodes
  const epRow = (label, e) => [label, e.count, e.positive, e.windowsWithEpisodes, e.deep.count, e.deep.positive,
    share(e.deep.share)];
  add('## 10. Episodes', '', grade('Measured'), '',
    ...table(['Set', 'Episodes', 'Positive', 'Windows with one', `Deep (${par.deepFallPct}% or lower)`, 'Deep, positive',
      'Deep share of P&L'], [epRow('confirmation', tc.episodes), epRow('design', td.episodes)], ['l']), '',
    `An episode is a run of buys of one asset, each within ${par.episodeGapMinutes} minutes of the previous buy of that ` +
    `asset. Its depth is the lowest ${s.lookback}-observation fall at its buys. The confirmation episodes:`, '',
    ...table(['Start (UTC)', 'Asset', 'Window', 'Trades', 'Deepest fall', 'P&L (points)'],
      tc.episodes.list.map(e => [e.start.slice(0, 16).replace('T', ' '), e.asset, list(e.windows), e.trades,
        pct(e.deepestFallPct, 2), pts(e.pnlPct, 3)]), ['l', 'l', 'l']), '');

  // ---- 11. Cross-venue
  add('## 11. Cross-venue: Binance closes', '');
  if (!c) {
    add(grade('none; this check has not been run for this trade set'), '',
      'Not run in this record. `research/diagnostics/cross-venue.mjs` has not produced `research/results/cross-venue.json` ' +
      'for these trades.', '');
  } else if (c.status !== 'ran') {
    add(grade('none; the check did not run'), '',
      c.status === 'not-cached'
        ? `Not run: --offline was given and a needed file is not in the checked cache (${c.reason}). Nothing from Binance ` +
          'enters this report.'
        : `Not run: the host ${c.host} could not be reached (${c.reason}). Nothing from Binance enters this report.`, '');
  } else if (incomplete) {
    const leftOut = c.perWindow.filter(w => w.sameSpend === null).map(w => String(w.index));
    add(grade('none; the comparison is incomplete'), '',
      `Incomplete: ${c.missingTrades} of ${c.perTrade.length} trades lack a Binance price in the checked files` +
      `${leftOut.length ? ` (window${leftOut.length === 1 ? '' : 's'} ${words(leftOut)})` : ''}. The Binance figures ` +
      'would leave those trades and their windows out while the Coinbase figures keep them, so the two venues are ' +
      'not compared here. `research/results/cross-venue.json` keeps what was priced, trade by trade.', '');
  } else {
    const sm = c.summary, latest = c.files.map(f => f.date).sort().at(-1);
    add(grade(`Measured. Source: ${c.source}`), '',
      `${c.files.length} daily files (${words([...new Set(c.files.map(f => f.symbol))])}), every one checked against its ` +
      `published SHA-256 before it was read. Only the dates of the trades' entry and exit minutes were fetched; the latest ` +
      `is ${latest}. ${c.alignment} Binance quotes USDT and Coinbase USD; the repricing uses each trade's price ` +
      `ratio, in which that level cancels. ${c.missingTrades} of ${c.perTrade.length} trades lack a Binance price.` +
      (c.files.length && c.files.every(f => f.matchesRecorded === true)
        ? ' This run also checked every file against the published SHA-256 recorded in the committed ' +
          '`research/results/cross-venue.json`, so a rerun from a local cache is checked against what Binance published, ' +
          'not only against the checksum file cached beside it.'
        : ''), '',
      ...table(['Prices', 'Mean', 'p', 'Windows'],
        [['Coinbase closes (as recorded)', sm.coinbase], ['Binance closes, replayed account', sm.replay],
          ['Binance closes, each trade keeps its spend', sm.sameSpend]].map(([label, x]) => [label, pct(x.mean), pv(x.p), x.n]), ['l']), '',
      'The replayed account runs each window\'s fills again at Binance closes with the default costs, so budgets come ' +
      'from the cash as in a run (`research/diagnostics/repricer.mjs`; at Coinbase closes it gives every recorded ' +
      `window again, largest difference ${c.replayCheckMaxDiff}). "Each trade keeps its spend" holds every trade's spend ` +
      'and round-trip cost factor and changes only its price ratio.', '',
      `By asset, in points: LINK ${pts(c.byAsset.LINK.coinbasePct)} at Coinbase and ${pts(c.byAsset.LINK.venuePct)} at ` +
      `Binance (${c.byAsset.LINK.trades} trades); BTC ${pts(c.byAsset.BTC.coinbasePct)} and ${pts(c.byAsset.BTC.venuePct)} ` +
      `(${c.byAsset.BTC.trades} trades).`, '',
      `Trade days ranked by how far apart the two venues' P&L is, in points (largest gap: the largest Coinbase-over-Binance ` +
      'gap at the trades\' entries and exits, and over the whole day):', '',
      ...table(['Day', 'Asset', 'Trades', 'Coinbase', 'Binance', 'Difference', 'Largest gap at trades', 'Largest gap that day'],
        [...c.byDay].sort((a, b) => Math.abs(b.coinbasePct - b.venuePct) - Math.abs(a.coinbasePct - a.venuePct)).slice(0, 8)
          .map(x => [x.date, x.asset, x.trades, pts(x.coinbasePct, 3), pts(x.venuePct, 3), pts(x.coinbasePct - x.venuePct, 3),
            pct(x.largestTradeGapPct, 2), pct(c.days.find(y => y.date === x.date && y.asset === x.asset).largestPremiumPct, 2)]),
        ['l', 'l']), '',
      `Days on which Coinbase traded ${c.premiumDays.thresholdPct}% or more away from Binance at some minute: ` +
      `${words(c.premiumDays.days.map(x => `${x.date} (${x.asset}, ${pct(x.largestPremiumPct, 2)})`))}. Their ` +
      `${c.premiumDays.trades} trades make ${pts(c.premiumDays.coinbasePct)} points at Coinbase and ` +
      `${pts(c.premiumDays.venuePct)} at Binance; over all trades the venues make ${pts(c.totals.coinbasePct)} and ` +
      `${pts(c.totals.venuePct)}. The ${c.premiumDays.thresholdPct}% line was drawn after looking at these days.`, '');
  }

  add('## Conventions', '', grade('Measured: the definitions the scripts in this commit use, read from their code; not findings'), '',
    `- p: ${d.conventions.pValue}`,
    `- Windows: ${d.conventions.invalidWindows}`,
    `- Trade P&L: ${d.conventions.tradePnl}`,
    `- Episodes: ${d.conventions.episode}`,
    '- The variant runs (delay, next open, half-spreads, phase) use `research/diagnostics/variant-sim.mjs`, a copy, ' +
    'with marked additions, of `research/fastsim.mjs` as it was before PR #19 gave that file a `delayed` option. With ' +
    'every option off it gives exactly what `research/fastsim.mjs` gives (`research/diagnostics/variant-sim.test.mjs`). ' +
    'The protocol-mechanics reruns (fees, the unreversed rule, zero-volume rows as missing) used `research/fastsim.mjs` ' +
    'itself, as it was before that option.', '');

  add('## Code and data', '', grade('Measured'), '',
    `- Candle store manifest SHA-256: \`${d.data.manifestSha256}\`; rows: BTC ${num(d.data.rows.BTC)}, LINK ` +
    `${num(d.data.rows.LINK)}; candles from the one starting ${d.data.firstBucketStart.BTC} to the one starting ` +
    `${d.data.lastBucketStart.BTC} (each stamped with its close, one minute later). Nothing at or after ` +
    '2025-09-30T00:00Z starts a candle here.',
    `- Record read: \`research/results/exploration.json\`, made at commit ${rep.recordCommit}.`,
    '- Code: each SHA-256 below is of the file as it ran when the record it belongs to was made. A file changed after ' +
    'that has another SHA-256; the numbers in this report are from the files as they were then. ' +
    '`research/diagnostics/records.test.mjs` lists the files that have changed since, and why no recorded number ' +
    'depends on the change.',
    ...[...d.code.modules, ...(c?.code ?? []).filter(m => !d.code.modules.some(x => x.file === m.file))]
      .map(m => `- \`${m.file}\`: \`${m.sha256}\``), '');
  return out.join('\n');
}

const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
export function renderCommitted() {
  const diag = JSON.parse(readFileSync(join(REPOSITORY, 'research/results/diagnostics.json'), 'utf8'));
  const crossPath = join(REPOSITORY, 'research/results/cross-venue.json');
  const cross = existsSync(crossPath) ? JSON.parse(readFileSync(crossPath, 'utf8')) : null;
  const stressPath = join(REPOSITORY, 'research/results/stress-crosscheck.json');
  const stress = existsSync(stressPath) ? JSON.parse(readFileSync(stressPath, 'utf8')) : null;
  return renderDiagnostics(diag, cross, stress);
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  writeFileSync(join(REPOSITORY, 'research/DIAGNOSTICS.md'), renderCommitted());
  console.log('wrote research/DIAGNOSTICS.md');
}
