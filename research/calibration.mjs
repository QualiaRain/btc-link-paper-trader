#!/usr/bin/env node
// How often does each of the protocol's tests pass when there is nothing to find, and how often does it find a
// real mean? (research/PROTOCOL.md, "What the tests can and cannot do (measured on simulated data, before any real
// data)", as amended by Amendment 2.) This script simulates window returns, runs the statistics of
// research/stats.mjs on them exactly as the study runs them, counts the passes, records the counts in
// research/calibration.json and writes the protocol's two tables from that file. Everything is simulated from
// seeded generators: no market data is read, no clock and no thread count enters a result, and two runs with the
// same options write the same file. Nothing here places or models an order.
//
//   node research/calibration.mjs [--write | --rewrite-protocol] [--quick] [--threads T] [--nominees N]
//                                 [--studies N] [--resamples R] [--x-studies N] [--x-resamples R]
//                                 [--l-studies N] [--l-resamples R] [--pooled-studies N] [--pooled-resamples R]
//                                 [--settings S]
//
//   (no option)          the default measurement below; prints both tables and writes nothing.
//   --write              the same measurement, then writes research/calibration.json and rewrites the two blocks of
//                        research/PROTOCOL.md between <!-- calibration:sizes:start/end --> and
//                        <!-- calibration:power:start/end --> from that file, through formatBlocks (json -> markdown).
//                        Nothing else in PROTOCOL.md changes. Refused together with --quick or --settings.
//   --rewrite-protocol   measures nothing: rewrites the two blocks from the research/calibration.json on disk.
//   --quick              a fast look at the same tables on tiny samples (QUICK below; about ten seconds on four
//                        cores). Its figures are far too noisy to quote.
//   --threads T          worker threads (default: up to 4). No figure depends on T.
//   --nominees N         simulated nominees per row for the two 24-window columns (default 20,000). The power table
//                        uses N / 4 (rounded down).
//   --studies N          simulated studies per row for the search column of family P, H or R, 3,360 settings
//                        (default 2,000).
//   --resamples R        resamples per study in that column (default 400; the protocol's study uses 10,000).
//   --x-studies N        studies per row for the family X column, 2,400 settings (default 2,000).
//   --x-resamples R      resamples per study in that column (default 400).
//   --l-studies N        studies per row for the family L column, 720 settings (default 2,000).
//   --l-resamples R      resamples per study in that column (default 400).
//   --pooled-studies N   studies per row for the pooled search column, 13,200 settings (default 800).
//   --pooled-resamples R resamples per study in that column (default 400).
//                        The power table uses a quarter of each column's studies (rounded down).
//   --settings S         one search column at S settings in place of the four (print only), e.g. another width.
//
// Cost of the default measurement, measured on this machine (4 cores, Node 22): about 2.6 to 2.9 ns per setting x
// window x resample in the search, 2.3 ms per confirmation p-value and 2.5 ms per buy-and-hold reading (10,000 resamples
// each), about 0.1 s to simulate a 13,200-setting study. The default measurement that wrote calibration.json (with
// the X and L columns of Amendment 3) took 44.9 minutes on four cores; Amendment 2's, without them, took 43.7 with
// other work on the machine. The pooled column has fewer studies than the family columns for that reason alone.
//
// THE TESTS MEASURED, as the protocol defines them and research/stats.mjs computes them:
//   Search columns      searchAdjustedP over every setting of a simulated study (every setting is eligible: every
//                       simulated setting has 50 valid windows and at most half of them without a trade), with the
//                       protocol's fixed resampling seed 20261118 for every study, as the study uses it. A study
//                       passes when p < 0.05. Four widths, every width at which the study reports a search-adjusted
//                       p-value (Amendment 3 added the two family widths Amendment 2 left unmeasured): 3,360 settings
//                       (family P, H or R, which have that many each), 2,400 (family X), 720 (family L) and 13,200
//                       (all families pooled), in that order. Every column draws the same resampled windows because
//                       searchAdjustedP's draws depend only on the seed and the number of windows.
//                       READING TAKEN (Amendment 3): the X and L columns are SLICES of the same simulated studies as
//                       the other two columns, not separate simulated studies. Study i of a row is one simulated
//                       series of settings; the 720-setting column searches its first 720 settings, the 2,400 its
//                       first 2,400, the 3,360 its first 3,360 and the pooled column all 13,200. The generator is
//                       sequential, so a study simulated at 3,360 settings (beyond the pooled column's count) holds
//                       exactly the first 3,360 settings a wider one would. In the simulated design every cluster is
//                       independent and alike, so which settings a family occupies does not matter, only how many
//                       there are and how they fall into clusters: from the start of a study, 2,400 settings are 96
//                       clusters of 25 and 720 are 28 clusters of 25 and one of 20 (as 3,360 are 134 and one of 10).
//                       The power table's strong setting (setting 7) is in every slice. Chosen because each new
//                       column then has as many studies as the 3,360 column (2,000 per row, 500 per mean in the power
//                       table) for the search alone, with no new simulated data, and because the four columns already
//                       measured (Amendment 2) reproduce exactly: same studies, same seeds, same counts. A
//                       consequence: the four search columns are not independent samples of one another. Each cell's
//                       standard error is right for that cell; a difference between two columns of one row is
//                       measured on paired studies.
//                       READING TAKEN: 50 valid windows for every simulated setting, as the protocol's own sentence
//                       on this design says ("clusters of 25 near-identical settings over 50 windows"). In the study
//                       window 0 is refused for every setting of families P, H, R and X ("those families have at
//                       most 49 design windows", PROTOCOL.md, Windows), and Reading 7 keeps it as a column a
//                       resample can draw that adds nothing. So for 4 of the 5 families the simulated design has
//                       one window more than the study's (every setting of the 3,360 and 2,400 columns, and 12,480
//                       of the pooled column's 13,200; family L's 720 have all 50 in the study too); the footnote
//                       under the table says so.
//   Confirmation column confirmationP with its 10,000 resamples and the protocol's seed, on one simulated nominee
//                       over 24 windows. It passes as the protocol's "confirmed at default costs" does with k = 5
//                       nominees: at least 20 valid windows (all 24 are valid here), mean > 0 and p < 0.05 / 5.
//   Reading column      buyAndHoldReading with k = 5 (so p < 0.01), at least 20 valid windows, 10,000 resamples,
//                       the protocol's seed: the column counts "yes".
//   Fewer resamples than the protocol's 10,000 in the search columns: a study's p-value from R resamples is the
//   share of R resampled maxima at least the observed one, an unbiased estimate of the p-value of infinitely many
//   resamples, and "p < 0.05" then holds in ceil(0.05 R) / (R + 1) of studies whose exact p-value is uniform
//   (4.99% at R = 400). The resampling noise widens the line between pass and fail by about one percentage point
//   of p; it does not move the share by more than a fraction of its standard error unless the exact p-values
//   crowd around 0.05, and it is part of what the binomial standard error describes. Checked once at 3,360
//   settings on the first studies of four rows (a scratch run of tableStudy and searchAdjustedP, not part of this
//   command): 400 and 10,000 resamples gave the same decision in 100 of 100 bell-shaped studies (4 passes each),
//   100 of 100 left-skewed -1.75 (2 each), 99 of 100 in runs (14 and 13 passes) and 48 of 50 regimes-4 (23 each).
//
// THE SIMULATED RETURNS. Returns are in units of one standard deviation of a setting's window returns; a true
// mean is exactly 0 in every row of the first table (rows below in its order; `id` is the key in the json).
//   bell             independent standard normal returns: shape(x) = x of a standard normal driver x.
//   left-0.95        independent, a shifted lognormal with the long tail on the losses:
//   left-1.75          shape(x) = -(exp(sigma x) - exp(sigma^2 / 2)) / sqrt((exp(sigma^2) - 1) exp(sigma^2)),
//                      mean exactly 0 and standard deviation exactly 1; sigma 0.3 has skewness -0.95 and sigma 0.5
//                      has -1.75.
//   right+0.95       the same with sigma 0.3 and the long tail on the gains (skewness +0.95).
//   idle             independent bell-shaped returns in which exactly half of the windows (rounded down), each
//                    set of that size equally likely, return exactly 0 (no trade): the largest idle share the
//                    eligibility rule allows. Mean 0, standard deviation 1 / sqrt(2).
//   runs             the driver is a stationary first-order autoregression across windows,
//   runs-left-0.95     x[w] = g x[w-1] + sqrt(1 - g^2) z[w], x[0] standard normal, with g chosen so that the
//   runs-left-1.75     RETURNS (after the shape) have lag-1 autocorrelation exactly 0.2: g = 0.2 for the bell
//                      shape, g = log(1 + 0.2 (exp(sigma^2) - 1)) / sigma^2 for the lognormal ones (0.2073 and
//                      0.2210). The autocorrelation at lag j is about 0.2^j: runs fade within a window or two.
//   regimes-4        regimes: a good or bad state s[w] in {+1, -1}, s[0] equally likely either way, kept from one
//   regimes-8          window to the next with probability q and switched otherwise, so a stretch in one state
//                      lasts 1 / (1 - q) windows on average (geometric): q = 3/4 for 4 windows, q = 7/8 for 8.
//                      The return is a s[w] + sqrt(1 - a^2) z[w], z independent standard normal noise, with
//                      a^2 = 0.2 / (2q - 1) (a = 0.632 and 0.516): mean exactly 0 (the two states are equally
//                      likely at every window), standard deviation 1, lag-1 autocorrelation exactly 0.2 as in the
//                      runs rows, and autocorrelation 0.2 (2q - 1)^(j - 1) at lag j (0.1 and 0.15 at lag 2): the
//                      same first lag, much longer memory.
//   rising           a rising market: a rule with bell-shaped independent returns and no timing value, held 40%
//                    in the market. Only the two 24-window columns apply (the protocol defines this row as "that
//                    same simulated rule"); its search cells are "does not apply" in the json and a dash in the table.
// The search design (every row but the last): a study is `settings` series over 50 windows in clusters of 25
// near-identical settings (3,360 = 134 clusters of 25 and one of 10; 2,400 = 96 clusters of 25; 720 = 28 clusters of
// 25 and one of 20; 13,200 = 528 clusters of 25). Clusters are independent. Within a cluster each setting's driver
// is sqrt(0.95) x (the cluster's driver) + sqrt(0.05) x (its own driver), each driver the row's process above, so
// two settings of a cluster correlate about 0.95; a cluster's idle windows are shared. In the regimes rows a cluster shares its states and the noise is mixed so that two
// settings of a cluster again correlate exactly 0.95: noise = sqrt(c) x (the cluster's) + sqrt(1 - c) x (its own)
// with c = (0.95 - a^2) / (1 - a^2).
// The confirmation design: one nominee's returns e over 24 windows, the row's process above.
// The reading column (PROTOCOL.md: "each row's returns, scaled to a standard deviation of 3%, are added to 40% of
// a comparison account that gains 6% a window with a standard deviation of 15%"): in percent per window,
//   r[w] = 0.4 b[w] + (3 / sd) e[w],  b[w] = 6 + 15 z'[w],
// with sd the row's true standard deviation (1, or 1 / sqrt(2) for idle) and z'[w] standard normal, drawn
// independently for every window and independently of e: b is independent normal per window, with no runs and no
// regimes. The confirmation column tests e itself in every row but the last; in the last it tests r as it is.
// The power table ("How often a real mean is found"): the bell row's own simulated data, with a true mean of 0.25,
// 0.5, 0.75 or 1 standard deviations added to every window of setting 7 (the eighth setting of the first cluster,
// inside every search column's slice) of each study, and to every window of each nominee. "Found" also needs that
// setting to hold the best score, so the search would point at it.
//
// RANDOM NUMBERS. Each simulated dataset has its own generator: xoshiro128** (128-bit state, period 2^128 - 1)
// started from a state hashed from (SEED, purpose 'study' or 'nominee', the row's id, the dataset's index); see
// datasetRandom. A study and the nominee of the same row and index are therefore different data; the same row and
// index give the same data in every run, at every width and with a mean added or not (which pairs the power table
// with the first row). The streams are not laid out end to end as the Amendment 1 measurement's were: a run reads
// about 2^34 numbers, more than mulberry32's whole 2^32 cycle. Starting points hashed into a cycle of 2^128 make
// any overlap between two datasets' stretches less likely than about 2^-70. Normal draws use the log-and-cosine
// transform of two uniform draws (gaussian). The resampling inside research/stats.mjs uses its own mulberry32
// stream from the protocol's seed 20261118, the same for every study and nominee, exactly as in the study.
//
// KEPT FROM THE AMENDMENT 1 MEASUREMENT (end of this file): 300 settings, eight rows, two confirmation levels and
// the first version's retired statistics for contrast (calibrate, formatCalibration, runTask, makeStudy,
// makeNominee, ROWS, SEARCH, CONFIRMATION, LIMITS, DETECTION_MEANS). Amendment 2 replaced that table; the code stays
// only because research/stats.test.mjs still tests it. It writes nothing and the command line no longer runs it.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {searchAdjustedP, confirmationP, buyAndHoldReading, tTestGreaterP, mulberry32} from './stats.mjs';

