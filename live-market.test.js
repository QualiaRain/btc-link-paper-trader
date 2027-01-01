// Live reads against a stand-in that behaves like the real candle endpoint did on 2027-01-01: rows newest first, minutes
// without a trade left out, start and end honoured, the minute in progress included (with its price so far) when no
// bounds are given, and one body per URL served from a cache for 300 seconds. That cache is shared with everybody: other
// programs ask for the plain granularity, start and end while the last minute is still running, so that URL answers with
// an unfinished minute afterwards. A URL nobody else uses is answered by the exchange itself. In the first tenth of a second
// after a minute ended, an answer can still lack that minute. No network is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchLiveMarket} from './market.js';
import {createAccount, ingest} from './engine.js';

const M = 60000, BASE = 'https://api.exchange.coinbase.com', NOON = Date.UTC(2027, 0, 1, 12), SKIPPED = 'Insufficient, stale or conflicting completed history';
const closeAt = (asset, bucket) => {
  const m = bucket / M, [base, size] = asset === 'BTC' ? [49000, 30] : [7.4, .02];
  return Math.round((base + size * Math.sin(m / 9) + size * .1 * (m % 7)) * 1e4) / 1e4;
};
function exchange({now = NOON, empty = {}, cacheMs = 300000} = {}) {
  const cache = new Map(), x = {now, empty, requests: [], fail: {}, lastBucket: null, publishMs: 100, rows: null, latencyMs: 0, tickerAgeMs: 800, mid: {}};
  const candles = (asset, query, now) => {
    const current = Math.floor(now / M) * M, bounded = query.has('start') && query.has('end');
    const from = bounded ? Date.parse(query.get('start')) : current - 349 * M, to = bounded ? Date.parse(query.get('end')) : current, rows = [];
    for (let t = Math.min(to, current, x.lastBucket ?? Infinity); t >= from; t -= M) {
      if (x.empty[asset]?.has(t) || t < current && now - t - M < x.publishMs) continue;
      const open = closeAt(asset, t - M), part = Math.min(1, (now - t) / M), close = open + (closeAt(asset, t) - open) * part;
      rows.push([t / 1000, Math.min(open, close), Math.max(open, close), open, close, 2.5 * part]);
    }
    return rows;
  };
  x.fetch = async url => {
    const u = new URL(url), [, asset, kind] = /^\/products\/(BTC|LINK)-USD\/(candles|ticker)$/.exec(u.pathname);
    x.requests.push(String(url));
    let body;
    if (kind === 'ticker') {
      const mid = x.mid[asset] ?? closeAt(asset, Math.floor(x.now / M) * M - M);
      body = {price: String(mid), bid: String(mid * .9999), ask: String(mid * 1.0001), time: new Date(x.now - x.tickerAgeMs).toISOString()};
    } else {
      let hit = cache.get(u.href);
      if (!hit || x.now - hit.at >= cacheMs) {
        const others = [...u.searchParams.keys()].sort().join() === 'end,granularity,start' ? Date.parse(u.searchParams.get('end')) + M / 2 : NaN;
        const at = others < x.now && x.now - others < cacheMs ? others : x.now; // halfway through the last minute asked for
        cache.set(u.href, hit = {at, body: x.rows ?? candles(asset, u.searchParams, at)});
      }
      body = hit.body;
    }
    await null;
    x.now += x.latencyMs; x.latencyMs = 0; // the first answer of a read takes this long
    return {ok: true, status: 200, json: async () => structuredClone(body)};
  };
  return x;
}
async function using(x, run) {
  const priorFetch = globalThis.fetch, priorNow = Date.now;
  globalThis.fetch = x.fetch; Date.now = () => x.now;
  try { return await run(); } finally { globalThis.fetch = priorFetch; Date.now = priorNow; }
}
const trim = (frame, lookback) => { for (const a of ['BTC', 'LINK']) frame.history[a] = frame.history[a].slice(-lookback - 1); return frame; };
const skips = account => account.ledger.filter(e => e.type === 'decision_skipped' && e.reason === SKIPPED);

