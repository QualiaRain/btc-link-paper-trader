// research/DIAGNOSTICS.md is generated: these tests check that the committed report is exactly what the committed
// records render to, and the report's wording rules. No market data is read; nothing is fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderDiagnostics, renderCommitted, crossVenueMatches, SECTIONS, TITLE} from './render.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const REPORT = read('../DIAGNOSTICS.md');
const DIAG = JSON.parse(read('../results/diagnostics.json'));
const CROSS = JSON.parse(read('../results/cross-venue.json'));
// The text of each "## " section, by heading.
const sections = text => {
  const out = new Map();
  let current = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) { current = line.slice(3); out.set(current, []); } else if (current) out.get(current).push(line);
  }
  return new Map([...out].map(([k, v]) => [k, v.join('\n').trim()]));
};

test('the committed DIAGNOSTICS.md is what the committed records render to', () => {
  assert.equal(renderCommitted(), REPORT);
  assert.ok(crossVenueMatches(DIAG, CROSS), 'the committed cross-venue record belongs to the committed trade set');
});

test('the report opens with what it is, then the reproduction, the summary and the held-out proposal, in that order', () => {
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
  for (const claim of ['Survives a one-minute delay.',
    "Survives the default costs. Does not survive wide spreads or entry-tier fees such as Coinbase Advanced's 90 bps.",
    'Concentrated.', 'Depends on grid alignment.', 'Coinbase-only premiums.']) assert.ok(summary.includes(`**${claim}**`), claim);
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

test('the held-out section is an agent proposal that states the decision without making it', () => {
  const held = sections(REPORT).get('What this means for the held-out test (agent proposal)');
  assert.match(held, /^\*Agent proposal\. It is not decided here; J decides\./);
  assert.match(held, /\*\*Stop the line\.\*\*/);
  assert.match(held, /\*\*Run PR 15 with amendments fixed before the freeze\.\*\*/);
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

test('without a cross-venue record for the same trades, or when the host was not reached, the section says so', () => {
  const absent = renderDiagnostics(DIAG, null), other = renderDiagnostics(DIAG, {...CROSS, tradeSetSha256: 'another trade set'});
  for (const text of [absent, other]) {
    assert.match(sections(text).get('11. Cross-venue: Binance closes'), /^\*Evidence: none; this check has not been run for this trade set\.\*\n\nNot run in this record\./);
    assert.match(sections(text).get('Summary'), /\*\*Coinbase-only premiums\.\*\* Not measured in this record/);
  }
  const down = renderDiagnostics(DIAG, {format: CROSS.format, source: CROSS.source, host: CROSS.host,
    tradeSetSha256: CROSS.tradeSetSha256, status: 'unreachable', reason: 'HTTP 403', files: []});
  assert.match(sections(down).get('11. Cross-venue: Binance closes'), /could not be reached \(HTTP 403\)\. Nothing from Binance enters this report\./);
  const offline = renderDiagnostics(DIAG, {format: CROSS.format, source: CROSS.source, host: CROSS.host,
    tradeSetSha256: CROSS.tradeSetSha256, status: 'not-cached', reason: 'x.zip: not in the cache and --offline was given', files: []});
  assert.match(sections(offline).get('11. Cross-venue: Binance closes'),
    /Not run: --offline was given and a needed file is not in the checked cache \(x\.zip: not in the cache and --offline was given\)\. Nothing from Binance enters this report\./);
});