export const SEED = 20261118;   // the data seed; also the resampling seed of research/stats.mjs
export const SEARCH = Object.freeze({settings: 300, clusterSize: 25, windows: 50, correlation: 0.95, level: 0.05});
export const CONFIRMATION = Object.freeze({windows: 24, levels: Object.freeze([0.01, 0.05])});
export const STRONG_SETTING = 7;   // the one setting given a true mean in the power (detection) table
export const DETECTION_MEANS = Object.freeze([0.3, 0.5, 0.75, 1]);   // Amendment 1's detection table

// The rows of the Amendment 1 table (kept: research/stats.test.mjs). The first eight rows of TABLE_ROWS are these.
export const ROWS = Object.freeze([
  {label: 'Independent, bell-shaped'},
  {label: 'Left-skewed (skewness -0.95)', sigma: 0.3, sign: -1},
  {label: 'Left-skewed (skewness -1.75)', sigma: 0.5, sign: -1},
  {label: 'Right-skewed (skewness +0.95)', sigma: 0.3},
  {label: 'Half the windows without a trade', idle: true},
  {label: 'In runs (lag-1 autocorrelation 0.2)', rho: 0.2},
  {label: 'Left-skewed (-0.95) and in runs (0.2)', sigma: 0.3, sign: -1, rho: 0.2},
  {label: 'Left-skewed (-1.75) and in runs (0.2)', sigma: 0.5, sign: -1, rho: 0.2},
].map(row => Object.freeze({sigma: 0, sign: 1, rho: 0, idle: false, ...row})));

// ---------------------------------------------------------------------------------------------------------------
// The protocol's first table as amended (Amendment 2). `sd` is the true standard deviation of a row's returns (the
// reading column rescales by it); `table` is the label printed in PROTOCOL.md.
const tableRow = (id, base, table, extra = {}) => Object.freeze({sigma: 0, sign: 1, rho: 0, idle: false, ...base, id, table, sd: 1, ...extra});
export const TABLE_ROWS = Object.freeze([
  tableRow('bell', ROWS[0], 'Independent, bell-shaped'),
  tableRow('left-0.95', ROWS[1], 'Independent, left-skewed (skewness -0.95)'),
  tableRow('left-1.75', ROWS[2], 'Independent, left-skewed (skewness -1.75)'),
  tableRow('right+0.95', ROWS[3], 'Independent, right-skewed (skewness +0.95)'),
  tableRow('idle', ROWS[4], 'Independent, half the windows without a trade', {sd: Math.SQRT1_2}),
  tableRow('runs', ROWS[5], 'In runs (lag-1 autocorrelation 0.2), bell-shaped'),
  tableRow('runs-left-0.95', ROWS[6], 'In runs (0.2), left-skewed (-0.95)'),
  tableRow('runs-left-1.75', ROWS[7], 'In runs (0.2), left-skewed (-1.75)'),
  tableRow('regimes-4', {label: 'Regimes, stretches of 4 windows on average', rho: 0.2, regime: Object.freeze({stretch: 4})},
    'Regimes (lag-1 autocorrelation 0.2), stretches of 4 windows on average'),
  tableRow('regimes-8', {label: 'Regimes, stretches of 8 windows on average', rho: 0.2, regime: Object.freeze({stretch: 8})},
    'Regimes (0.2), stretches of 8 windows on average'),
  tableRow('rising', {label: 'A rising market'}, 'A rising market (bell-shaped, no timing value, 40% invested)', {rising: true}),
]);
// The search columns, in the order the tables print them: the families from the widest to the narrowest, then all
// of them pooled. Every column searches the first `settings` settings of the same simulated studies (header).
export const WIDTHS = Object.freeze([
  Object.freeze({name: 'family P, H or R', settings: 3360}),
  Object.freeze({name: 'family X', settings: 2400}),
  Object.freeze({name: 'family L', settings: 720}),
  Object.freeze({name: 'all families pooled', settings: 13200}),
]);
export const NOMINEES = Object.freeze({windows: 24, k: 5, minValidWindows: 20, resamples: 10000});
export const COMPARISON = Object.freeze({share: 0.4, mean: 6, sd: 15, ruleSd: 3});   // percent per window
export const POWER_MEANS = Object.freeze([0.25, 0.5, 0.75, 1]);   // standard deviations per window
// Studies and resamples per search column, in the order of WIDTHS.
export const DEFAULTS = Object.freeze({nominees: 20000, search: Object.freeze([
  Object.freeze({studies: 2000, resamples: 400}), Object.freeze({studies: 2000, resamples: 400}),
  Object.freeze({studies: 2000, resamples: 400}), Object.freeze({studies: 800, resamples: 400})])});