test('candles are asked for with the last 300 completed minutes as bounds and the app label last, built from the clock', async () => {
  const x = exchange({now: NOON + 20500});
  const frame = await using(x, () => fetchLiveMarket(420000));
  const query = '?granularity=60&start=2027-01-01T07%3A00%3A00.000Z&end=2027-01-01T11%3A59%3A00.000Z&client=paper-trail';
  assert.deepEqual(x.requests.sort(), ['BTC', 'LINK'].flatMap(a => [`${BASE}/products/${a}-USD/candles${query}`, `${BASE}/products/${a}-USD/ticker`]).sort());
  assert.equal(frame.provenance.BTC.candlesURL, `${BASE}/products/BTC-USD/candles${query}`);
  assert.equal(frame.history.BTC.length, 300);
  assert.deepEqual(frame.history.BTC.at(-1), {time: NOON, price: closeAt('BTC', NOON - M)});
});

test('without the client label the same read gets another program\'s cached copy with an unfinished minute', async () => {
  const final = {time: NOON, price: closeAt('BTC', NOON - M)};
  const labelled = exchange({now: NOON + 1000});
  assert.deepEqual((await using(labelled, () => fetchLiveMarket(420000))).history.BTC.at(-1), final);
  const plain = exchange({now: NOON + 1000}), answer = plain.fetch;
  plain.fetch = url => { const u = new URL(url); u.searchParams.delete('client'); return answer(u); };
  const last = (await using(plain, () => fetchLiveMarket(420000))).history.BTC.at(-1);
  assert.equal(last.time, NOON);
  assert.notEqual(last.price, final.price, 'start and end alone do not avoid the shared cache');
});

test('a minute counts as finished one second after it ended, so an early read cannot leave an answer without it in the shared cache', async () => {
  const x = exchange({now: NOON + 60}), lastAsked = () => new URL(x.requests.find(r => r.includes('/candles'))).searchParams.get('end');
  const at = async ms => { x.now = NOON + ms; x.requests = []; return (await using(x, () => fetchLiveMarket(60000))).history.BTC.at(-1); };
  for (const early of [0, 60, 999]) {
    assert.deepEqual(await at(early), {time: NOON - M, price: closeAt('BTC', NOON - 2 * M)});
    assert.equal(lastAsked(), '2027-01-01T11:58:00.000Z');
  }
  for (const later of [1000, 5400, 59999]) {
    assert.deepEqual(await at(later), {time: NOON, price: closeAt('BTC', NOON - M)}, 'nobody is served a copy without the newest minute');
    assert.equal(lastAsked(), '2027-01-01T11:59:00.000Z');
  }
});

test('default 7-minute decisions are never skipped or made on an unfinished minute while replies are cached for 5 minutes', async () => {
  for (let phase = 0; phase < 5; phase++) {
    const from = NOON + phase * M + 4300, x = exchange({now: from, empty: {LINK: new Set([NOON + 9 * M])}});
    await using(x, async () => {
      const account = createAccount({mode: 'live'}), {horizonMs, lookbackIntervals} = account.config;
      assert.equal(horizonMs, 7 * M);
      for (; x.now <= from + 22 * M; x.now += 10000) {
        const frame = trim(await fetchLiveMarket(horizonMs), lookbackIntervals);
        for (const asset of ['BTC', 'LINK']) for (const row of frame.history[asset])
          assert.equal(row.price, closeAt(asset, row.time - M), `${asset} minute ending ${new Date(row.time).toISOString()} is its final close`);
        ingest(account, frame);
      }
      assert.deepEqual(skips(account), []);
      assert.equal(account.forecasts.length, 8, 'both assets at 0, 7, 14 and 21 minutes');
      assert.equal(account.forecasts.filter(f => f.status === 'settled').length, 6);
    });
  }
});

test('a minute that ends while the request is in flight is not taken from a body made before it ended', async () => {
  const x = exchange({now: NOON + 59900});
  x.latencyMs = 300;
  const cutShort = [NOON / 1000, 1, 50000, 10, 20, .1]; // noon's minute, still open when this body was made
  x.rows = [cutShort, ...Array.from({length: 20}, (_, i) => [(NOON - (i + 1) * M) / 1000, 9, 11, 10, 10, 1])];
  const frame = await using(x, () => fetchLiveMarket(60000));
  assert.ok(frame.time > NOON + M);
  for (const asset of ['BTC', 'LINK']) assert.deepEqual(frame.history[asset].at(-1), {time: NOON, price: 10});
});

