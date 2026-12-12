// Fill-stress variants of research/fastsim.mjs, for diagnostics on data already seen (research/heldout-r-stress-values.mjs).
// Not part of the protocol, the exploration study or the held-out test, and not engine-checked: the engine has no
// delay and no per-minute fill price.
//
// It is NOT a copy. At import it reads research/fastsim.mjs as committed, applies the few exact text replacements in
// PATCHES below (each must match exactly once, or the import throws), and imports the result. So the variant cannot
// drift from the simulator: a change to a patched line makes the import fail. With no `stress` option the patched
// simulator does the same arithmetic in the same order as research/fastsim.mjs (research/fastsim-stress.test.mjs
// compares them on synthetic windows), and the stress script also reproduces the exploration's recorded returns.
//
// simulate(market, prepared, setting, costs, {stress}) takes, in `stress` (all optional):
//   delay:  trades decided at decision frame i are made at shared frame i + delay instead. A decision whose delayed
//           frame is not before the next decision frame, or is the window's last frame, makes no trade (counted in
//           skippedFills). The completion frame still closes everything at that frame.
//   price:  (a, i, side) => the fill price before slippage, for asset a (0 BTC, 1 LINK), shared frame i, side 'buy'
//           or 'sell'. Default: close x (1 +- the half-spread of `costs`).
//   feeBps: the fee charged at each fill. Default: the fee of `costs`.
//   trades: an array; each fill is pushed to it as {side, a, i, ...}.
// Decisions (the buy test) always use `costs` as given, so with price or feeBps the trades are those the rule takes
// at `costs`, and only what they are filled at changes. Hold-through, stop loss and detail runs are refused.
import {readFileSync} from 'node:fs';

const SOURCE = new URL('./fastsim.mjs', import.meta.url);
const WINDOWS = new URL('./windows.mjs', import.meta.url).href;

export const PATCHES = Object.freeze([
  ["import {MINUTE, DAY, lowerBound} from './windows.mjs';",
    `import {MINUTE, DAY, lowerBound} from ${JSON.stringify(WINDOWS)};\nlet stress = null;`],
  ['function run(prepared, s, c, detail) {\n',
    'function run(prepared, s, c, detail) {\n' +
    '  const st = stress ?? {}, delay = st.delay ?? 0, log = st.trades ?? null;\n' +
    '  const fillFee = st.feeBps === undefined ? c.fee : st.feeBps / 10000, fillFeeUp = 1 + fillFee;\n' +
    '  let skippedFills = 0;\n'],
  ['  const exitPrice = (a, i) => mids[a][i] * sellFactor * sellSlip;\n',
    '  const exitPrice = (a, i) => mids[a][i] * sellFactor * sellSlip;\n' +
    "  const fillSell = st.price ? (a, i) => st.price(a, i, 'sell') * sellSlip : exitPrice;\n" +
    "  const fillBuy = st.price ? (a, i) => st.price(a, i, 'buy') * buySlip : (a, i) => mids[a][i] * buyFactor * buySlip;\n"],
  ['    const notional = qty[a] * exitPrice(a, i), cost = notional * fee;\n',
    '    const notional = qty[a] * fillSell(a, i), cost = notional * fillFee;\n' +
    "    if (log) log.push({side: 'sell', a, i, qty: qty[a], proceeds: notional - cost});\n"],
  ['    const notional = total / feeUp;\n', '    const notional = total / fillFeeUp;\n'],
  ['    qty[a] += notional / (mids[a][i] * buyFactor * buySlip); basis[a] += total;\n',
    '    qty[a] += notional / fillBuy(a, i); basis[a] += total;\n' +
    "    if (log) log.push({side: 'buy', a, i, total});\n"],
  ['    if (!s.holdThrough) {\n',
    '    if (delay > 0) {\n' +
    '      const f = i + delay, next = k + 1 < decisions ? schedule[k + 1] : n - 1;\n' +
    '      if (f < n - 1 && f < next) {\n' +
    '        sell(0, f); sell(1, f);\n' +
    '        const budget = cash * allocation;\n' +
    '        if (wantsBuy(0, k)) buy(0, f, budget);\n' +
    '        if (wantsBuy(1, k)) buy(1, f, budget);\n' +
    '      } else skippedFills++;\n' +
    '    } else if (!s.holdThrough) {\n'],
  ['  if (detail) { result.maxDrawdownPct = maxDrawdown; result.exposure = {BTC: heldBTC / n, LINK: heldLINK / n}; }\n',
    '  if (detail) { result.maxDrawdownPct = maxDrawdown; result.exposure = {BTC: heldBTC / n, LINK: heldLINK / n}; }\n' +
    '  if (stress) result.skippedFills = skippedFills;\n'],
  ['  plan(market, prepared, s, c);\n  return run(prepared, s, c, options?.detail === true);\n',
    '  plan(market, prepared, s, c);\n' +
    '  const given = options?.stress ?? null;\n' +
    "  if (given && (s.holdThrough || s.stopLossBps !== 0 || options?.detail)) fail('stress: no hold-through, stop loss or detail');\n" +
    "  if (given?.delay !== undefined && !(Number.isInteger(given.delay) && given.delay >= 0)) fail('stress: delay must be a whole number of frames');\n" +
    '  stress = given;\n' +
    '  try { return run(prepared, s, c, options?.detail === true); } finally { stress = null; }\n'],
]);

// The patched source; throws unless every replacement matches exactly once.
export function patchedSource(source = readFileSync(SOURCE, 'utf8')) {
  let text = source;
  for (const [from, to] of PATCHES) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`fastsim-stress: expected one match in research/fastsim.mjs, found ${count}: ${JSON.stringify(from.slice(0, 60))}`);
    text = text.replace(from, () => to);
  }
  return text;
}

const variant = await import(`data:text/javascript;base64,${Buffer.from(patchedSource()).toString('base64')}`);
export const simulate = variant.simulate;
