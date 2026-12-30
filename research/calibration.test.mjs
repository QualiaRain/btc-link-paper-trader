// Tests for research/calibration.mjs as amended (Amendments 2 and 3): the two tables in PROTOCOL.md are the formatter
// applied to research/calibration.json, the simulated data is what the header says it is, the pass rules are the
// protocol's, and the measurement does not depend on the number of threads. research/stats.test.mjs tests the
// statistics themselves and the Amendment 1 measurement kept in calibration.mjs. Every random number comes from a
// seeded generator, so each run of this file is identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mean, sampleSd, lag1Autocorrelation, autocorrelationAt, skewness, searchAdjustedP, confirmationP,
  buyAndHoldReading} from './stats.mjs';
import {SEED, ROWS, TABLE_ROWS, WIDTHS, NOMINEES, COMPARISON, POWER_MEANS, DEFAULTS, QUICK, STRONG_SETTING,
  shapeOf, skewnessOf, simulatedReturns, regimeParameters, regimeStates, xoshiro128ss, datasetState, datasetRandom,
  tableStudy, tableNominee, runPart, share, measure, formatBlocks, readBlocks, replaceBlocks, parseArguments,
  clusterLayout, columnsReading, COLUMN_FLAGS, jsonText, JSON_FILE, PROTOCOL_FILE} from './calibration.mjs';

