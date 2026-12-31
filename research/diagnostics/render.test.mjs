// research/DIAGNOSTICS.md is generated: these tests check that the committed report is exactly what the committed
// records render to, and the report's wording rules. No market data is read; nothing is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderDiagnostics, renderCommitted, crossVenueMatches, SECTIONS, TITLE} from './render.mjs';
import {stressCheckMatches} from './stress-crosscheck.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const REPORT = read('../DIAGNOSTICS.md');
const DIAG = JSON.parse(read('../results/diagnostics.json'));
const CROSS = JSON.parse(read('../results/cross-venue.json'));
const STRESS = JSON.parse(read('../results/stress-crosscheck.json'));
// The text of each "## " section, by heading.
const sections = text => {
  const out = new Map();
  let current = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) { current = line.slice(3); out.set(current, []); } else if (current) out.get(current).push(line);
  }
  return new Map([...out].map(([k, v]) => [k, v.join('\n').trim()]));
};

// The held-out section's heading. Until 2026-12-30 it was 'What this means for the held-out test (agent proposal)'.
const HELD_OUT = 'The held-out test of this setting (stopped by J on 2026-12-30)';

test('the committed DIAGNOSTICS.md is what the committed records render to', () => {
  assert.equal(renderCommitted(), REPORT);
  assert.ok(crossVenueMatches(DIAG, CROSS), 'the committed cross-venue record belongs to the committed trade set');
  assert.ok(stressCheckMatches(DIAG, STRESS), 'the committed comparison with PR #18 still matches the committed numbers');
  assert.equal(renderDiagnostics(DIAG, CROSS, STRESS), REPORT);
});

