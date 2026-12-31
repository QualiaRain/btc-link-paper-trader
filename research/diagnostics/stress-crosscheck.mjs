// PR #18's stress implementation (research/fastsim-stress.mjs, run by research/heldout-r-stress-values.mjs) against
// this record: every figure both compute for the confirmation windows, compared bit for bit (Object.is).
//
//   node research/diagnostics/stress-crosscheck.mjs --stress <PR #18's holdout-r-stress-values.json> --commit <sha>
//     [--rerun <that script's output, rerun on the exploration store>] [--write]
//
// --stress is the file as committed at --commit. --rerun, when given, is compared with it byte for byte. --write puts
// the comparison in research/results/stress-crosscheck.json, which research/diagnostics/render.mjs reads. Reads JSON
// files only: no market data, nothing fetched.
import {createHash} from 'node:crypto';
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const FORMAT = 'paper-trail-stress-crosscheck-v1';
export const OUT = 'research/results/stress-crosscheck.json';
const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));

const summaryPairs = (name, x) => [[`${name}.n`, x.n], [`${name}.mean`, x.mean], [`${name}.p`, x.p], [`${name}.fills`, x.fills]];

// The figures of PR #18's output, by name. Its runs cover the confirmation windows only.
export function theirFigures(s) {
  return new Map([
    ...summaryPairs('base', s.base),
    ...summaryPairs('delay.oneFrame', s.delay.oneFrame),
    ...summaryPairs('delay.nextOpen', s.delay.nextOpen),
    ...summaryPairs('delay.twoFrames', s.delay.twoFrames),
    ...s.halfSpread.flatMap(h => summaryPairs(`halfSpread.${h.bps}`, h)),
    ...summaryPairs('rangeLinked', s.rangeLinked),
    ...s.fixedFee.flatMap(f => summaryPairs(`fixedFee.${f.bps}`, f)),
    ...s.ruleFee.flatMap(f => summaryPairs(`ruleFee.${f.bps}`, f)),
    ['fixedFeeBreakEvenBps', s.fixedFeeBreakEvenBps],
    ['roundTrips.count', s.roundTrips.count],
    ['roundTrips.BTC', s.roundTrips.byAsset.BTC],
    ['roundTrips.LINK', s.roundTrips.byAsset.LINK],
    ['roundTrips.netPct', s.roundTrips.netPct],
    ['roundTrips.maxGapToWindowReturn', s.roundTrips.maxGapToWindowReturn],
    ['topTrades.netPct', s.topTrades.netPct],
    ['topTrades.shareOfNet', s.topTrades.shareOfNet],
    ['episodes.count', s.episodes.count],
    ['episodes.positive', s.episodes.positive],
    ['episodes.deep.count', s.episodes.deep.count],
    ['episodes.deep.netPct', s.episodes.deep.netPct],
    ['episodes.deep.shareOfNet', s.episodes.deep.shareOfNet],
    ...s.perWindow.flatMap(w => [[`perWindow.${w.index}.r`, w.r], [`perWindow.${w.index}.fills`, w.fills]]),
  ]);
}