export const QUICK = Object.freeze({nominees: 120, search: Object.freeze([
  Object.freeze({studies: 8, resamples: 100}), Object.freeze({studies: 8, resamples: 100}),
  Object.freeze({studies: 8, resamples: 100}), Object.freeze({studies: 4, resamples: 50})])});
// How `settings` settings fall into clusters from the start of a study, e.g. '28 clusters of 25 and one of 20'.
export function clusterLayout(settings, size = SEARCH.clusterSize) {
  const whole = Math.floor(settings / size), rest = settings % size;
  return [whole ? `${thousands(whole)} cluster${whole === 1 ? '' : 's'} of ${size}` : '', rest ? `${whole ? 'one' : 'a cluster'} of ${rest}` : '']
    .filter(Boolean).join(' and ');
}
// The reading taken for the search columns (header, Amendment 3), as the record states it.
export function columnsReading(search) {
  const widths = [...new Set(search.map(w => w.settings))].sort((a, b) => a - b), widest = widths.at(-1);
  return `Every search column searches the first settings of the same simulated studies: study i of a row is one ` +
    `series of settings, simulated as wide as the widest column that uses it (${thousands(widest)} settings at most)` +
    (widths.length > 1 ? `, and the column${widths.length > 2 ? 's' : ''} of ${listing(widths.slice(0, -1).map(thousands))} settings ` +
      `search${widths.length > 2 ? '' : 'es'} its first ${listing(widths.slice(0, -1).map(thousands))}` : '') +
    `. A family's column is therefore a slice of the simulated studies, not a separate simulated study. From the start of a ` +
    `study, ${listing(widths.map(n => `${thousands(n)} settings are ${clusterLayout(n)}`))}. Every column draws the same ` +
    `resampled windows. The columns are therefore not independent samples of one another: each cell's standard error ` +
    `is right for that cell, and two columns of one row are measured on the same studies.`;
}
const SEARCH_LEVEL = 0.05;
const NOT_APPLICABLE = 'The protocol defines this row for the two 24-window columns only ("the same simulated rule", ' +
  'one nominee held 40% in a rising market); the search columns have no comparison account and were not simulated for it.';

// ---------------------------------------------------------------------------------------------------------------
// Simulated returns.

// Standard normal draws from pairs of uniform draws (the log and cosine transform).
export const gaussian = random => () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// driver -> return with mean 0 and standard deviation 1 (see the header).
export function shapeOf({sigma = 0, sign = 1}) {
  if (!sigma) return x => x;
  const v = Math.exp(sigma * sigma), centre = Math.sqrt(v), spread = Math.sqrt((v - 1) * v);
  return x => sign * (Math.exp(sigma * x) - centre) / spread;
}

// Skewness of the returns of a row, by construction: sign * (v + 2) sqrt(v - 1) with v = exp(sigma^2).
export const skewnessOf = ({sigma = 0, sign = 1}) => (sigma ? sign * (Math.exp(sigma * sigma) + 2) * Math.sqrt(Math.exp(sigma * sigma) - 1) : 0);

// The driver's autoregression coefficient g that gives the returns a lag-1 autocorrelation of rho. Two unit
// normals with correlation g, each passed through exp(sigma x), correlate (exp(g sigma^2) - 1) / (exp(sigma^2) - 1).
export const driverCoefficient = ({sigma = 0, rho = 0}) => (sigma ? Math.log(1 + rho * (Math.exp(sigma * sigma) - 1)) / (sigma * sigma) : rho);

// A regimes row's parameters (header): stay = q, persistence = 2q - 1 (the states' autocorrelation per lag),
// swing = a, noise = sqrt(1 - a^2), and sharedNoise = c, the noise correlation within a search cluster that makes
// two settings of the cluster correlate `correlation` in all.
export function regimeParameters({rho, regime: {stretch}}, correlation = SEARCH.correlation) {
  if (!(stretch > 1)) throw new RangeError('A regime lasts more than one window on average');
  const stay = 1 - 1 / stretch, persistence = 2 * stay - 1, swing2 = rho / persistence;
  if (!(swing2 >= 0 && swing2 <= correlation)) throw new RangeError('This lag-1 autocorrelation cannot be reached with these stretches');
  return {stay, persistence, swing: Math.sqrt(swing2), noise: Math.sqrt(1 - swing2), sharedNoise: (correlation - swing2) / (1 - swing2)};
}

// The states of a regimes row: +1 or -1, the first equally likely either way, each next one the same as the one
// before with probability `stay`. One uniform draw per window.
export function regimeStates(random, length, stay) {
  const states = new Int8Array(length);
  for (let w = 0; w < length; w++) states[w] = w === 0 ? (random() < 0.5 ? 1 : -1) : (random() < stay ? states[w - 1] : -states[w - 1]);
  return states;
}

// A stationary standard normal series with lag-1 autocorrelation g.
function driver(normal, length, g) {
  const series = new Float64Array(length), fresh = Math.sqrt(1 - g * g);
  for (let w = 0; w < length; w++) series[w] = w ? g * series[w - 1] + fresh * normal() : normal();
  return series;
}

// Which windows are idle: exactly half of them (rounded down), each set of that size equally likely.
function idleWindows(random, length) {
  const order = Array.from({length}, (_, w) => w), idle = new Uint8Array(length);
  for (let i = 0; i < length >> 1; i++) {
    const j = i + Math.floor(random() * (length - i));
    [order[i], order[j]] = [order[j], order[i]];
    idle[order[i]] = 1;
  }
  return idle;
}

// One setting's no-skill returns from a uniform generator; `mean` (in standard deviations) is added to every
// window. This is the confirmation design; simulatedStudy below builds the search design from the same parts.
export function simulatedReturns(row, random, length, mean = 0) {
  if (row.regime) {
    const {stay, swing, noise} = regimeParameters(row), states = regimeStates(random, length, stay), normal = gaussian(random);
    return Float64Array.from(states, s => swing * s + noise * normal() + mean);
  }
  const shape = shapeOf(row), idle = row.idle ? idleWindows(random, length) : null;
  return driver(gaussian(random), length, driverCoefficient(row)).map((x, w) => (idle?.[w] ? 0 : shape(x)) + mean);
}

// One simulated study: `settings` series of `windows` returns in clusters of `clusterSize`. strongMean is
// added to every window of STRONG_SETTING only. Settings are drawn one after another, so the first S settings of
// a wider study are the S settings of a study of width S from the same generator.
export function simulatedStudy(row, random, {settings = SEARCH.settings, clusterSize = SEARCH.clusterSize,
  windows = SEARCH.windows, correlation = SEARCH.correlation, strongMean = 0} = {}) {
  const normal = gaussian(random), returns = [];
  if (row.regime) {
    const {stay, swing, noise, sharedNoise} = regimeParameters(row, correlation);
    const shared = noise * Math.sqrt(sharedNoise), own = noise * Math.sqrt(1 - sharedNoise);
    let states, common;
    for (let c = 0; c < settings; c++) {
      if (c % clusterSize === 0) {
        states = regimeStates(random, windows, stay);
        common = Float64Array.from({length: windows}, normal);
      }
      const mean = c === STRONG_SETTING ? strongMean : 0, series = new Float64Array(windows);
      for (let w = 0; w < windows; w++) series[w] = swing * states[w] + shared * common[w] + own * normal() + mean;
      returns.push(series);
    }
    return returns;
  }
  const shape = shapeOf(row), g = driverCoefficient(row);
  const shared = Math.sqrt(correlation), own = Math.sqrt(1 - correlation);
  let cluster, idle;
  for (let c = 0; c < settings; c++) {
    if (c % clusterSize === 0) {
      idle = row.idle ? idleWindows(random, windows) : null;
      cluster = driver(normal, windows, g);
    }
    const mean = c === STRONG_SETTING ? strongMean : 0;
    returns.push(driver(normal, windows, g).map((x, w) => (idle?.[w] ? 0 : shape(shared * cluster[w] + own * x)) + mean));
  }
  return returns;
}

// ---------------------------------------------------------------------------------------------------------------
// Random streams of the Amendment 2 measurement (header, "Random numbers").

// xoshiro128** (Blackman and Vigna) from four 32-bit state words, not all zero; uniform doubles in [0, 1) with
// 32 bits of resolution, like mulberry32.
const rotl = (x, k) => (x << k) | (x >>> (32 - k));
export function xoshiro128ss(words) {
  let [a, b, c, d] = words.map(w => w | 0);
  if (!(a | b | c | d)) throw new RangeError('xoshiro128** needs a state that is not all zero');
  return () => {
    const result = Math.imul(rotl(Math.imul(b, 5), 7), 9), t = b << 9;
    c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = rotl(d, 11);
    return (result >>> 0) / 4294967296;
  };
}