// Named '... and the held-out proposal, in that order' until the held-out section stopped being a proposal. The
// assertions are unchanged.
test('the report opens with what it is, then the reproduction, the summary and the held-out section, in that order', () => {
  assert.ok(REPORT.startsWith(`# ${TITLE}\n`));
  assert.deepEqual([...sections(REPORT).keys()], SECTIONS);
  const what = sections(REPORT).get('What this is');
  assert.match(what, /diagnostics on exploration data that was already seen/);
  assert.match(what, /run after the study's one look at the confirmation windows/);
  assert.match(what, /They are not evidence of skill\. They cannot change the record's label\./);
  // The label is printed with its buy-and-hold reading beside it, as everywhere else.
  assert.match(what, /\*\*CONFIRMED AND COST-ROBUST; more than a share of buy-and-hold: yes\*\*/);
});

test('every section carries an evidence grade', () => {
  for (const [heading, body] of sections(REPORT)) {
    if (heading === 'What this is') { assert.match(body, /\*\*Measured\*\*.*\*\*Inferred\*\*.*\*\*Self-reported\*\*/s); continue; }
    assert.match(body.split('\n')[0], /^\*(Evidence: |Agent proposal\.)/, heading);
  }
});

test('the summary says what the task asked it to, plainly', () => {
  const summary = sections(REPORT).get('Summary');
  // The original list ended with 'Coinbase-only premiums.'. That heading was renamed (it claimed more than one other
  // venue and a post-hoc 7% line can show), so the replacement list below names the new heading in its place; every
  // other claim is unchanged.
  // for (const claim of [..., 'Coinbase-only premiums.']) assert.ok(summary.includes(`**${claim}**`), claim);
  for (const claim of ['Survives a one-minute delay.',
    "Survives the default costs. Does not survive wide spreads or entry-tier fees such as Coinbase Advanced's 90 bps.",
    'Concentrated.', 'Depends on grid alignment.',
    'Lower at Binance closes; Coinbase traded at a premium on some trade days.']) assert.ok(summary.includes(`**${claim}**`), claim);
  assert.doesNotMatch(summary, /Coinbase-only/);
  // No spread was measured, so the summary says so and claims no "realistic" spread; the next open is not a delay.
  assert.match(summary, /No spread was measured on any venue; every half-spread here is an assumption\./);
  assert.doesNotMatch(summary, /realistic|retail fees/i);
  const delay = summary.split('\n').find(line => line.includes('a one-minute delay.**'));
  assert.match(delay, /next minute's open is the first price after the decision close, so it is close to an immediate fill, not a delay/);
  assert.match(summary, /At Binance \(global, USDT pairs; not Binance\.US\) closes/);
});

test('the summary headings are read from the numbers, not fixed', () => {
  const copy = JSON.parse(JSON.stringify(DIAG));
  copy.latency.delay1Close.confirmation.p = 0.5;
  copy.fees.retail.confirmation.mean = 0.1;
  copy.halfSpread.at(-1).confirmation.mean = 0.1;
  copy.trades.confirmation.summary.top.share = 0.3;
  for (const x of copy.phases.byPhase) x.confirmation.p = 0.001;
  const summary = sections(renderDiagnostics(copy, null)).get('Summary');
  for (const claim of ['Does not survive a one-minute delay.',
    'Survives the default costs. Survives every spread and fee tried, up to 60 bps half-spread and 90 bps fee.',
    'Not concentrated.', 'Holds at every grid phase.']) assert.ok(summary.includes(`**${claim}**`), claim);
  copy.baseline.default.confirmation.p = 0.2;
  assert.match(sections(renderDiagnostics(copy, null)).get('Summary'), /\*\*Does not survive the default costs\./);
});

// Until 2026-12-30 this section was an agent proposal on an open decision. This test was then named 'the held-out
// section is an agent proposal that states the decision without making it' and required these of it:
//   const held = sections(REPORT).get('What this means for the held-out test (agent proposal)');
//   assert.match(held, /^\*Agent proposal\. It is not decided here; J decides\./);
//   assert.match(held, /\*\*Stop the line\.\*\*/);
//   assert.match(held, /Its held-out test is drafted as `research\/HOLDOUT_R\.md` in PR #15\./);
//   assert.match(held, /\*\*Run the draft with amendments fixed before the freeze\.\*\*/);
// and, before that, /\*\*Run PR 15 with amendments fixed before the freeze\.\*\*/. Those caught a section that took
// the decision for J or dropped one of the two courses. J has since decided (research/HOLDOUT_R.md on main), so a
// section that still set out courses would be false. The assertions below catch a section that misstates the
// decision, names J in any sentence but the three listed, names PR #18 in any sentence but the two listed, changes
// what is said of the fourth reason, gives a figure the records do not, or still reads as an open choice. The last
// three assertions are the original ones, unchanged.
test('the held-out section states the decision as the decision record gives it, and no open choice', () => {
  const held = sections(REPORT).get(HELD_OUT);
  assert.match(held, /^\*Evidence: the decision is as recorded in `research\/HOLDOUT_R\.md`\./);
  assert.match(held, /J stopped the held-out test of this setting on 2026-12-30\. `research\/HOLDOUT_R\.md` records the decision and the reasons; it says an agent recommended stopping and J agreed\./);
  assert.match(held, /The rules were never frozen and the test was never run, so there is no evidence from new data about this setting, for or against\./);
  assert.match(held, /They do not show that the setting fails on new data\. The record's label stands as written\./);
  assert.doesNotMatch(held, /J faces|J decides|J chooses|if merged|is drafted|two courses|Stop the line/);
  // Every sentence of the section that names J, and every one that names PR #18. A sentence added about either,
  // or one of these changed or dropped, fails here.
  const sentences = held.replace(/\n+/g, ' ').replace(/(^| )- /g, ' ').split(/(?<=\.\*?)\s+/).map(x => x.trim());
  assert.deepEqual(sentences.filter(x => /\bJ\b/.test(x)), [
    'J stopped the held-out test of this setting on 2026-12-30.',
    '`research/HOLDOUT_R.md` records the decision and the reasons; it says an agent recommended stopping and J agreed.',
    'Testing this setting again would need new rules and J\'s go-ahead (`research/HOLDOUT_R.md`).']);
  assert.deepEqual(sentences.filter(x => x.includes('PR #18')), [
    'PR #18, a proposal to harden the test, was closed without merging on 2026-12-31.',
    'Why, read from the code (Inferred): the two bisections use different brackets and step counts, so they stop at ' +
      'different points; the net under that share is summed by episode here and by trade in PR #18\'s script.']);
  assert.ok(held.includes('Three of the four reasons in the decision record rest on figures in this report (Measured, confirmation windows):'));
  assert.ok(held.includes('The fourth is not measured here. If the real gain were half the measured one, the planned test would have ' +
    'missed it about two times in three (Self-reported: `research/HOLDOUT_R.md`, and the draft rules at commit c637265).'));
  // The decision record itself says what the section says of it.
  const record = read('../HOLDOUT_R.md');
  assert.match(record, /\*\*Status: STOPPED by J on 2026-12-30/);
  assert.match(record, /An agent recommended stopping, for the reasons below, and J agreed\./);
  assert.match(record, /The rules were never frozen, the test was never run/);
  // The three figures it takes from this report are the records' own.
  const phase2 = DIAG.phases.byPhase.find(x => x.phaseMinutes === 2).confirmation.mean, top = DIAG.trades.confirmation.summary;
  assert.ok(held.includes(`break even at a fee of ${DIAG.fees.breakEven.sameFrame.confirmation.feeBps.toFixed(1)} bps per fill. At ` +
    `${DIAG.parameters.retailFeeBps} bps per fill they return ${DIAG.fees.retail.confirmation.mean.toFixed(3)}% per window`));
  assert.ok(held.includes(`The ${top.top.count} best of ${top.trades} trades make ${Math.round(100 * top.top.share)}% of the net`));
  assert.ok(held.includes(`two minutes later gives +${phase2.toFixed(3)}% per window, against +${DIAG.baseline.default.confirmation.mean.toFixed(3)}% as recorded`));
  assert.doesNotMatch(held, /PR 15\b/);
  assert.doesNotMatch(held, /\b(we|I) (recommend|propose that J|suggest that J)\b/i);
  assert.doesNotMatch(held, /\bshould\b/i);
});

test('wording: no claim words, no names but J', () => {
  assert.doesNotMatch(REPORT, /\b(edge|alpha|profitable|proven|guarantee)/i);
  assert.doesNotMatch(REPORT, /\b(Mr|Ms|Mrs)\.? [A-Z]/);
});

test('the committed record reproduced the study exactly before any diagnostic ran', () => {
  const r = DIAG.reproduction;
  assert.deepEqual([r.exact, r.maxAbsDiff, r.windowsCompared, r.design, r.confirmation, r.candles.same], [true, 0, 73, 49, 24, true]);
  assert.equal(DIAG.trades.checks.repricedReplayMaxDiff, 0);
  assert.equal(DIAG.fees.checks.repricedDefaultMaxDiff, 0);
  assert.equal(CROSS.replayCheckMaxDiff, 0);
});

test('a cross-venue record with a trade that lacks a Binance price gives no verdict on the venues', () => {
  // The Binance summaries leave out the window of a trade without a price and the Coinbase ones keep it. With the
  // same prices at both venues that alone reads as "lower at Binance", so such a record is reported as incomplete.
  const partial = {...CROSS, missingTrades: 1,
    perWindow: CROSS.perWindow.map(w => (w.index === 64 ? {...w, replay: null, sameSpend: null} : w))};
  const report = renderDiagnostics(DIAG, partial, STRESS), summary = sections(report).get('Summary');
  const eleven = sections(report).get('11. Cross-venue: Binance closes');
  assert.doesNotMatch(summary, /\*\*(Lower|Not lower) at Binance closes/);
  assert.match(summary, /\*\*Binance closes\.\*\* Not measured in this record: 1 of 58 trades lack a Binance price, so the venues were not compared \(section 11\)\./);
  assert.match(eleven, /^\*Evidence: none; the comparison is incomplete\.\*\n\nIncomplete: 1 of 58 trades lack a Binance price in the checked files \(window 64\)\./);
  assert.doesNotMatch(eleven, /\| Prices \| Mean \|/);
  // The committed record has a price for every trade, so its verdict stands and its table is there.
  assert.equal(CROSS.missingTrades, 0);
  assert.match(sections(REPORT).get('Summary'), /\*\*Lower at Binance closes/);
  assert.match(sections(REPORT).get('11. Cross-venue: Binance closes'), /\| Prices \| Mean \|/);
});

test('without a cross-venue record for the same trades, or when the host was not reached, the section says so', () => {
  const absent = renderDiagnostics(DIAG, null), other = renderDiagnostics(DIAG, {...CROSS, tradeSetSha256: 'another trade set'});
  for (const text of [absent, other]) {
    assert.match(sections(text).get('11. Cross-venue: Binance closes'), /^\*Evidence: none; this check has not been run for this trade set\.\*\n\nNot run in this record\./);
    // Replaces the original assertion on the renamed heading, /\*\*Coinbase-only premiums\.\*\* Not measured in this record/.
    assert.match(sections(text).get('Summary'), /\*\*Binance closes\.\*\* Not measured in this record/);
  }
  const down = renderDiagnostics(DIAG, {format: CROSS.format, source: CROSS.source, host: CROSS.host,
    tradeSetSha256: CROSS.tradeSetSha256, status: 'unreachable', reason: 'HTTP 403', files: []});
  assert.match(sections(down).get('11. Cross-venue: Binance closes'), /could not be reached \(HTTP 403\)\. Nothing from Binance enters this report\./);
  const offline = renderDiagnostics(DIAG, {format: CROSS.format, source: CROSS.source, host: CROSS.host,
    tradeSetSha256: CROSS.tradeSetSha256, status: 'not-cached', reason: 'x.zip: not in the cache and --offline was given', files: []});
  assert.match(sections(offline).get('11. Cross-venue: Binance closes'),
    /Not run: --offline was given and a needed file is not in the checked cache \(x\.zip: not in the cache and --offline was given\)\. Nothing from Binance enters this report\./);
});

test('the summary states each heading\'s threshold in one line, as a reading and not a protocol rule', () => {
  const summary = sections(REPORT).get('Summary'), rule = summary.split('\n')[2];
  assert.match(rule, /^Each heading is a reading of the numbers, not a protocol rule\./);
  for (const part of [/"Survives" means a mean above zero and p below 0\.05\./, /widest half-spread row \(60 bps\) and the 90 bps fee row/,
    /"Concentrated" means the 10 best trades make 50% or more of the net\./, /"Depends on grid alignment" means at least one phase does not survive\./,
    /7% or more from Binance at some minute, a line drawn after looking at the data\./]) assert.match(rule, part);
});

test('the cross-venue summary says the 7% line was drawn after looking, and names the day that carries the gap and the day Binance did better', () => {
  const line = sections(REPORT).get('Summary').split('\n').find(l => l.includes('at Binance closes'));
  assert.match(line, /The 7% line that picks these days was drawn after looking at them\./);
  assert.match(line, /2024-04-12 alone carries \+2\.43 points, more than all 3 together\./);
  assert.match(line, /Binance did better on 2024-01-03, by 1\.17 points\./);
  assert.match(line, /at the trades themselves the largest gaps were \+7\.48%, \+8\.98% and \+1\.96%/);
  // The numbers behind those sentences, from the committed record.
  const day = date => CROSS.byDay.find(x => x.date === date && x.asset === 'LINK');
  assert.ok(day('2024-04-12').coinbasePct - day('2024-04-12').venuePct > CROSS.premiumDays.coinbasePct - CROSS.premiumDays.venuePct);
  assert.ok(day('2024-01-03').coinbasePct - day('2024-01-03').venuePct < 0);
});

// This test was 'the delay is cited to the superseded contract draft on the PR #11 branch, not to an open PR' and
// required: /superseded held-out contract draft on the PR #11 branch \(commit cf6f877\)\. That draft is not part of PR 15/.
// It caught a citation to an open pull request. PR #19 has since put that contract on main as
// research/HELDOUT_CONTRACT.md, and research/HOLDOUT_R.md is now the decision record, so the old sentence would send a
// reader to the wrong place. The new assertions catch a citation that does not name the file on main, and a claim
// that the comparison with fastsim's delayed option shows more than agreement. The last assertion is the original.
test('the delay is cited to the superseded contract on main, and its comparison with fastsim is not overstated', () => {
  const delay = sections(REPORT).get('2. Delay');
  assert.match(delay, /The one-minute case is robustness check 2 of the superseded 14-window contract, `research\/HELDOUT_CONTRACT\.md`, which was never frozen or run\. The later 24-window draft \(commit c637265\) defined no delay\./);
  assert.match(delay, /The two follow the same draft, so that shows they agree, not that both are right\./);
  assert.match(read('../HELDOUT_CONTRACT.md'), /^2\. \*\*One-minute delay:\*\*/m);
  assert.doesNotMatch(REPORT, /contract draft at commit cf6f877/);
});

test('the cost heading is three-way: both wide rows down, both up, or mixed', () => {
  const copy = JSON.parse(JSON.stringify(DIAG));
  copy.halfSpread.at(-1).confirmation.mean = 0.1;
  const summary = sections(renderDiagnostics(copy, null)).get('Summary');
  assert.ok(summary.includes('**Survives the default costs. Above zero at a 60 bps half-spread only, not at 90 bps per fill.**'));
});

// This test was 'the held-out section points to PR #18 as a pull request, true before and after it merges' and
// required: /PR #18, if merged, carries a fuller proposal of amendments to fix before the freeze, in
// `research\/HOLDOUT_R_AMENDMENTS_PROPOSED\.md`\. It also lists a third course: freeze the draft as written
// \(Self-reported: that file at commit 5b02ea1\)\./, and found the stress line by its opening 'PR #18 also carries a
// second stress implementation'. It caught wording that would be false once PR #18 merged. PR #18 was closed without
// merging on 2026-12-31, so "if merged" and "carries" are now the false wording. The new assertions catch a section
// that speaks of PR #18 as open or of its files as on main. Everything from the stress line's numbers down is unchanged.
test('the held-out section says PR #18 was closed without merging, and keeps the comparison with its stress output', () => {
  const held = sections(REPORT).get(HELD_OUT);
  assert.match(held, /PR #18, a proposal to harden the test, was closed without merging on 2026-12-31\. Its files are not on `main`\. It held a second stress implementation: `research\/fastsim-stress\.mjs`, run by `research\/heldout-r-stress-values\.mjs`\./);
  assert.doesNotMatch(held, /HOLDOUT_R_AMENDMENTS_PROPOSED|PR #18 (also )?carries|a third course/);
  // The comparison with PR #18's stress output: every number read from the committed record, graded Measured.
  const line = held.split('\n').find(l => l.startsWith('PR #18, a proposal to harden the test, was closed without merging'));
  assert.ok(line, 'the stress line is there');
  const differ = STRESS.pairs.filter(x => !x.same);
  assert.equal(STRESS.compared, STRESS.pairs.length);
  assert.equal(STRESS.same, STRESS.pairs.length - differ.length);
  assert.equal(STRESS.largestDifference, Math.max(0, ...differ.map(x => Math.abs(x.theirs - x.ours))));
  assert.ok(line.includes(`On ${STRESS.date} its committed output at commit ${STRESS.source.commit.slice(0, 7)} was compared with this record, figure by figure (Measured: \`research/results/stress-crosscheck.json\``));
  assert.ok(line.includes(`Of the ${STRESS.compared} figures both compute for the confirmation windows, ${STRESS.same} are equal bit for bit.`));
  assert.deepEqual(differ.map(x => x.name), ['fixedFeeBreakEvenBps', 'episodes.deep.shareOfNet']);
  assert.ok(line.includes(`The other two differ by at most ${STRESS.largestDifference.toExponential(1)}, each in its own unit: the fee per fill at which the mean reaches zero and the deep episodes' share of the net.`));
  assert.ok(STRESS.source.rerunEqualsFile === true && line.includes('Rerun at that commit, its script gave that output byte for byte.'));
  // Without the record, or once diagnostics.json no longer gives the record's numbers, the line says no comparison is included.
  const stale = JSON.parse(JSON.stringify(DIAG));
  stale.latency.delay1Close.confirmation.mean += 1e-9;
  for (const [d, s] of [[DIAG, null], [stale, STRESS]]) {
    const other = sections(renderDiagnostics(d, CROSS, s)).get(HELD_OUT);
    // Originally /PR #18 also carries a second stress implementation: ... No comparison of it with this record is included here\./.
    assert.match(other, /It held a second stress implementation: `research\/fastsim-stress\.mjs`, run by `research\/heldout-r-stress-values\.mjs`\. No comparison of it with this record is included here\./);
    assert.doesNotMatch(other, /bit for bit/);
  }
});

test('the trade-sum check is stated per set: confirmation windows, then all windows', () => {
  const checks = DIAG.trades.checks, sum = xs => xs.reduce((a, b) => a + b, 0);
  const sets = ['confirmation', 'design'];
  // Recomputed from the committed record: the largest |sum of a window's trade P&L - its return|, per set.
  const gap = set => Math.max(0, ...DIAG.baseline.default[set].perWindow.filter(w => w.r !== null).map(w =>
    Math.abs(sum(DIAG.trades.list[set].filter(t => t.window === w.index).map(t => t.pnlPct)) - w.r)));
  for (const set of sets) assert.equal(checks.tradeSumVsReturnMaxDiff[set], gap(set), set);
  assert.equal(checks.tradeSumVsReturnMaxDiff.allWindows, Math.max(gap('confirmation'), gap('design')));
  const conf = DIAG.baseline.default.confirmation;
  assert.equal(checks.confirmationNetPerWindowVsMean, DIAG.trades.confirmation.summary.netPct / conf.n - conf.mean);
  const text = sections(REPORT).get('9. Trades: assets and concentration');
  assert.ok(text.includes(`A window's trades add up to its return: the largest difference is ` +
    `${checks.tradeSumVsReturnMaxDiff.confirmation.toExponential(1)} over the confirmation windows and ` +
    `${checks.tradeSumVsReturnMaxDiff.allWindows.toExponential(1)} over all windows. So the confirmation net divided by ` +
    `its ${conf.n} windows is the mean (difference ${Math.abs(checks.confirmationNetPerWindowVsMean).toExponential(1)}).`));
  assert.doesNotMatch(text, /largest rounding difference/);
});

test('without the two best windows: the gaps p is the headline, the joined-up p in brackets', () => {
  const lo = DIAG.leaveOut.leaveTop2, summary = sections(REPORT).get('Summary');
  assert.ok(summary.includes(`Without the two best windows (${lo.windows.join(', ')}) the mean is +${lo.mean.toFixed(3)}% ` +
    `(p ${lo.p.toFixed(4)}, or ${lo.consecutive.p.toFixed(4)} with the other windows joined up; section 7).`));
  assert.ok(lo.p.toFixed(4) === '0.0149' && lo.consecutive.p.toFixed(4) === '0.0160');
});