// The same figures from research/results/diagnostics.json, under the same names.
export function ourFigures(d) {
  const conf = d.baseline.default.confirmation, tc = d.trades.confirmation;
  const half = h => d.halfSpread.find(x => x.halfSpreadBps === h).confirmation;
  const fixed = f => d.fees.fixedTradeSet.find(x => x.feeBps === f).confirmation;
  const rule = f => d.fees.protocol.find(x => x.feeBps === f).confirmation;
  return new Map([
    ...summaryPairs('base', conf),
    ...summaryPairs('delay.oneFrame', d.latency.delay1Close.confirmation),
    ...summaryPairs('delay.nextOpen', d.latency.delay1Open.confirmation),
    ...summaryPairs('delay.twoFrames', d.latency.delay2Close.confirmation),
    ...d.halfSpread.flatMap(h => summaryPairs(`halfSpread.${h.halfSpreadBps}`, half(h.halfSpreadBps))),
    ...summaryPairs('rangeLinked', d.rangeLinked.confirmation),
    ...d.fees.fixedTradeSet.flatMap(f => summaryPairs(`fixedFee.${f.feeBps}`, fixed(f.feeBps))),
    ...d.fees.protocol.flatMap(f => summaryPairs(`ruleFee.${f.feeBps}`, rule(f.feeBps))),
    ['fixedFeeBreakEvenBps', d.fees.breakEven.sameFrame.confirmation.feeBps],
    ['roundTrips.count', tc.summary.trades],
    ['roundTrips.BTC', tc.summary.byAsset.BTC.trades],
    ['roundTrips.LINK', tc.summary.byAsset.LINK.trades],
    ['roundTrips.netPct', tc.summary.netPct],
    ['roundTrips.maxGapToWindowReturn', d.trades.checks.tradeSumVsReturnMaxDiff.confirmation],
    ['topTrades.netPct', tc.summary.top.pnlPct],
    ['topTrades.shareOfNet', tc.summary.top.share],
    ['episodes.count', tc.episodes.count],
    ['episodes.positive', tc.episodes.positive],
    ['episodes.deep.count', tc.episodes.deep.count],
    ['episodes.deep.netPct', tc.episodes.deep.pnlPct],
    ['episodes.deep.shareOfNet', tc.episodes.deep.share],
    ...conf.perWindow.flatMap(w => [[`perWindow.${w.index}.r`, w.r], [`perWindow.${w.index}.fills`, w.fills]]),
  ]);
}

// Every name both sides have, in PR #18's order. A name only one side has is not a shared figure and is left out.
export function crossCheck(stress, diagnostics) {
  const ours = ourFigures(diagnostics);
  const pairs = [...theirFigures(stress)].filter(([name]) => ours.has(name))
    .map(([name, theirs]) => ({name, theirs, ours: ours.get(name), same: Object.is(theirs, ours.get(name))}));
  const differing = pairs.filter(x => !x.same);
  return {compared: pairs.length, same: pairs.length - differing.length,
    largestDifference: Math.max(0, ...differing.map(x => Math.abs(x.theirs - x.ours))), pairs};
}

// The comparison belongs to these diagnostics only while every "ours" in it is still what diagnostics.json says.
export function stressCheckMatches(diagnostics, check) {
  if (!check || check.format !== FORMAT || !Array.isArray(check.pairs) || !check.pairs.length) return false;
  const ours = ourFigures(diagnostics);
  return check.pairs.every(x => ours.has(x.name) && Object.is(ours.get(x.name), x.ours));
}

function parse(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') { options.write = true; continue; }
    const key = {'--stress': 'stress', '--commit': 'commit', '--rerun': 'rerun'}[argv[i]];
    if (!key || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    options[key] = argv[++i];
  }
  if (!options.stress || !/^[0-9a-f]{40}$/.test(options.commit ?? '')) throw new Error('--stress <file> and --commit <full sha> are required');
  return options;
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  const options = parse(process.argv.slice(2));
  const bytes = readFileSync(resolve(options.stress));
  const diagnostics = JSON.parse(readFileSync(join(REPOSITORY, 'research/results/diagnostics.json'), 'utf8'));
  const result = crossCheck(JSON.parse(bytes.toString('utf8')), diagnostics);
  const record = {format: FORMAT, date: new Date().toISOString().slice(0, 10),
    source: {pullRequest: 18, commit: options.commit, file: 'research/results/holdout-r-stress-values.json',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      script: 'research/heldout-r-stress-values.mjs', simulator: 'research/fastsim-stress.mjs',
      rerunEqualsFile: options.rerun ? readFileSync(resolve(options.rerun)).equals(bytes) : null,
      storeManifestSha256Same: JSON.parse(bytes.toString('utf8')).data?.manifestSha256 === diagnostics.data.manifestSha256},
    diagnostics: 'research/results/diagnostics.json', ...result};
  for (const x of result.pairs) console.log(`${x.same ? 'same' : 'DIFFERENT'}  ${x.name}  ${x.theirs}  ${x.ours}`);
  console.log(`compared ${result.compared}, same ${result.same}, largest difference ${result.largestDifference}` +
    `${options.rerun ? `; rerun equals the committed file: ${record.source.rerunEqualsFile}` : ''}`);
  if (options.write) writeFileSync(join(REPOSITORY, OUT), JSON.stringify(record, null, 1) + '\n');
}
