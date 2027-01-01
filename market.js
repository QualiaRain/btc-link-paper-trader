// Public read-only data. No credentials, wallets or trading endpoints.
export {fetchHistoricalRange} from './replay.js';
const BASE = 'https://api.exchange.coinbase.com';
const ASSETS = ['BTC', 'LINK'];
const MINUTE = 60_000;
const HORIZONS = new Set([MINUTE, 5*MINUTE, 7*MINUTE, 15*MINUTE, 60*MINUTE, 420*MINUTE, 1440*MINUTE]);
const DOCUMENTATION = {
  ticker: 'https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker',
  candles: 'https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles'
};

function price(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error('Invalid market price');
  return number;
}

async function readJSON(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {signal: controller.signal, credentials: 'omit', cache: 'no-store'});
    if (!response.ok) throw new Error(`Market source HTTP ${response.status}`);
    const data = await response.json();
    return {data, receivedAt: Date.now(), url: String(url)};
  } catch (error) {
    throw new Error(`Market data unavailable (${String(url).split('?')[0]}): ${error.message}`);
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadSample() {
  const {data} = await readJSON(new URL('./data/sample.json', import.meta.url));
  if (!Array.isArray(data.prices) || data.prices.length < 8) throw new Error('Incomplete replay sample');
  let previous = -Infinity;
  const histories = {BTC: [], LINK: []};
  const halfSpread = Number(data.assumptions.halfSpreadBps) / 10_000;
  if (!Number.isFinite(halfSpread) || halfSpread < 0 || halfSpread >= 1) throw new Error('Invalid assumed spread');
  const frames = data.prices.map(row => {
    const [time, btc, link] = row;
    if (!Number.isSafeInteger(time) || time <= previous) throw new Error('Replay times must increase');
    previous = time;
    const quotes = {};
    for (const [asset, value] of [['BTC', btc], ['LINK', link]]) {
      const mid = price(value);
      histories[asset].push({time, price: mid});
      if (histories[asset].length > 300) histories[asset].shift();
      quotes[asset] = {bid: mid*(1-halfSpread), ask: mid*(1+halfSpread), mid,
        observedAt: time, receivedAt: time, exchangeTime: time,
        source: 'Historical Coinbase candle close with ASSUMED 2 bps half-spread',
        simulatedQuote: true};
    }
    return {time, quotes, history: {BTC: histories.BTC.slice(), LINK: histories.LINK.slice()}};
  });
  return {source: data.source, capturedAt: data.capturedAt, periodStart: data.periodStart,
    periodEnd: data.periodEnd, assumptions: data.assumptions, documentation: data.documentation, frames};
}

// Per-asset coverage of the bundled sample, in the shape fetchHistoricalRange records for a date range:
// which minutes of the sample's own window [periodStart, periodEnd] carry an observation. The sample keeps only
// minutes observed for BOTH assets, so both blocks are equal; missing minutes are listed, never filled. A run
// takes its first `warmupFrameCount` frames (inside this window) as warmup, so `warmupObservedCount` counts them.
export function sampleCoverage(sample, warmupFrameCount = 0) {
  const frames = sample.frames, start = sample.periodStart ?? frames[0]?.time, end = sample.periodEnd ?? frames.at(-1)?.time;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start || start % MINUTE || end % MINUTE)
    throw new Error('Sample period must be UTC minute-close timestamps');
  if (!Number.isInteger(warmupFrameCount) || warmupFrameCount < 0 || warmupFrameCount > frames.length)
    throw new Error('Invalid warmup frame count');
  const seen = new Set(frames.map(f => f.time));
  if (seen.size !== frames.length || frames.some(f => !Number.isSafeInteger(f.time) || f.time % MINUTE || f.time < start || f.time > end))
    throw new Error('Sample observations must be unique UTC minute-close timestamps inside its period');
  const missing = [];
  for (let t = start; t <= end; t += MINUTE) if (!seen.has(t)) missing.push(t);
  const expectedCount = (end-start)/MINUTE+1, observedCount = seen.size;
  const block = () => ({expectedCount, observedCount, missingCount: missing.length, missingTimes: missing.slice(),
    missingFraction: missing.length/expectedCount, startPresent: seen.has(start), endPresent: seen.has(end),
    warmupObservedCount: warmupFrameCount, duplicateRows: 0});
  return Object.fromEntries(ASSETS.map(asset => [asset, block()]));
}