// MurmurHash3's 32-bit finalizer (a bijection on 32-bit words) and FNV-1a for the row ids.
const fmix32 = h => {
  h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
  return (h ^ (h >>> 16)) >>> 0;
};
const fnv1a = text => { let h = 0x811C9DC5; for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193); return h >>> 0; };

// The starting state of dataset `index` of row `id` for `purpose` ('study' or 'nominee'): word j (0 to 3) is
// h = fmix32(golden ratio x (j + 1)), then h = fmix32(h xor v) for v = SEED, fnv1a(purpose), fnv1a(id), index.
export function datasetState(purpose, id, index) {
  if (!Number.isInteger(index) || index < 0 || index > 0xFFFFFFFF) throw new RangeError('A dataset index is an unsigned 32-bit integer');
  const words = [SEED, fnv1a(purpose), fnv1a(id), index];
  return [0, 1, 2, 3].map(j => words.reduce((h, v) => fmix32((h ^ v) >>> 0), fmix32((Math.imul(0x9E3779B9, j + 1)) >>> 0)));
}
export const datasetRandom = (purpose, id, index) => xoshiro128ss(datasetState(purpose, id, index));

const rowIndex = row => {
  const index = typeof row === 'string' ? TABLE_ROWS.findIndex(r => r.id === row) : row;
  if (!TABLE_ROWS[index]) throw new RangeError(`No such table row: ${row}`);
  return index;
};

// Study `index` of a table row (by position or id): `settings` settings over 50 windows; strongMean as in
// simulatedStudy. The rising-market row has no search design.
export function tableStudy(row, index, {settings = WIDTHS[0].settings, strongMean = 0} = {}) {
  const spec = TABLE_ROWS[rowIndex(row)];
  if (spec.rising) throw new RangeError(NOT_APPLICABLE);
  return simulatedStudy(spec, datasetRandom('study', spec.id, index), {settings, strongMean});
}

// Nominee `index` of a table row: e, the row's returns over 24 windows (with `mean` added); b, the comparison
// account (percent); r = 0.4 b + (3 / sd) e (percent), the reading column's series; tested, the series the
// confirmation column tests (r in the rising-market row, e in every other).
export function tableNominee(row, index, mean = 0) {
  const spec = TABLE_ROWS[rowIndex(row)], random = datasetRandom('nominee', spec.id, index);
  const e = simulatedReturns(spec, random, NOMINEES.windows, mean), normal = gaussian(random);
  const b = Float64Array.from({length: NOMINEES.windows}, () => COMPARISON.mean + COMPARISON.sd * normal());
  const scale = COMPARISON.ruleSd / spec.sd, r = e.map((v, w) => COMPARISON.share * b[w] + scale * v);
  return {e, b, r, tested: spec.rising ? r : e};
}

// ---------------------------------------------------------------------------------------------------------------
// Counting (Amendment 2). A part is one of
//   {part: 'search', row, from, to, mean, widths: [{settings, resamples, studies}]}: studies from..to-1 of a row,
//     each run at every width whose `studies` exceeds its index, on one simulated study of the widest such width;
//   {part: 'nominees', row, from, to, mean, reading}: nominees from..to-1, the confirmation column and, when
//     `reading`, the buy-and-hold reading.
// mean 0 is the first table; any other mean is the power table (bell row only).

const everySetting = new Map();
const settingIndices = settings => {
  if (!everySetting.has(settings)) everySetting.set(settings, Array.from({length: settings}, (_, c) => c));
  return everySetting.get(settings);
};

export function runPart({part, row, from, to, mean = 0, widths = [], reading = false}) {
  if (part === 'search') {
    const tally = widths.map(() => ({total: 0, count: 0, found: 0}));
    for (let index = from; index < to; index++) {
      const needed = widths.flatMap((width, i) => (index < width.studies ? [i] : []));
      if (!needed.length) continue;
      const widest = Math.max(...needed.map(i => widths[i].settings));
      const study = tableStudy(row, index, {settings: widest, strongMean: mean});
      for (const i of needed) {
        const {settings, resamples} = widths[i];
        const result = searchAdjustedP({returns: settings === widest ? study : study.slice(0, settings), eligible: settingIndices(settings), resamples});
        tally[i].total++;
        if (result.p < SEARCH_LEVEL) { tally[i].count++; if (result.argmax === STRONG_SETTING) tally[i].found++; }
      }
    }
    return {part, tally};
  }
  if (part !== 'nominees') throw new RangeError(`Unknown part ${part}`);
  const tally = {total: 0, confirmation: 0, reading: 0, lag1: 0}, level = 0.05 / NOMINEES.k;
  for (let index = from; index < to; index++) {
    const {b, r, tested} = tableNominee(row, index, mean);
    const test = confirmationP(tested, {resamples: NOMINEES.resamples, seed: SEED});
    tally.total++;
    tally.lag1 += test.lag1;
    if (test.n >= NOMINEES.minValidWindows && test.mean > 0 && test.p < level) tally.confirmation++;
    if (reading && buyAndHoldReading({r, b, k: NOMINEES.k, minValidWindows: NOMINEES.minValidWindows,
      resamples: NOMINEES.resamples, seed: SEED}).reading === 'yes') tally.reading++;
  }
  return {part, tally};
}

// A share of `total` with its standard error (binomial).
export function share(count, total) {
  const value = count / total;
  return {count, total, share: value, se: Math.sqrt(value * (1 - value) / total)};
}

const positiveInteger = (name, value, least = 1) => {
  if (!Number.isInteger(value) || value < least) throw new RangeError(`${name} must be an integer of at least ${least}`);
};