const near = (actual, expected, tolerance, label = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label} ${actual} != ${expected} (tolerance ${tolerance})`);
const correlation = (a, b) => {
  const ma = mean(a), mb = mean(b);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - ma) * (b[i] - mb);
  return sum / ((a.length - 1) * sampleSd(a) * sampleSd(b));
};
// A plain integral by the composite three-point (parabolic) rule.
function integrate(f, from, to, steps = 20000) {
  const h = (to - from) / steps;
  let sum = f(from) + f(to);
  for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2) * f(from + i * h);
  return sum * h / 3;
}
const row = id => TABLE_ROWS.find(r => r.id === id);

// ---------------------------------------------------------------------------------------------------------------
// The record and the protocol's tables.

test('the two tables in PROTOCOL.md are the formatter applied to calibration.json, byte for byte', () => {
  const json = JSON.parse(readFileSync(JSON_FILE, 'utf8')), protocol = readFileSync(PROTOCOL_FILE, 'utf8');
  const blocks = formatBlocks(json);
  assert.equal(readBlocks(protocol).sizes, blocks.sizes, 'Run node research/calibration.mjs --rewrite-protocol');
  assert.equal(readBlocks(protocol).power, blocks.power, 'Run node research/calibration.mjs --rewrite-protocol');
  // The file is what jsonText writes (two-space JSON, one final newline): nothing was edited by hand.
  assert.equal(readFileSync(JSON_FILE, 'utf8'), jsonText(json));
  // Both tables carry the four search columns (Amendment 3), the rising-market row has a dash in each, and no
  // family is said to be unmeasured.
  const headers = ['Search, family P, H or R (3,360 settings)', 'Search, family X (2,400 settings)', 'Search, family L (720 settings)',
    'Search, all families pooled (13,200 settings)'];
  for (const [name, block] of Object.entries(blocks)) {
    const header = block.split('\n')[0];
    let at = -1;
    for (const h of headers) { const next = header.indexOf(h, at + 1); assert.ok(next > at, `${name}: ${h}`); at = next; }
    assert.ok(!/not measured|own widths?/.test(block), name);
  }
  assert.ok(blocks.power.split('\n')[0].split('|').filter(c => c.includes('and that setting scored best')).length === 4);
  assert.ok(blocks.sizes.includes('| A rising market (bell-shaped, no timing value, 40% invested) | – | – | – | – | '));
  assert.ok(blocks.sizes.includes('in the study window 0 is refused for every setting of families P, H, R and X'));
  assert.ok(blocks.sizes.includes('not a separate simulated study'));
});

test('calibration.json is the default measurement, with every count, total, share and standard error', () => {
  const json = JSON.parse(readFileSync(JSON_FILE, 'utf8'));
  // The protocol's measurement: the default sizes at the four widths the study uses, nothing from a clock.
  assert.deepEqual(json.options, {nominees: DEFAULTS.nominees, powerNominees: DEFAULTS.nominees >> 2,
    search: WIDTHS.map((width, i) => ({...width, ...DEFAULTS.search[i], powerStudies: DEFAULTS.search[i].studies >> 2})),
    confirmationResamples: 10000, readingResamples: 10000});
  assert.deepEqual(json.seeds.data, SEED); assert.deepEqual(json.seeds.resampling, 20261118);
  assert.ok(!/\d{4}-\d\d-\d\dT|elapsed|thread/i.test(JSON.stringify(json)), 'no time stamp, duration or thread count');
  assert.deepEqual(json.sizes.map(r => r.id), TABLE_ROWS.map(r => r.id));
  assert.deepEqual(json.sizes.map(r => r.label), TABLE_ROWS.map(r => r.table));
  const isShare = (c, total) => {
    assert.equal(c.total, total); assert.ok(Number.isInteger(c.count) && c.count >= 0 && c.count <= total);
    assert.deepEqual(c, share(c.count, c.total));
  };
  for (const r of json.sizes) {
    isShare(r.confirmation, json.options.nominees); isShare(r.reading, json.options.nominees);
    assert.equal(r.search.length, WIDTHS.length);
    r.search.forEach((c, w) => {
      assert.equal(c.settings, WIDTHS[w].settings);
      if (r.id === 'rising') assert.ok(c.applies === false && /24-window/.test(c.why));
      else isShare({count: c.count, total: c.total, share: c.share, se: c.se}, json.options.search[w].studies);
    });
  }
  assert.deepEqual(json.power.map(p => p.mean), [...POWER_MEANS]);
  for (const p of json.power) {
    isShare(p.confirmation, json.options.powerNominees);
    p.search.forEach((c, w) => {
      isShare(c.detected, json.options.search[w].powerStudies); isShare(c.found, json.options.search[w].powerStudies);
      assert.ok(c.found.count <= c.detected.count);
    });
  }
  // Every new search column has at least as many studies as the 3,360-setting column (Amendment 3).
  const family = json.options.search.find(w => w.settings === 3360);
  for (const settings of [2400, 720]) {
    const column = json.options.search.find(w => w.settings === settings);
    assert.ok(column.studies >= family.studies && column.powerStudies >= family.powerStudies, `${settings} settings`);
  }
  // The reading taken for the columns (slices of the same studies) is stated in the record.
  assert.equal(json.design.search.columns, columnsReading(json.options.search));
  assert.match(json.design.search.columns, /not a separate simulated study/);
  // The construction of the reading column is stated in the record, as in the header.
  assert.deepEqual(json.design.reading.comparison, {mean: 6, sd: 15,
    distribution: 'normal, drawn independently for every window and independently of the rule\'s returns e (no runs, no regimes)'});
});

test('the formatter is pure and replaceBlocks changes nothing outside the two marked blocks', () => {
  const json = JSON.parse(readFileSync(JSON_FILE, 'utf8')), copy = structuredClone(json);
  assert.deepEqual(formatBlocks(json), formatBlocks(copy)); assert.deepEqual(json, copy);
  const protocol = readFileSync(PROTOCOL_FILE, 'utf8');
  const replaced = replaceBlocks(protocol, {sizes: 'A', power: 'B\nC'});
  assert.deepEqual(readBlocks(replaced), {sizes: 'A', power: 'B\nC'});
  const outside = text => text.replace(/(<!-- calibration:(\w+):start -->\n)[\s\S]*?(\n<!-- calibration:\2:end -->)/g, '$1$3');
  assert.equal(outside(replaced), outside(protocol));
  assert.equal(replaceBlocks(replaced, readBlocks(protocol)), protocol);
  // Each marker exactly once, the start before the end; a block cannot carry a marker.
  const marks = '<!-- calibration:sizes:start -->\nx\n<!-- calibration:sizes:end -->\n<!-- calibration:power:start -->\ny\n<!-- calibration:power:end -->\n';
  assert.deepEqual(readBlocks(marks), {sizes: 'x', power: 'y'});
  assert.throws(() => readBlocks(marks.replace('<!-- calibration:power:end -->', '')), /exactly once/);
  assert.throws(() => readBlocks(marks + marks), /exactly once/);
  assert.throws(() => replaceBlocks(marks, {sizes: '<!-- calibration:power:end -->', power: ''}), TypeError);
});

// ---------------------------------------------------------------------------------------------------------------
// The simulated data.

test('the eleven rows of the table, the first eight being the Amendment 1 rows', () => {
  assert.deepEqual(TABLE_ROWS.map(r => r.id), ['bell', 'left-0.95', 'left-1.75', 'right+0.95', 'idle', 'runs', 'runs-left-0.95',
    'runs-left-1.75', 'regimes-4', 'regimes-8', 'rising']);
  ROWS.forEach((old, i) => assert.deepEqual([TABLE_ROWS[i].sigma, TABLE_ROWS[i].sign, TABLE_ROWS[i].rho, TABLE_ROWS[i].idle],
    [old.sigma, old.sign, old.rho, old.idle]));
  assert.deepEqual(TABLE_ROWS.map(r => r.sd), [1, 1, 1, 1, Math.SQRT1_2, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(TABLE_ROWS.map(r => r.regime?.stretch ?? 0), [0, 0, 0, 0, 0, 0, 0, 0, 4, 8, 0]);
  // The four search columns: families P, H or R (3,360 each), X (2,400) and L (720), then all 13,200 pooled.
  assert.deepEqual(WIDTHS.map(w => [w.name, w.settings]), [['family P, H or R', 3360], ['family X', 2400], ['family L', 720],
    ['all families pooled', 13200]]);
  assert.equal(3 * 3360 + 2400 + 720, 13200);
  assert.equal(DEFAULTS.search.length, WIDTHS.length); assert.equal(QUICK.search.length, WIDTHS.length);
  assert.equal(COLUMN_FLAGS.length, WIDTHS.length);
  assert.deepEqual({...NOMINEES}, {windows: 24, k: 5, minValidWindows: 20, resamples: 10000});
  assert.deepEqual({...COMPARISON}, {share: 0.4, mean: 6, sd: 15, ruleSd: 3});
  assert.ok(POWER_MEANS.includes(0.75));
});

test('each shape has mean 0 and standard deviation 1, and the stated skewness', () => {
  for (const r of TABLE_ROWS.filter(r => !r.regime)) {
    const shape = shapeOf(r), moment = power => integrate(x => shape(x) ** power * Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), -14, 14);
    near(moment(1), 0, 1e-10, r.id); near(moment(2), 1, 1e-10, r.id); near(moment(3), skewnessOf(r), 1e-9, r.id);
  }
  // Regimes: a s + sqrt(1 - a^2) z with s = +-1 equally likely: mean 0 exactly, variance a^2 + (1 - a^2) = 1.
  for (const id of ['regimes-4', 'regimes-8']) {
    const {swing, noise, stay, persistence} = regimeParameters(row(id));
    near(swing ** 2 + noise ** 2, 1, 1e-15, id); near(swing ** 2 * persistence, 0.2, 1e-15, id);
    assert.equal(stay, 1 - 1 / row(id).regime.stretch);
  }
  // One long series per row (300,000 windows, 24-window nominees laid end to end would not be stationary-tested).
  for (const [i, r] of TABLE_ROWS.entries()) {
    const xs = simulatedReturns(r, datasetRandom('test', r.id, i), 300000);
    near(mean(xs), 0, 0.012, r.id);
    near(sampleSd(xs), r.sd, 0.01, r.id);
    near(skewness(xs), skewnessOf(r), r.sigma === 0.5 ? 0.15 : 0.04, r.id);
    if (r.idle) assert.equal(xs.filter(v => v === 0).length, 150000);
  }
});

test('runs and regimes have lag-1 autocorrelation 0.2; regimes last 4 and 8 windows on average and remember longer', () => {
  for (const id of ['runs', 'runs-left-0.95', 'runs-left-1.75', 'regimes-4', 'regimes-8']) {
    const r = row(id), xs = simulatedReturns(r, datasetRandom('test', id, 1), 400000);
    near(mean(xs), 0, 0.015, id);
    near(lag1Autocorrelation(xs), 0.2, 0.01, id);
    // Lag 2: about 0.04 in the runs; 0.2 (2q - 1) in the regimes, 0.1 and 0.15.
    near(autocorrelationAt(xs, 2), r.regime ? 0.2 * regimeParameters(r).persistence : 0.04, 0.012, id);
  }
  for (const r of TABLE_ROWS.filter(r => !r.rho)) {
    near(lag1Autocorrelation(simulatedReturns(r, datasetRandom('test', r.id, 2), 200000)), 0, 0.01, r.id);
  }
  for (const id of ['regimes-4', 'regimes-8']) {
    const r = row(id), {stay, swing, noise} = regimeParameters(r);
    const states = regimeStates(datasetRandom('test', id, 3), 1000000, stay);
    let stretches = 1, up = 0;
    for (let w = 0; w < states.length; w++) { if (w && states[w] !== states[w - 1]) stretches++; if (states[w] === 1) up++; }
    near(states.length / stretches, r.regime.stretch, 0.02 * r.regime.stretch, `${id}: average stretch`);
    near(up / states.length, 0.5, 0.01, `${id}: share of good windows`);
    // The returns are the states moved by `swing` plus independent normal noise (the states come first in the stream).
    const xs = simulatedReturns(r, datasetRandom('test', id, 4), 100000), again = regimeStates(datasetRandom('test', id, 4), 100000, stay);
    const z = xs.map((x, w) => (x - swing * again[w]) / noise);
    near(mean(z), 0, 0.01, id); near(sampleSd(z), 1, 0.01, id); near(lag1Autocorrelation(z), 0, 0.01, id); near(skewness(z), 0, 0.03, id);
  }
  assert.throws(() => regimeParameters({rho: 0.6, regime: {stretch: 4}}), RangeError);   // 0.6 > 2q - 1 = 0.5
});

test('the search design: clusters of 25 that correlate 0.95, shared states and idle windows, and the narrower study is the first part of the wider', () => {
  for (const r of TABLE_ROWS.filter(r => !r.rising)) {
    let within = 0, across = 0, pairs = 0;
    for (let index = 0; index < 40; index++) {
      const study = tableStudy(r.id, index, {settings: 50});
      assert.ok(study.length === 50 && study.every(series => series instanceof Float64Array && series.length === 50));
      within += correlation(study[0], study[13]) + correlation(study[25], study[49]);
      across += correlation(study[0], study[25]) + correlation(study[13], study[49]);
      pairs += 2;
      if (r.idle) for (const c of [0, 24, 25, 49]) assert.deepEqual(Array.from(study[c], v => v === 0), Array.from(study[c < 25 ? 0 : 25], v => v === 0));
    }
    // Sample correlations over 50 windows sit a little below the true 0.95.
    assert.ok(within / pairs > 0.93 && within / pairs < 0.955, `${r.id}: within-cluster correlation ${within / pairs}`);
    near(across / pairs, 0, 0.06, `${r.id}: correlation between clusters`);
    // The first 60 settings of a 120-setting study are the 60-setting study (so one family is part of the pool).
    assert.deepEqual(tableStudy(r.id, 7, {settings: 120}).slice(0, 60), tableStudy(r.id, 7, {settings: 60}));
  }
  // 3,360 settings: 134 clusters of 25 and one of 10 (settings 3,350 to 3,359 share a cluster, 3,349 is in another).
  const family = tableStudy('bell', 0, {settings: 3360});
  assert.equal(family.length, 3360);
  assert.ok(correlation(family[3350], family[3359]) > 0.85 && Math.abs(correlation(family[3349], family[3350])) < 0.5);
  // The power data: the same study with the mean added to every window of setting 7 only.
  const plain = tableStudy('bell', 3, {settings: 60}), strong = tableStudy('bell', 3, {settings: 60, strongMean: 0.5});
  strong.forEach((series, c) => assert.deepEqual(series, c === STRONG_SETTING ? plain[c].map(v => v + 0.5) : plain[c]));
  assert.throws(() => tableStudy('rising', 0), RangeError);
});

test('families X and L (Amendment 3): 2,400 settings are 96 clusters of 25, 720 are 28 and one of 20, both the first settings of the pooled study', () => {
  assert.deepEqual([3360, 2400, 720, 13200].map(n => clusterLayout(n)), ['134 clusters of 25 and one of 10', '96 clusters of 25',
    '28 clusters of 25 and one of 20', '528 clusters of 25']);
  const pooled = tableStudy('bell', 2, {settings: 13200});
  const x = tableStudy('bell', 2, {settings: 2400}), l = tableStudy('bell', 2, {settings: 720});
  assert.equal(x.length, 2400); assert.equal(l.length, 720);
  assert.deepEqual(x, pooled.slice(0, 2400)); assert.deepEqual(l, pooled.slice(0, 720));
  // X ends on a whole cluster (2,375 to 2,399); L's last cluster is settings 700 to 719, 20 of them.
  assert.ok(correlation(x[2375], x[2399]) > 0.85 && Math.abs(correlation(x[2374], x[2375])) < 0.5);
  assert.ok(correlation(l[700], l[719]) > 0.85 && Math.abs(correlation(l[699], l[700])) < 0.5);
  // In the regimes and idle rows the last cluster of each width shares its states and idle windows.
  const idle = tableStudy('idle', 0, {settings: 720});
  assert.deepEqual(Array.from(idle[719], v => v === 0), Array.from(idle[700], v => v === 0));
  assert.notDeepEqual(Array.from(idle[699], v => v === 0), Array.from(idle[700], v => v === 0));
  // The power table's strong setting is inside every column's slice.
  assert.ok(WIDTHS.every(w => STRONG_SETTING < w.settings));
  // A part runs each width on the FIRST settings of one study: its tallies are searchAdjustedP on
  // study.slice(0, width) of the widest study. A mean of 0.4 on setting 7 makes the counts depend on which settings
  // are searched (the check below shows that searching the last settings instead would give other tallies).
  const four = [{settings: 75, resamples: 100, studies: 4}, {settings: 50, resamples: 100, studies: 4}, {settings: 30, resamples: 100, studies: 4},
    {settings: 150, resamples: 100, studies: 3}];
  const regimes = TABLE_ROWS.indexOf(row('regimes-8'));
  const tallies = slice => {
    const tally = four.map(() => ({total: 0, count: 0, found: 0}));
    for (let index = 0; index < 4; index++) {
      const study = tableStudy('regimes-8', index, {settings: 150, strongMean: 0.4});
      four.forEach((w, i) => {
        if (index >= w.studies) return;
        const result = searchAdjustedP({returns: slice(study, w.settings), eligible: Array.from({length: w.settings}, (_, c) => c), resamples: w.resamples});
        tally[i].total++;
        if (result.p < 0.05) { tally[i].count++; if (result.argmax === 7) tally[i].found++; }
      });
    }
    return tally;
  };
  const expected = tallies((study, n) => study.slice(0, n));
  assert.notDeepEqual(tallies((study, n) => study.slice(-n)), expected, 'the fixture tells first-settings slicing from last-settings slicing');
  const all = runPart({part: 'search', row: regimes, from: 0, to: 4, mean: 0.4, widths: four});
  assert.deepEqual(all, {part: 'search', tally: expected});
  // The narrow columns change nothing in the others.
  const two = runPart({part: 'search', row: regimes, from: 0, to: 4, mean: 0.4, widths: [four[0], four[3]]});
  assert.deepEqual([all.tally[0], all.tally[3]], two.tally);
  assert.deepEqual(all.tally[2], runPart({part: 'search', row: regimes, from: 0, to: 4, mean: 0.4, widths: [four[2]]}).tally[0]);
  // The record's statement of that reading.
  const reading = columnsReading(WIDTHS);
  for (const words of ['not a separate simulated study', '720 settings are 28 clusters of 25 and one of 20', '2,400 settings are 96 clusters of 25',
    'the same resampled windows', 'not independent samples'])
    assert.ok(reading.includes(words), words);
});

test('the reading column: r = 0.4 b + e, e scaled to 3%, b independent normal with mean 6% and sd 15%', () => {
  for (const r of TABLE_ROWS) {
    const {e, b, r: series, tested} = tableNominee(r.id, 5);
    assert.ok(e.length === 24 && b.length === 24 && series.length === 24);
    series.forEach((v, w) => assert.equal(v, 0.4 * b[w] + (3 / r.sd) * e[w]));
    assert.equal(tested, r.rising ? series : e);
    // The nominee's returns are the row's process from the start of its own stream; b follows in the same stream.
    assert.deepEqual(e, simulatedReturns(r, datasetRandom('nominee', r.id, 5), 24));
    // A mean moves e (and r) only.
    const shifted = tableNominee(r.id, 5, 0.75);
    assert.deepEqual(shifted.e, e.map(v => v + 0.75)); assert.deepEqual(shifted.b, b);
  }
  // Over many nominees: b has mean 6 and sd 15, no autocorrelation and no correlation with e; e scaled has sd 3.
  for (const id of ['idle', 'regimes-8']) {
    const bs = [], es = [], lag = [];
    for (let i = 0; i < 4000; i++) {
      const {e, b} = tableNominee(id, i);
      bs.push(...b); es.push(...e.map(v => v * 3 / row(id).sd)); lag.push(lag1Autocorrelation(b));
    }
    near(mean(bs), 6, 0.2, id); near(sampleSd(bs), 15, 0.15, id); near(mean(lag), -1 / 24, 0.01, id);   // lag-1 of 24 iid: about -1/n
    near(correlation(bs, es), 0, 0.015, id); near(sampleSd(es), 3, 0.05, id);
  }
  assert.notDeepEqual(tableNominee('bell', 1), tableNominee('bell', 2));
  assert.deepEqual(tableNominee('runs', 9), tableNominee(5, 9));
});

test('xoshiro128** matches a BigInt transcription of the reference code, and every dataset has its own state', () => {
  const reference = state => {
    let s = state.map(BigInt);
    const mask = 0xFFFFFFFFn, rotl = (x, k) => ((x << BigInt(k)) | (x >> BigInt(32 - k))) & mask;
    return () => {
      const result = (rotl((s[1] * 5n) & mask, 7) * 9n) & mask, t = (s[1] << 9n) & mask;
      s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11);
      return Number(result) / 4294967296;
    };
  };
  for (const state of [[1, 2, 3, 4], [0xFFFFFFFF, 0, 0x80000000, 12345], datasetState('study', 'bell', 0)]) {
    const fast = xoshiro128ss(state), slow = reference(state);
    for (let i = 0; i < 2000; i++) assert.equal(fast(), slow());
  }
  assert.throws(() => xoshiro128ss([0, 0, 0, 0]), RangeError);
  const states = new Set();
  for (const purpose of ['study', 'nominee']) for (const r of TABLE_ROWS) for (let index = 0; index < 50; index++)
    states.add(datasetState(purpose, r.id, index).join(','));
  assert.equal(states.size, 2 * TABLE_ROWS.length * 50);
  assert.deepEqual(datasetState('nominee', 'bell', 7), datasetState('nominee', 'bell', 7));
  assert.throws(() => datasetState('study', 'bell', -1), RangeError);
  // The uniform draws look uniform: mean 1/2, variance 1/12.
  const draws = Array.from({length: 200000}, datasetRandom('test', 'uniform', 0));
  near(mean(draws), 0.5, 0.003); near(sampleSd(draws) ** 2, 1 / 12, 0.001);
});

// ---------------------------------------------------------------------------------------------------------------
// The pass rules and the measurement.

test('a part counts exactly the protocol\'s pass rules', () => {
  // Nominees: confirmation needs at least 20 valid windows, mean > 0 and p < 0.05 / 5; the reading counts "yes".
  for (const id of ['regimes-8', 'rising']) {
    let confirmation = 0, reading = 0, lag1 = 0;
    for (let index = 0; index < 12; index++) {
      const {b, r, tested} = tableNominee(id, index), test = confirmationP(tested);
      if (test.n >= 20 && test.mean > 0 && test.p < 0.01) confirmation++;
      if (buyAndHoldReading({r, b, k: 5}).reading === 'yes') reading++;
      lag1 += test.lag1;
    }
    assert.deepEqual(runPart({part: 'nominees', row: TABLE_ROWS.indexOf(row(id)), from: 0, to: 12, reading: true}),
      {part: 'nominees', tally: {total: 12, confirmation, reading, lag1}});
  }
  // A strong mean is confirmed; without `reading` the reading is not counted.
  const strong = runPart({part: 'nominees', row: 0, from: 0, to: 10, mean: 2});
  assert.equal(strong.tally.confirmation, 10); assert.equal(strong.tally.reading, 0);
  // Search: p < 0.05 at each width whose study count exceeds the index, on the same study; found = argmax is setting 7.
  const widths = [{settings: 60, resamples: 200, studies: 3}, {settings: 120, resamples: 100, studies: 2}];
  const expected = widths.map(() => ({total: 0, count: 0, found: 0}));
  for (let index = 0; index < 3; index++) {
    const study = tableStudy('regimes-8', index, {settings: 120, strongMean: 0.4});
    widths.forEach((w, i) => {
      if (index >= w.studies) return;
      const result = searchAdjustedP({returns: study.slice(0, w.settings), eligible: Array.from({length: w.settings}, (_, c) => c), resamples: w.resamples});
      expected[i].total++;
      if (result.p < 0.05) { expected[i].count++; if (result.argmax === 7) expected[i].found++; }
    });
  }
  assert.deepEqual(runPart({part: 'search', row: 9, from: 0, to: 3, mean: 0.4, widths}), {part: 'search', tally: expected});
});

test('measure: the same options give the same record whatever the number of threads', async () => {
  const options = {nominees: 8, search: [{name: 'narrow', settings: 50, studies: 4, resamples: 40}, {name: 'narrower', settings: 30, studies: 4, resamples: 40},
    {name: 'wide', settings: 100, studies: 4, resamples: 30}]};
  const inline = await measure({...options, threads: 1}), threaded = await measure({...options, threads: 3});
  assert.deepEqual(threaded, inline);
  assert.equal(jsonText(threaded), jsonText(inline));
  assert.deepEqual(inline.options, {nominees: 8, powerNominees: 2, search: options.search.map(w => ({...w, powerStudies: 1})),
    confirmationResamples: 10000, readingResamples: 10000});
  assert.equal(inline.sizes.length, 11);
  assert.ok(inline.sizes.every(r => r.confirmation.total === 8 && r.reading.total === 8));
  assert.ok(inline.sizes.every(r => r.search.every(c => (r.id === 'rising' ? c.applies === false : c.total === 4))));
  assert.ok(inline.power.every(p => p.confirmation.total === 2 && p.search.every(c => c.detected.total === 1)));
  const blocks = formatBlocks(inline);
  for (const r of TABLE_ROWS) assert.ok(blocks.sizes.includes(`| ${r.table} |`), r.table);
  assert.ok(blocks.sizes.includes('| A rising market (bell-shaped, no timing value, 40% invested) | – | – | – |'));
  for (const word of ['Search, narrow (50 settings)', 'Search, narrower (30 settings)', 'Search, wide (100 settings)', '8 nominees per row', 'mean 6%',
    'standard deviation 15%', 'the 30 settings are the first of the 50 and these the first of the 100'])
    assert.ok(blocks.sizes.includes(word), word);
  assert.ok(blocks.power.includes('| 0.75 |'));
  await assert.rejects(measure({nominees: 3}), RangeError);
  await assert.rejects(measure({nominees: 8, search: [{settings: 24, studies: 4, resamples: 1}]}), RangeError);
  await assert.rejects(measure({nominees: 8, search: []}), RangeError);
});

test('the command line: --quick runs fast and prints both tables with four search columns; --write is refused with --quick or --settings', () => {
  const script = fileURLToPath(new URL('./calibration.mjs', import.meta.url));
  const started = performance.now();
  const output = execFileSync(process.execPath, [script, '--quick'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
  const elapsed = performance.now() - started;
  assert.ok(output.includes('| Independent, bell-shaped |') && output.includes('| 0.75 |'), output);
  for (const width of WIDTHS) assert.ok(output.includes(`Search, ${width.name} (`), width.name);
  assert.ok(elapsed < 60000, `--quick took ${(elapsed / 1000).toFixed(1)} s`);
  assert.deepEqual(parseArguments(['--quick']).measurement, {nominees: QUICK.nominees, search: WIDTHS.map((w, i) => ({...w, ...QUICK.search[i]}))});
  assert.deepEqual(parseArguments([]), {mode: 'print', threads: undefined,
    measurement: {nominees: DEFAULTS.nominees, search: WIDTHS.map((w, i) => ({...w, ...DEFAULTS.search[i]}))}});
  // The defaults: 2,000 studies per row in each family column, 800 pooled, 400 resamples each.
  assert.deepEqual(parseArguments([]).measurement.search.map(w => [w.settings, w.studies, w.resamples]),
    [[3360, 2000, 400], [2400, 2000, 400], [720, 2000, 400], [13200, 800, 400]]);
  const custom = parseArguments(['--write', '--threads', '2', '--nominees', '100', '--pooled-studies', '9', '--resamples', '7',
    '--x-studies', '11', '--l-resamples', '13', '--l-studies', '17', '--x-resamples', '19']);
  assert.equal(custom.mode, 'write'); assert.equal(custom.threads, 2); assert.equal(custom.measurement.nominees, 100);
  assert.deepEqual(custom.measurement.search.map(w => [w.settings, w.studies, w.resamples]),
    [[3360, DEFAULTS.search[0].studies, 7], [2400, 11, 19], [720, 17, 13], [13200, 9, DEFAULTS.search[3].resamples]]);
  assert.deepEqual(parseArguments(['--settings', '300', '--studies', '10']).measurement.search, [{name: '300 settings', settings: 300, studies: 10, resamples: DEFAULTS.search[0].resamples}]);
  assert.equal(parseArguments(['--rewrite-protocol']).mode, 'rewrite');
  for (const argv of [['--write', '--quick'], ['--write', '--settings', '300'], ['--write', '--rewrite-protocol'], ['--rewrite-protocol', '--quick'],
    ['--settings', '300', '--pooled-studies', '5'], ['--settings', '300', '--x-studies', '5'], ['--settings', '300', '--l-resamples', '5'],
    ['--studies', '0'], ['--x-studies', '-1'], ['--l-studies'], ['--bogus']])
    assert.throws(() => parseArguments(argv), Error, argv.join(' '));
});