// The 300 buckets that end with the last completed minute, as the query of the candle URL.
// KEEP `client`. Coinbase's servers keep one answer per URL for up to five minutes and give it to everybody. Other programs
// ask for this same granularity, start and end while the last minute is still running, so without the label we get their
// old copy, with that minute missing or its price unfinished (8 of 8 reads on the real API on 2027-01-01; with it 0 of 8).
// The label makes the URL this app's own. It names the app only and says nothing about the user.
// A minute counts as finished one second after it ended. An answer made in the first tenth of a second can still lack it (2 of
// 23 such reads on that day), and the cache would repeat that answer to all users of this app for the rest of the minute.
const SETTLE_MS = 1000;
function candleQuery(now) {
  const end = Math.floor((now - SETTLE_MS) / MINUTE) * MINUTE - MINUTE;
  return {end, query: new URLSearchParams({granularity: '60', start: new Date(end - 299*MINUTE).toISOString(),
    end: new Date(end).toISOString(), client: 'paper-trail'})};
}

// `end` is the last bucket asked for. A later one is never used: it was still open when the request was made, so the
// answer may hold an unfinished price even if that minute has ended by the time it arrives.
// Short or old history is returned as it is. The engine skips a trend forecast it cannot make from it and records that,
// while settlement, stops, limits and the session end go on with the fresh quote.
function completedHistory(rows, receivedAt, end) {
  if (!Array.isArray(rows)) throw new Error('Invalid Coinbase candle response');
  const cutoff = Math.floor(receivedAt / MINUTE) * MINUTE;
  const seen = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6) throw new Error('Invalid candle row');
    const bucket = Number(row[0])*1000;
    if (!Number.isSafeInteger(bucket) || bucket % MINUTE) throw new Error('Invalid minute bucket');
    const closeTime = bucket + MINUTE;
    if (closeTime > cutoff || bucket > end) continue;
    const low = price(row[1]), high = price(row[2]), open = price(row[3]), close = price(row[4]);
    if (low > Math.min(open, close) || high < Math.max(open, close)) throw new Error('Invalid candle OHLC bounds');
    if (seen.has(closeTime) && seen.get(closeTime) !== close) throw new Error('Conflicting duplicate minute');
    seen.set(closeTime, close);
  }
  return [...seen].sort((a,b) => a[0]-b[0]).slice(-300).map(([time, price]) => ({time, price}));
}

export async function fetchLiveMarket(horizonMs) {
  if (!HORIZONS.has(horizonMs)) throw new Error('Unsupported forecast horizon');
  const {end, query} = candleQuery(Date.now());
  const reads = await Promise.all(ASSETS.map(async asset => {
    const [candles, ticker] = await Promise.all([
      readJSON(`${BASE}/products/${asset}-USD/candles?${query}`),
      readJSON(`${BASE}/products/${asset}-USD/ticker`)
    ]);
    const exchangeTime = Date.parse(ticker.data.time);
    if (!Number.isFinite(exchangeTime)) throw new Error(`${asset}: invalid exchange timestamp`);
    const age = ticker.receivedAt-exchangeTime;
    const seconds = Math.round(Math.abs(age)/1000);
    if (age < -5000) throw new Error(`${asset}: last trade is ${seconds} s in the future; this computer's clock is probably slow`);
    if (age > 120_000) throw new Error(`${asset}: last trade is ${seconds} s old; the market may be quiet or this computer's clock may be fast`);
    const bid = price(ticker.data.bid), ask = price(ticker.data.ask);
    if (bid > ask) throw new Error(`${asset}: crossed bid/ask quote`);
    return {asset, history: completedHistory(candles.data, candles.receivedAt, end),
      quote: {bid, ask, mid: (bid+ask)/2, observedAt: ticker.receivedAt,
        receivedAt: ticker.receivedAt, exchangeTime, exchangeTimestamp: ticker.data.time,
        lastTradePrice: price(ticker.data.price), source: 'Coinbase Exchange public ticker bid/ask',
        url: ticker.url, simulatedQuote: false},
      provenance: {candlesURL: candles.url, candlesReceivedAt: candles.receivedAt,
        tickerURL: ticker.url, tickerReceivedAt: ticker.receivedAt,
        lastTradeAgeMs: age, candleCount: candles.data.length}};
  }));
  const time = Date.now();
  const quotes = {}, history = {}, provenance = {};
  for (const item of reads) {
    quotes[item.asset] = item.quote;
    history[item.asset] = item.history.filter(point => point.time <= time);
    provenance[item.asset] = item.provenance;
  }
  return {time, quotes, history, provenance, horizonMs, source: 'Coinbase Exchange public REST',
    receivedAt: time, documentation: DOCUMENTATION,
    assumptions: {warmup: 'Each frame stores the most recent completed one-minute observations per asset, up to lookback + 1; missing minutes are not filled.',
      trend: 'The core uses the configured number of earlier observations and actual elapsed time. Scaling a short recent trend to long horizons is an assumption, not calibrated predictive evidence.',
      timestamps: 'observedAt is local HTTP receipt time. exchangeTime is last-trade event time, not a separately timestamped order-book update.',
      execution: 'Public snapshots are not executable orders. Paper fills omit latency, market impact and queue position.'}};
}