// The whole Amendment 2 measurement; returns the object written to research/calibration.json.
//   nominees   per row for the two 24-window columns; the power table uses nominees / 4 (rounded down)
//   search     one entry per search column: {name, settings, studies, resamples}; the power table uses studies / 4
// Defaults: DEFAULTS above at WIDTHS. Nothing in the result depends on `threads`.
export async function measure({nominees = DEFAULTS.nominees, search = WIDTHS.map((width, i) => ({...width, ...DEFAULTS.search[i]})),
  threads = Math.min(4, availableParallelism()), progress} = {}) {
  positiveInteger('nominees', nominees, 4);
  if (!Array.isArray(search) || !search.length) throw new RangeError('search needs at least one column');
  search = search.map(({name, settings, studies, resamples}) => {
    positiveInteger('settings', settings, SEARCH.clusterSize); positiveInteger('studies', studies, 4); positiveInteger('resamples', resamples);
    return {name: String(name ?? `${settings} settings`), settings, studies, resamples, powerStudies: studies >> 2};
  });
  const powerNominees = nominees >> 2, parts = [];
  // Expected cost of a part, in seconds of one processor (header): used for the progress line only.
  const searchCost = (widths, index) => 0.1 * Math.max(...widths.map(w => (index < w.studies ? w.settings : 0))) / 13200 +
    widths.reduce((sum, w) => sum + (index < w.studies ? 2.6e-9 * w.settings * SEARCH.windows * w.resamples : 0), 0);
  const addSearch = (row, mean, widths, into) => {
    const most = Math.max(...widths.map(w => w.studies));
    for (let from = 0; from < most;) {
      // One study per part while the pooled width runs, then four: about a second of work per part.
      const size = widths.some(w => w.settings > 5000 && from < w.studies) ? 1 : 4, to = Math.min(most, from + size);
      let weight = 0;
      for (let index = from; index < to; index++) weight += searchCost(widths, index);
      parts.push({task: {part: 'search', row, from, to, mean, widths: widths.map(({settings, resamples, studies}) => ({settings, resamples, studies}))}, into, weight});
      from = to;
    }
  };
  const addNominees = (row, mean, total, reading, into) => {
    for (let from = 0; from < total; from += 200)
      parts.push({task: {part: 'nominees', row, from, to: Math.min(total, from + 200), mean, reading}, into,
        weight: (Math.min(total, from + 200) - from) * (reading ? 0.0048 : 0.0023)});
  };
  const searchTally = () => search.map(() => ({total: 0, count: 0, found: 0}));
  const nomineeTally = () => ({total: 0, confirmation: 0, reading: 0, lag1: 0});
  const sizes = TABLE_ROWS.map(row => ({search: row.rising ? null : searchTally(), nominees: nomineeTally()}));
  const power = POWER_MEANS.map(() => ({search: searchTally(), nominees: nomineeTally()}));
  TABLE_ROWS.forEach((row, r) => { if (!row.rising) addSearch(r, 0, search, sizes[r].search); });
  POWER_MEANS.forEach((mean, m) => addSearch(0, mean, search.map(w => ({...w, studies: w.powerStudies})), power[m].search));
  TABLE_ROWS.forEach((row, r) => addNominees(r, 0, nominees, true, sizes[r].nominees));
  POWER_MEANS.forEach((mean, m) => addNominees(0, mean, powerNominees, false, power[m].nominees));
  parts.sort((x, y) => y.weight - x.weight);   // the longest first, so the last few workers finish together
  const results = await runAll(parts.map(p => ({...p.task, weight: p.weight})), threads, progress);
  results.forEach(({part, tally}, i) => {   // in the sorted order, which depends on the options only
    const into = parts[i].into;
    if (part === 'search') tally.forEach((t, w) => { for (const key of ['total', 'count', 'found']) into[w][key] += t[key]; });
    else for (const key of ['total', 'confirmation', 'reading', 'lag1']) into[key] += tally[key];
  });

  const rowDescription = row => {
    if (row.rising) return 'Bell-shaped independent returns e of a rule with no timing value; the confirmation column tests ' +
      `r = ${COMPARISON.share} b + ${COMPARISON.ruleSd} e as it is, the reading column the same r against b.`;
    const parts = [row.regime ? 'regimes' : row.rho ? 'in runs' : 'independent'];
    if (row.sigma) parts.push(`shifted lognormal, sigma ${row.sigma}, skewness ${skewnessOf(row).toFixed(4)}`);
    else parts.push('bell-shaped');
    if (row.idle) parts.push('exactly half of the windows return exactly 0');
    if (row.rho && !row.regime) parts.push(`driver autoregression coefficient ${driverCoefficient(row).toFixed(4)}, lag-1 autocorrelation of the returns ${row.rho}`);
    if (row.regime) {
      const {stay, swing, noise, sharedNoise} = regimeParameters(row);
      parts.push(`state kept with probability ${stay} (stretches of ${row.regime.stretch} windows on average), return ` +
        `${swing.toFixed(4)} x state + ${noise.toFixed(4)} x normal noise, lag-1 autocorrelation ${row.rho}, ` +
        `noise correlation within a search cluster ${sharedNoise.toFixed(4)}`);
    }
    return parts.join('; ');
  };
  const checked = (tally, studies) => tally.map((t, w) => {   // every study counted once
    if (t.total !== studies(search[w])) throw new Error(`Counted ${t.total} studies at ${search[w].settings} settings, expected ${studies(search[w])}`);
    return t;
  });
  return {
    about: 'How often each test of research/PROTOCOL.md passes on simulated returns (sizes: every true mean 0; ' +
      'power: one setting with a true mean). Written by node research/calibration.mjs --write; its header ' +
      'describes every simulated dataset. Shares are count / total, se the binomial standard error.',
    options: {nominees, powerNominees, search, confirmationResamples: NOMINEES.resamples, readingResamples: NOMINEES.resamples},
    seeds: {data: SEED, dataGenerator: 'xoshiro128**, one per dataset, started from datasetState(purpose, row id, index) in research/calibration.mjs',
      resampling: SEED, resamplingNote: 'research/stats.mjs mulberry32 from this seed, the same for every study and nominee, as in the study'},
    design: {
      search: {windows: SEARCH.windows, clusterSize: SEARCH.clusterSize, correlationWithinCluster: SEARCH.correlation,
        level: SEARCH_LEVEL, eligible: 'every setting', passes: 'searchAdjustedP p < 0.05',
        widths: 'the first settings of a wider study are the narrower study; every width draws the same resampled windows',
        columns: columnsReading(search)},
      confirmation: {windows: NOMINEES.windows, k: NOMINEES.k, level: 0.05 / NOMINEES.k, minValidWindows: NOMINEES.minValidWindows,
        passes: 'at least 20 valid windows, mean > 0 and confirmationP p < 0.05 / k'},
      reading: {windows: NOMINEES.windows, k: NOMINEES.k, level: 0.05 / NOMINEES.k, minValidWindows: NOMINEES.minValidWindows, passes: 'buyAndHoldReading says yes',
        series: `r = ${COMPARISON.share} b + (${COMPARISON.ruleSd} / sd) e in percent per window, sd the row's true standard deviation`,
        comparison: {mean: COMPARISON.mean, sd: COMPARISON.sd,
          distribution: 'normal, drawn independently for every window and independently of the rule\'s returns e (no runs, no regimes)'}},
      lag1: 'meanLag1OfTested: the average over a row\'s nominees of the lag-1 autocorrelation (as the score computes it, ' +
        'before the floor at 0) of the 24-window series the confirmation column tested',
      power: {row: 'bell', strongSetting: STRONG_SETTING, means: POWER_MEANS, unit: 'standard deviations of the setting\'s own window returns',
        data: 'the bell row\'s own studies and nominees with the mean added to every window of that setting', found: 'p < 0.05 and that setting holds the best score'},
    },
    sizes: TABLE_ROWS.map((row, r) => ({id: row.id, label: row.table, description: rowDescription(row), sd: row.sd,
      search: row.rising ? search.map(w => ({settings: w.settings, applies: false, why: NOT_APPLICABLE}))
        : checked(sizes[r].search, w => w.studies).map((t, w) => ({settings: search[w].settings, ...share(t.count, t.total)})),
      confirmation: share(sizes[r].nominees.confirmation, sizes[r].nominees.total),
      reading: share(sizes[r].nominees.reading, sizes[r].nominees.total),
      meanLag1OfTested: sizes[r].nominees.lag1 / sizes[r].nominees.total,
      ...(row.regime ? {regime: {stretch: row.regime.stretch, ...regimeParameters(row)}} : {})})),
    power: POWER_MEANS.map((mean, m) => ({mean,
      search: checked(power[m].search, w => w.powerStudies).map((t, w) => ({settings: search[w].settings,
        detected: share(t.count, t.total), found: share(t.found, t.total)})),
      confirmation: share(power[m].nominees.confirmation, power[m].nominees.total)})),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The protocol's two tables, from the json alone (a pure function: the same json gives the same bytes).

const thousands = n => n.toLocaleString('en-US');
// A share in percent ± its standard error; none or all of the datasets are said in words, where the binomial
// standard error would read 0.
const cell = ({count, total, share: value, se}, digits) => (count === 0 ? `0 (none of ${thousands(total)})`
  : count === total ? `100 (all of ${thousands(total)})` : `${(100 * value).toFixed(digits)} ± ${(100 * se).toFixed(digits)}`);
const tableLines = (header, rows) => [`| ${header.join(' | ')} |`, `|${header.map((_, i) => (i ? '--:' : '---')).join('|')}|`,
  ...rows.map(cells => `| ${cells.join(' | ')} |`)];
// Plain paragraphs wrapped at 117 characters, the width of PROTOCOL.md's prose; a `code span` is not broken.
const wrap = text => {
  const lines = [];
  let line = '';
  for (const word of text.replace(/`[^`]*`/g, span => span.replaceAll(' ', '\u00A0')).split(' ').map(w => w.replaceAll('\u00A0', ' '))) {
    if (line && line.length + 1 + word.length > 117) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line].join('\n');
};
const listing = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

export function formatBlocks(json) {
  const {options, design, sizes, power} = json, search = options.search;
  const percentOf = value => `${+(100 * value).toFixed(2)}%`;
  // A name that already gives the width ("300 settings", from --settings) is not followed by it again.
  const searchHeader = width => (/ settings$/.test(width.name) ? `Search, ${width.name}` : `Search, ${width.name} (${thousands(width.settings)} settings)`);
  const regimes = sizes.filter(row => row.regime), runs = sizes.filter(row => /^runs/.test(row.id));
  const lag1 = rows => listing(rows.map(row => row.meanLag1OfTested.toFixed(3)));
  // Studies per search column, e.g. '2,000 at each of 3,360, 2,400 and 720 settings and 800 at 13,200 settings (400
  // resamples each)': consecutive columns with the same counts are named together.
  const studies = key => {
    const groups = [];
    for (const w of search) {
      const last = groups.at(-1);
      if (last && last.count === w[key] && last.resamples === w.resamples) last.settings.push(w.settings);
      else groups.push({count: w[key], resamples: w.resamples, settings: [w.settings]});
    }
    const oneResampling = groups.every(g => g.resamples === groups[0].resamples);
    const resampled = g => ` (${thousands(g.resamples)} resamples each)`;
    return listing(groups.map(g => `${thousands(g.count)} at ${g.settings.length > 1 ? 'each of ' : ''}` +
      `${listing(g.settings.map(thousands))} settings${oneResampling ? '' : resampled(g)}`)) + (oneResampling ? resampled(groups[0]) : '');
  };
  // Every column searches the first settings of the same studies (header, Amendment 3): narrowest to widest.
  const nested = [...new Set(search.map(w => w.settings))].sort((a, b) => a - b);
  const clusters = n => `${thousands(Math.floor(n / design.search.clusterSize))}` +
    `${n % design.search.clusterSize ? ` and one of ${n % design.search.clusterSize}` : ''} in ${thousands(n)}`;
  const slices = nested.length < 2 ? '' : ` Every search column searches the first settings of the same simulated ` +
    `studies, so a family's column is a slice of them, not a separate simulated study: the ${thousands(nested[0])} ` +
    `settings are the first of the ${thousands(nested[1])}` +
    nested.slice(2).map((n, i) => `${i === nested.length - 3 ? ' and' : ','} these the first of the ${thousands(n)}`).join('') +
    ` (clusters of ${design.search.clusterSize} from the start of a study: ${listing(nested.map(clusters))}), and all ` +
    `draw the same resampled windows, as in the study. The columns are therefore not independent samples of one another.`;
  // A column with fewer studies than the most: say why (its cost), against the widest column with the most.
  const most = Math.max(...search.map(w => w.studies)), fewer = search.filter(w => w.studies < most);
  const reference = search.filter(w => w.studies === most).reduce((a, b) => (b.settings > a.settings ? b : a));
  const times = n => ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n - 1] ?? thousands(n);
  const cost = fewer.length === 1 && fewer[0].settings > reference.settings
    ? ` The ${thousands(fewer[0].settings)}-setting column has fewer studies only because each costs about ` +
      `${times(Math.round(fewer[0].settings / reference.settings))} times as much as one at ${thousands(reference.settings)}.` : '';
  const sizesBlock = [
    ...tableLines(['Simulated window returns', ...search.map(searchHeader),
      `Confirmation (${design.confirmation.windows} windows)`, `Buy-and-hold reading (${design.reading.windows} windows)`],
    [['Level the test claims', ...search.map(() => percentOf(design.search.level)), percentOf(design.confirmation.level), percentOf(design.reading.level)],
      ...sizes.map(row => [row.label, ...row.search.map(c => (c.applies === false ? '–' : cell(c, 1))), cell(row.confirmation, 2), cell(row.reading, 2)])]),
    '',
    wrap(`Each cell is the percentage of simulated studies (search columns) or nominees (the other two) that pass, ± its ` +
      `standard error. Search: ${studies('studies')} per row; a study passes when its search-adjusted p-value is below ` +
      `${design.search.level}, every setting eligible and every setting with all ${design.search.windows} windows valid ` +
      `(in the study window 0 is refused for every setting of families P, H, R and X, which have at most ` +
      `${design.search.windows - 1}).` +
      slices + cost + ` ` +
      `The protocol's study uses 10,000 resamples. ` +
      `Confirmation and reading: ${thousands(options.nominees)} nominees per row, one setting over ` +
      `${design.confirmation.windows} windows each, ${thousands(options.confirmationResamples)} resamples, k = ` +
      `${design.confirmation.k}; the confirmation test passes with at least ${design.confirmation.minValidWindows} valid ` +
      `windows, a mean above 0 and a p-value below ${design.confirmation.level}, the reading when it says yes.`),
    '',
    wrap(`Rows. Skewed returns are a shifted lognormal with mean 0 and standard deviation 1. Without a trade: exactly ` +
      `half of the windows return exactly 0 (in the search, the same windows for a cluster). In runs: a first-order ` +
      `autoregression whose returns have lag-1 autocorrelation 0.2. Regimes: a good or a bad state, kept from one ` +
      `window to the next with probability ${listing(regimes.map(row => String(row.regime.stay)))} (stretches of ` +
      `${listing(regimes.map(row => String(row.regime.stretch)))} windows on average), moves the mean by plus or minus ` +
      `${listing(regimes.map(row => row.regime.swing.toFixed(2)))} standard deviations, plus normal noise: mean exactly ` +
      `0, lag-1 autocorrelation 0.2 as in the runs, autocorrelation at lag 2 of ` +
      `${listing(regimes.map(row => (0.2 * row.regime.persistence).toFixed(2)))} against 0.04 in the runs. The ` +
      `buy-and-hold reading tests r = ${COMPARISON.share} b + e, with e the row's returns rescaled to a standard ` +
      `deviation of ${COMPARISON.ruleSd}% and b the comparison account, drawn independently for every window (and of e) ` +
      `from a normal distribution with mean ${design.reading.comparison.mean}% and standard deviation ` +
      `${design.reading.comparison.sd}%. In the last row the confirmation test is applied to that r as it is; a dash: ` +
      `does not apply (the protocol defines that row for the two 24-window tests only). That row's reading cell ` +
      `simulates the same r as the first row's (bell-shaped e, the same b) on other simulated nominees: the two cells ` +
      `are two samples of one rate, and differ only by sampling error.`),
    '',
    wrap(`The lag-1 autocorrelation of the ${design.confirmation.windows} windows the confirmation test saw averaged ` +
      `${lag1(sizes.slice(0, 1))} for independent bell-shaped returns, ${lag1(runs)} in the runs rows and ${lag1(regimes)} ` +
      `in the regimes rows. Written by \`node research/calibration.mjs --write\` from \`research/calibration.json\`, ` +
      `which holds every count.`),
  ].join('\n');

  const powerBlock = [
    ...tableLines(['True mean of one setting (standard deviations per window)',
      ...search.flatMap(width => [`${searchHeader(width)}: p < ${design.search.level}`, '… and that setting scored best']),
      `Confirmation (${design.confirmation.windows} windows): passes at ${design.confirmation.level}`],
    power.map(row => [String(row.mean), ...row.search.flatMap(c => [cell(c.detected, 1), cell(c.found, 1)]), cell(row.confirmation, 1)])),
    '',
    wrap(`Each cell is a percentage ± its standard error. Independent bell-shaped returns: the first row's own simulated ` +
      `studies and nominees, with the mean added to every window of one setting (in the search, the eighth setting of ` +
      `the first cluster, in every column). Search: ${studies('powerStudies')} per mean; "scored best" also needs that setting to hold ` +
      `the highest score, so that the search would point at it. Confirmation: ${thousands(options.powerNominees)} ` +
      `nominees per mean, passing as in the table above.`),
  ].join('\n');
  return {sizes: sizesBlock, power: powerBlock};
}

// The two marked blocks of PROTOCOL.md. readBlocks returns the text between each pair of markers (without the
// newline after the start marker and before the end marker); replaceBlocks puts new text there and leaves every
// other byte as it was. Each marker must appear exactly once, the start before the end, each on its own line.
export const BLOCK_NAMES = Object.freeze(['sizes', 'power']);
function blockSpan(text, name) {
  const start = `<!-- calibration:${name}:start -->\n`, end = `\n<!-- calibration:${name}:end -->`;
  const from = text.indexOf(start), to = text.indexOf(end);
  if (from < 0 || to < 0 || text.indexOf(start, from + 1) >= 0 || text.indexOf(end, to + 1) >= 0 || to < from + start.length - 1)
    throw new Error(`PROTOCOL.md must hold each calibration:${name} marker exactly once, start before end`);
  return [from + start.length, Math.max(to, from + start.length)];
}
export function readBlocks(text) {
  return Object.fromEntries(BLOCK_NAMES.map(name => { const [from, to] = blockSpan(text, name); return [name, text.slice(from, to)]; }));
}
export function replaceBlocks(text, blocks) {
  for (const name of BLOCK_NAMES) {
    if (typeof blocks[name] !== 'string' || blocks[name].includes('<!-- calibration:')) throw new TypeError(`Block ${name} must be text without markers`);
    const [from, to] = blockSpan(text, name);
    text = text.slice(0, from) + blocks[name] + text.slice(to);
  }
  return text;
}

// A plain-text view for the terminal: the two blocks, as they would be written.
export const formatReport = json => {
  const blocks = formatBlocks(json);
  return ['How often each test passes when there is nothing to find', '', blocks.sizes, '',
    'How often a real mean is found', '', blocks.power].join('\n');
};

// ---------------------------------------------------------------------------------------------------------------
// THE AMENDMENT 1 MEASUREMENT, kept only because research/stats.test.mjs tests it (header). Its streams were
// laid out end to end in mulberry32's one cycle:
//   [0, 2^26)       left to the resampling inside research/stats.mjs, which reads from the start of that stream
//   [2^26, 2^28)    nominees: 2^8 draws each, up to 2^16 per table row
//   [2^28, 2^32)    studies: an equal span per table row, 128 draws per setting (a setting needs 105 at 50
//                   windows), so the number of studies a row can hold shrinks as the search widens
const NOMINEE_DRAWS = 2 ** 8, ROW_NOMINEES = 2 ** 16, SETTING_DRAWS = 128, ROW_SPAN = Math.floor((2 ** 32 - 2 ** 28) / ROWS.length);
if (ROWS.length * ROW_NOMINEES * NOMINEE_DRAWS > 2 ** 28 - 2 ** 26) throw new Error('The table rows no longer fit their stretches of the random stream');
export const LIMITS = Object.freeze({nominees: ROW_NOMINEES, studies: (settings = SEARCH.settings) => Math.floor(ROW_SPAN / (SETTING_DRAWS * settings))});
export const streamSeed = position => (SEED + Math.imul(position, 0x6D2B79F5)) >>> 0;
function stream(position, draws) {
  const random = mulberry32(streamSeed(position));
  let used = 0;
  return () => {
    if (++used > draws) throw new RangeError('A simulated dataset read past its stretch of the random stream');
    return random();
  };
}

// Study `index` of Amendment 1 row `row` (search design; options as for simulatedStudy), and nominee `index` of
// that row (confirmation design).
export function makeStudy(row, index, options = {}) {
  const draws = SETTING_DRAWS * (options.settings ?? SEARCH.settings), limit = Math.floor(ROW_SPAN / draws);
  if (!Number.isInteger(index) || index < 0 || index >= limit) throw new RangeError(`Study index must be 0 to ${limit - 1} at this width`);
  return simulatedStudy(ROWS[row], stream(2 ** 28 + row * ROW_SPAN + index * draws, draws), options);
}
export function makeNominee(row, index, mean = 0) {
  if (!Number.isInteger(index) || index < 0 || index >= ROW_NOMINEES) throw new RangeError(`Nominee index must be 0 to ${ROW_NOMINEES - 1}`);
  const position = 2 ** 26 + (row * ROW_NOMINEES + index) * NOMINEE_DRAWS;
  return simulatedReturns(ROWS[row], stream(position, NOMINEE_DRAWS), CONFIRMATION.windows, mean);
}

// RETIRED STATISTICS. The first version of the protocol (commit 5a82208) defined these; Amendment 1 replaced
// them. They are reimplemented here for contrast only and are used by nothing else.

// RETIRED search-adjusted p-value ("reality check"): the observed maximum of the plain t statistic, against
// resampled maxima of (mean* - mean) / (sd / sqrt(n)) with the FULL-sample sd, so nothing is re-studentized and
// there is no autocorrelation factor. For complete tables only (no invalid windows), every setting searched.
// The windows drawn are those searchAdjustedP draws for the same seed.
export function retiredRealityCheck({returns, resamples = 10000, seed = SEED}) {
  const windows = returns[0].length, random = mulberry32(seed);
  const drawnWindow = new Uint32Array(resamples * windows), drawnTimes = new Float64Array(resamples * windows);
  const first = new Uint32Array(resamples + 1), times = new Uint32Array(windows);
  for (let b = 0, k = 0; b < resamples; b++) {
    times.fill(0);
    for (let draw = 0; draw < windows; draw++) times[Math.floor(random() * windows)]++;
    for (let w = 0; w < windows; w++) if (times[w]) { drawnWindow[k] = w; drawnTimes[k++] = times[w]; }
    first[b + 1] = k;
  }
  const best = new Float64Array(resamples).fill(-Infinity);
  let observedMax = -Infinity, argmax = -1;
  returns.forEach((row, c) => {
    let sum = 0, squares = 0;
    for (let w = 0; w < windows; w++) {
      if (!Number.isFinite(row[w])) throw new TypeError('The retired statistic is kept for complete tables only');
      sum += row[w];
    }
    const mean = sum / windows;
    for (let w = 0; w < windows; w++) squares += (row[w] - mean) ** 2;
    const se = Math.sqrt(squares / (windows - 1)) / Math.sqrt(windows), t = se === 0 ? 0 : mean / se;
    if (t > observedMax) { observedMax = t; argmax = c; }
    if (se === 0) return;
    for (let b = 0; b < resamples; b++) {
      let total = 0;
      for (let k = first[b], end = first[b + 1]; k < end; k++) total += drawnTimes[k] * row[drawnWindow[k]];
      const statistic = (total / windows - mean) / se;
      if (statistic > best[b]) best[b] = statistic;
    }
  });
  let reached = 0;
  for (let b = 0; b < resamples; b++) if (best[b] >= observedMax || best[b] === -Infinity) reached++;
  return {observedMax, argmax, p: reached / resamples, resamples, seed};
}

// RETIRED confirmation test: the one-sided t-test alone, on the plain t statistic.
export const retiredConfirmationP = xs => tTestGreaterP(xs);

// Amendment 1 counting. A task is {test: 'search' | 'confirmation', row, from, to, mean, resamples, settings}:
// datasets from..to-1 of one Amendment 1 row. mean 0 is the no-skill table and also runs the retired statistics;
// any other mean is the detection table.
export function runTask({test, row, from, to, mean = 0, resamples, settings = SEARCH.settings}) {
  const tally = {datasets: to - from, amended: [0, 0], retired: [0, 0], found: 0};
  for (let index = from; index < to; index++) {
    if (test === 'search') {
      const returns = makeStudy(row, index, {settings, strongMean: mean});
      const result = searchAdjustedP({returns, eligible: returns.map((_, c) => c), resamples});
      if (result.p < SEARCH.level) { tally.amended[0]++; if (result.argmax === STRONG_SETTING) tally.found++; }
      if (!mean && retiredRealityCheck({returns, resamples}).p < SEARCH.level) tally.retired[0]++;
    } else {
      const xs = makeNominee(row, index, mean), amended = confirmationP(xs).p, retired = retiredConfirmationP(xs);
      CONFIRMATION.levels.forEach((level, i) => {
        if (amended < level) tally.amended[i]++;
        if (retired < level) tally.retired[i]++;
      });
    }
  }
  return tally;
}

// The Amendment 1 measurement. Returns {options, rows: [{label, skewness, lag1, search: {amended, retired},
// confirmation: [{level, amended, retired}]}], detection: [{mean, search: {detected, found}, confirmation:
// [{level, detected}]}]}, every leaf a share() of its datasets.
export async function calibrate({datasets = 1600, nominees = 10 * datasets, resamples = 2000, settings = SEARCH.settings,
  threads = Math.min(4, availableParallelism()), progress} = {}) {
  if (!Number.isInteger(settings) || settings < SEARCH.clusterSize) throw new RangeError(`settings must be an integer of at least ${SEARCH.clusterSize}`);
  for (const [name, value, limit] of [['datasets', datasets, LIMITS.studies(settings)], ['nominees', nominees, ROW_NOMINEES]])
    if (!Number.isInteger(value) || value < 4 || value > limit) throw new RangeError(`${name} must be an integer from 4 to ${limit}`);
  if (!Number.isInteger(resamples) || resamples < 1) throw new RangeError('resamples must be a positive integer');
  const tasks = [], sum = () => ({datasets: 0, amended: [0, 0], retired: [0, 0], found: 0});
  // About a second of work per task at the default width, whatever the width.
  const studies = Math.max(1, Math.round(20 * SEARCH.settings / settings));
  const split = (test, row, mean, total, size, into) => {
    for (let from = 0; from < total; from += size) tasks.push({task: {test, row, from, to: Math.min(total, from + size), mean, resamples, settings}, into});
  };
  const rows = ROWS.map(() => ({search: sum(), confirmation: sum()}));
  const detection = DETECTION_MEANS.map(() => ({search: sum(), confirmation: sum()}));
  ROWS.forEach((_, row) => { split('search', row, 0, datasets, studies, rows[row].search); split('confirmation', row, 0, nominees, 400, rows[row].confirmation); });
  // The detection table reuses the bell-shaped row's data with a mean added, on a quarter of the datasets.
  DETECTION_MEANS.forEach((mean, i) => {
    split('search', 0, mean, datasets >> 2, studies, detection[i].search);
    split('confirmation', 0, mean, nominees >> 2, 400, detection[i].confirmation);
  });
  const tallies = await runAll(tasks.map(entry => entry.task), threads, progress);
  tallies.forEach((tally, t) => {
    const into = tasks[t].into;
    into.datasets += tally.datasets; into.found += tally.found;
    for (const i of [0, 1]) { into.amended[i] += tally.amended[i]; into.retired[i] += tally.retired[i]; }
  });
  return {
    options: {datasets, nominees, resamples, settings, confirmationResamples: 10000, seed: SEED},
    rows: ROWS.map((row, r) => ({label: row.label, skewness: skewnessOf(row), lag1: row.rho, idle: row.idle,
      search: {amended: share(rows[r].search.amended[0], rows[r].search.datasets), retired: share(rows[r].search.retired[0], rows[r].search.datasets)},
      confirmation: CONFIRMATION.levels.map((level, i) => ({level, amended: share(rows[r].confirmation.amended[i], rows[r].confirmation.datasets),
        retired: share(rows[r].confirmation.retired[i], rows[r].confirmation.datasets)}))})),
    detection: DETECTION_MEANS.map((mean, d) => ({mean,
      search: {detected: share(detection[d].search.amended[0], detection[d].search.datasets), found: share(detection[d].search.found, detection[d].search.datasets)},
      confirmation: CONFIRMATION.levels.map((level, i) => ({level, detected: share(detection[d].confirmation.amended[i], detection[d].confirmation.datasets)}))})),
  };
}

const percent = ({share: value, se}, digits) => `${(100 * value).toFixed(digits)} ±${(100 * se).toFixed(digits)}`;
const line = cells => cells.map((cell, i) => (i ? cell.padStart(13) : cell.padEnd(40))).join('').trimEnd();

// The Amendment 1 table as plain text.
export function formatCalibration({options, rows, detection}) {
  const S = SEARCH, C = CONFIRMATION, quarter = n => thousands(n >> 2);
  return [
    'Size of the two tests on simulated data with no skill (every true mean exactly 0).',
    'Each figure is a share in percent ± its standard error. "amended" is research/stats.mjs as the protocol',
    'now defines it; "RETIRED" is the first version\'s statistic (commit 5a82208), kept in this file for contrast.',
    `A test exactly as strict as it claims would show ${100 * S.level} under Search and ${C.levels.map(level => 100 * level).join(' and ')} under the confirmation levels.`,
    '',
    `Search test: share of studies with search-adjusted p < ${S.level}. ${thousands(options.settings)} settings in clusters of ` +
      `${S.clusterSize} (within-cluster`,
    `correlation ${S.correlation}), ${S.windows} windows, ${thousands(options.datasets)} studies per row, ${thousands(options.resamples)} resamples per study.`,
    `Confirmation test: share of nominees with confirmation p below the level. One setting, ${C.windows} windows,`,
    `${thousands(options.nominees)} nominees per row, ${thousands(options.confirmationResamples)} resamples per nominee.`,
    '',
    line(['', 'Search', 'Search', ...C.levels.flatMap(level => [`Conf. <${level}`, `Conf. <${level}`])]),
    line(['No-skill data', 'amended', 'RETIRED', ...C.levels.flatMap(() => ['amended', 'RETIRED'])]),
    ...rows.map(row => line([row.label, percent(row.search.amended, 1), percent(row.search.retired, 1),
      ...row.confirmation.flatMap(c => [percent(c.amended, 2), percent(c.retired, 2)])])),
    '',
    'Detection of a real mean (bell-shaped data, the amended tests only). Search: one of the settings has the',
    `mean, ${quarter(options.datasets)} studies; "detected" is p < ${S.level}, "and found" also needs that setting to hold the best score.`,
    `Confirmation: the nominee has the mean, ${quarter(options.nominees)} nominees.`,
    '',
    line(['', 'Search', 'Search', ...C.levels.map(level => `Conf. <${level}`)]),
    line(['True mean per window', 'detected', 'and found', ...C.levels.map(() => 'detected')]),
    ...detection.map(d => line([`${d.mean} standard deviations`, percent(d.search.detected, 1), percent(d.search.found, 1),
      ...d.confirmation.map(c => percent(c.detected, 1))])),
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Running.

// Runs every task (an Amendment 2 part, or an Amendment 1 task), on `threads` workers when that is more than one,
// and returns the results in task order. progress(done, total, doneWeight, totalWeight), weight 1 by default.
async function runAll(tasks, threads, progress) {
  const results = new Array(tasks.length), totalWeight = tasks.reduce((sum, task) => sum + (task.weight ?? 1), 0);
  let next = 0, done = 0, doneWeight = 0;
  const work = task => (task.part ? runPart(task) : runTask(task));
  const finished = (i, result) => { results[i] = result; doneWeight += tasks[i].weight ?? 1; progress?.(++done, tasks.length, doneWeight, totalWeight); };
  if (threads <= 1) { for (const [i, task] of tasks.entries()) finished(i, work(task)); return results; }
  await Promise.all(Array.from({length: Math.min(threads, tasks.length)}, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {workerData: {calibrationWorker: true}, execArgv: []});
    let current;
    const give = () => {
      if (next >= tasks.length) { worker.terminate().then(resolve, reject); return; }
      current = next++;
      worker.postMessage(tasks[current]);
    };
    worker.on('message', result => { finished(current, result); give(); });
    worker.on('error', reject);
    give();
  })));
  return results;
}

export const JSON_FILE = fileURLToPath(new URL('./calibration.json', import.meta.url));
export const PROTOCOL_FILE = fileURLToPath(new URL('./PROTOCOL.md', import.meta.url));
export const jsonText = json => `${JSON.stringify(json, null, 2)}\n`;

// Rewrites the two blocks of PROTOCOL.md from a json object; returns whether the file changed.
export function writeProtocol(json, file = PROTOCOL_FILE) {
  const before = readFileSync(file, 'utf8'), after = replaceBlocks(before, formatBlocks(json));
  if (after !== before) writeFileSync(file, after);
  return after !== before;
}

// The options that set a search column's studies and resamples, in the order of WIDTHS.
export const COLUMN_FLAGS = Object.freeze([['studies', 'resamples'], ['x-studies', 'x-resamples'], ['l-studies', 'l-resamples'],
  ['pooled-studies', 'pooled-resamples']].map(pair => Object.freeze(pair)));
if (COLUMN_FLAGS.length !== WIDTHS.length) throw new Error('Every search column needs its two options');

const USAGE = 'Usage: node research/calibration.mjs [--write | --rewrite-protocol] [--quick] [--threads T] [--nominees N] ' +
  `${COLUMN_FLAGS.map(([studies, resamples]) => `[--${studies} N] [--${resamples} R]`).join(' ')} [--settings S]`;

// Command-line options -> {mode: 'print' | 'write' | 'rewrite', threads, measurement: options for measure()}.
export function parseArguments(argv) {
  const given = {};
  let mode = 'print', quick = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], number = () => {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1) throw new Error(`${flag} needs a positive integer`);
      return value;
    };
    if (flag === '--write') mode = mode === 'print' ? 'write' : 'both';
    else if (flag === '--rewrite-protocol') mode = mode === 'print' ? 'rewrite' : 'both';
    else if (flag === '--quick') quick = true;
    else if (['threads', 'nominees', 'settings', ...COLUMN_FLAGS.flat()].map(name => `--${name}`).includes(flag))
      given[flag.slice(2)] = number();
    else throw new Error(`Unknown option ${flag}. ${USAGE}`);
  }
  if (mode === 'both') throw new Error('--write and --rewrite-protocol do not go together');
  if (mode === 'write' && (quick || given.settings)) throw new Error('--write records the protocol\'s measurement: it is refused with --quick or --settings');
  if (mode === 'rewrite' && Object.keys(given).length + quick > 0) throw new Error('--rewrite-protocol measures nothing and takes no other option');
  if (given.settings && COLUMN_FLAGS.slice(1).flat().some(name => given[name]))
    throw new Error('--settings measures one search column: use --studies and --resamples');
  const base = quick ? QUICK : DEFAULTS;
  const search = given.settings
    ? [{name: `${thousands(given.settings)} settings`, settings: given.settings, studies: given.studies ?? base.search[0].studies, resamples: given.resamples ?? base.search[0].resamples}]
    : WIDTHS.map((width, i) => {
      const [studies, resamples] = COLUMN_FLAGS[i];
      return {...width, ...base.search[i], ...(given[studies] ? {studies: given[studies]} : {}), ...(given[resamples] ? {resamples: given[resamples]} : {})};
    });
  return {mode, threads: given.threads, measurement: {nominees: given.nominees ?? base.nominees, search}};
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (!isMainThread && workerData?.calibrationWorker) {
  parentPort.on('message', task => parentPort.postMessage(task.part ? runPart(task) : runTask(task)));
} else if (isMainThread && invoked) {
  try {
    const {mode, threads, measurement} = parseArguments(process.argv.slice(2));
    if (mode === 'rewrite') {
      const changed = writeProtocol(JSON.parse(readFileSync(JSON_FILE, 'utf8')));
      console.log(changed ? 'Rewrote the two calibration tables in research/PROTOCOL.md from research/calibration.json.'
        : 'research/PROTOCOL.md already holds the tables of research/calibration.json.');
    } else {
      // Progress goes to stderr with the clock; the tables and the json do not depend on it.
      const started = Date.now(), minutes = ms => `${(ms / 60000).toFixed(1)} min`;
      let shown = -1;
      const progress = (done, total, doneWeight, totalWeight) => {
        const step = Math.floor(50 * doneWeight / totalWeight), elapsed = Date.now() - started;
        if (step > shown || done === total) {
          shown = step;
          process.stderr.write(`${(100 * doneWeight / totalWeight).toFixed(0)}% of the estimated work (${done} of ${total} parts), ` +
            `${minutes(elapsed)} elapsed${done < total ? `, about ${minutes(elapsed * (totalWeight - doneWeight) / doneWeight)} left` : ''}\n`);
        }
      };
      const json = await measure({...measurement, ...(threads ? {threads} : {}), progress});
      console.log(formatReport(json));
      if (mode === 'write') {
        writeFileSync(JSON_FILE, jsonText(json));
        writeProtocol(json);
        console.log('\nWrote research/calibration.json and the two calibration tables in research/PROTOCOL.md.');
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