test('old or empty minute history does not stop settlement, the stop loss or the session end, and each skip is in the ledger', async () => {
  const x = exchange({now: NOON + 4300});
  await using(x, async () => {
    const account = createAccount({mode: 'live', horizonMs: M, durationMs: 12 * M, lookbackIntervals: 1, bufferBps: 0, feeBps: 0, slippageBps: 0, stopLossBps: 50});
    const tick = async () => { const frame = trim(await fetchLiveMarket(M), 1); ingest(account, frame); return frame; };
    await tick();
    assert.equal(account.forecasts.length, 2);
    x.lastBucket = NOON - M; // the exchange publishes no newer minute from here on, but quotes go on
    x.now += M; await tick();
    assert.equal(account.forecasts.filter(f => f.status === 'settled').length, 2);
    const before = skips(account).length, open = account.forecasts.length;
    account.cash -= 100; account.positions.BTC = {qty: 100 / 49000, costBasis: 100}; // a position opened by hand
    x.now += 6 * M; x.mid.BTC = 40000;
    const old = await tick();
    assert.ok(x.now - old.history.BTC.at(-1).time > 5 * M);
    assert.ok(account.ledger.some(e => e.type === 'stop_loss' && e.asset === 'BTC'));
    assert.equal(account.positions.BTC.qty, 0);
    assert.equal(account.forecasts.length, open);
    assert.deepEqual(skips(account).slice(before).map(e => e.asset), ['LINK'], 'BTC was skipped for its stop loss, LINK for its history');
    x.rows = []; x.now += M;
    const empty = await tick();
    assert.deepEqual(empty.history, {BTC: [], LINK: []});
    assert.deepEqual(skips(account).slice(before + 1).map(e => e.asset), ['BTC', 'LINK']);
    x.now += 5 * M; await tick();
    assert.equal(account.status, 'completed');
  });
});

test('the same-price rule needs no minute history', async () => {
  const x = exchange({now: NOON + 4300});
  x.rows = [];
  await using(x, async () => {
    const account = createAccount({mode: 'live', model: 'same-price'});
    ingest(account, await fetchLiveMarket(420000));
    assert.equal(account.forecasts.length, 2);
    assert.deepEqual(skips(account), []);
  });
});

test('malformed candle replies are still refused', async () => {
  const good = Array.from({length: 20}, (_, i) => [(NOON - (i + 1) * M) / 1000, 9, 11, 10, 10, 1]);
  for (const [rows, message] of [[{message: 'down'}, /Invalid Coinbase candle response/], [[[1, 2, 3]], /Invalid candle row/],
    [[[NOON / 1000 - 30, 9, 11, 10, 10, 1]], /Invalid minute bucket/], [[[NOON / 1000 - 60, 0, 11, 10, 10, 1]], /Invalid market price/],
    [[[NOON / 1000 - 60, 9, 10, 10, 11, 1]], /Invalid candle OHLC bounds/], [[...good, [NOON / 1000 - 60, 9, 11, 10, 10.5, 1]], /Conflicting duplicate minute/]]) {
    const x = exchange({now: NOON + 4300});
    x.rows = rows;
    await assert.rejects(using(x, () => fetchLiveMarket(60000)), message);
  }
});

test('a last trade far from this computer\'s time is refused with a message that names the likely cause', async () => {
  for (const [age, message] of [
    [-20000, "BTC: last trade is 20 s in the future; this computer's clock is probably slow"],
    [-5001, "BTC: last trade is 5 s in the future; this computer's clock is probably slow"],
    [150400, "BTC: last trade is 150 s old; the market may be quiet or this computer's clock may be fast"]]) {
    const x = exchange({now: NOON + 4300});
    x.tickerAgeMs = age;
    await assert.rejects(using(x, () => fetchLiveMarket(60000)), {message});
  }
  for (const age of [-5000, 120000]) {
    const x = exchange({now: NOON + 4300});
    x.tickerAgeMs = age;
    assert.equal((await using(x, () => fetchLiveMarket(60000))).provenance.BTC.lastTradeAgeMs, age);
  }
});

test('the exported assumptions are true for any lookback', async () => {
  const x = exchange({now: NOON + 4300}), {assumptions} = await using(x, () => fetchLiveMarket(60000));
  assert.match(assumptions.trend, /^The core uses the configured number of earlier observations and actual elapsed time\./);
  assert.match(assumptions.warmup, /most recent completed one-minute observations per asset, up to lookback \+ 1;/);
});
