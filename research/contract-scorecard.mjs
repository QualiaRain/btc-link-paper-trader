import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Prices and fees in the export are in ten-thousandths of a dollar.
const UNITS_PER_DOLLAR = 10_000;
const sides = new Set(['yes', 'no']);

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function asObject(value, field) {
  let parsed;
  try { parsed = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { throw new Error(`Invalid JSON in ${field}`); }
  requireValue(parsed && typeof parsed === 'object' && !Array.isArray(parsed),
    `Expected object in ${field}`);
  return parsed;
}

const isTime = value => Number.isSafeInteger(value) && value > 0;
const isAmount = value => Number.isInteger(value) && value >= 0 && value <= UNITS_PER_DOLLAR;

function normalize(row, index) {
  const label = `Row ${index + 1}`;
  requireValue(row && typeof row === 'object', `${label}: invalid row`);
  const d = asObject(row.decision, `${label} decision`);
  requireValue(typeof row.ticker === 'string' && row.ticker.length > 0 &&
    d.ticker === row.ticker, `${label}: inconsistent ticker`);
  requireValue(isTime(row.issued) && isTime(row.closes) && row.issued < row.closes &&
    d.issued === row.issued && d.closes === row.closes, `${label}: inconsistent times`);
  requireValue(typeof d.model === 'string' && d.model.trim().length > 0 &&
    sides.has(d.call) && typeof d.trade === 'boolean', `${label}: invalid forecast`);
  requireValue(isAmount(d.price) && isAmount(d.fee), `${label}: invalid price or fee units`);
  if (row.outcome === null) {
    requireValue(row.settled === null && row.receipt === null, `${label}: pending row has settlement evidence`);
  } else {
    requireValue(sides.has(row.outcome) && isTime(row.settled) && row.settled >= row.closes,
      `${label}: invalid settlement`);
    const receipt = asObject(row.receipt, `${label} receipt`);
    requireValue(receipt.outcome === row.outcome && receipt.settled === row.settled,
      `${label}: inconsistent settlement receipt`);
  }
  return { ticker: row.ticker, model: d.model, call: d.call, trade: d.trade,
    outcome: row.outcome, price: d.price, fee: d.fee };
}

function summarize(rows) {
  let settled = 0, correct = 0, settledTrades = 0, wins = 0, pendingTrades = 0,
    entry = 0, fees = 0, payout = 0, pendingCost = 0;
  for (const r of rows) {
    if (r.outcome === null) {
      if (r.trade) {
        pendingTrades++;
        pendingCost += r.price + r.fee;
      }
      continue;
    }
    settled++;
    if (r.call === r.outcome) correct++;
    if (!r.trade) continue;
    settledTrades++;
    entry += r.price;
    fees += r.fee;
    if (r.call === r.outcome) {
      wins++;
      payout += UNITS_PER_DOLLAR;
    }
  }
  const net = payout - entry - fees;
  return {
    forecasts: rows.length,
    settledForecasts: settled,
    pendingForecasts: rows.length - settled,
    correctForecasts: correct,
    accuracy: settled ? correct / settled : null,
    skippedForecasts: rows.filter(r => !r.trade).length,
    settledSimulatedTrades: settledTrades,
    pendingSimulatedTrades: pendingTrades,
    winningTrades: wins,
    losingTrades: settledTrades - wins,
    // The share of the settled trades that won, beside the share that had to win to pay for what they cost. A win
    // pays one dollar, so realized net = (tradeWinRate - breakEvenWinRate) * settledSimulatedTrades.
    tradeWinRate: settledTrades ? wins / settledTrades : null,
    breakEvenWinRate: settledTrades ? (entry + fees) / (UNITS_PER_DOLLAR * settledTrades) : null,
    entryCostUsd: entry / UNITS_PER_DOLLAR,
    feeUsd: fees / UNITS_PER_DOLLAR,
    payoutUsd: payout / UNITS_PER_DOLLAR,
    realizedNetUsd: net / UNITS_PER_DOLLAR,
    returnOnSettledCost: entry + fees ? net / (entry + fees) : null,
    pendingCostUsd: pendingCost / UNITS_PER_DOLLAR,
  };
}

/**
 * Score a snapshot of binary forecasts. No network, backfill, or trade execution.
 * Input: array of rows, or a complete export with a rows array.
 */
export function contractScorecard(snapshot) {
  const rows = Array.isArray(snapshot) ? snapshot : snapshot?.rows;
  requireValue(Array.isArray(rows), 'Expected an array of forecast rows');
  if (!Array.isArray(snapshot)) {
    requireValue(!snapshot.has_more && !snapshot.model_projection?.truncated &&
      snapshot.model_projection?.next_offset == null, 'Incomplete or truncated export');
  }
  const normalized = rows.map(normalize);
  requireValue(new Set(normalized.map(r => r.ticker)).size === normalized.length,
    'Duplicate contract ticker');
  const models = [...new Set(normalized.map(r => r.model))].sort();
  return {
    schema: 'paper-trail-contract-scorecard/v1',
    simulation: true,
    market: 'binary-contract',
    settlement: 'recorded-receipt',
    ...summarize(normalized),
    byModel: models.map(model => ({ model, ...summarize(normalized.filter(r => r.model === model)) })),
  };
}

async function main() {
  if (process.argv.length !== 3) throw new Error('Usage: node research/contract-scorecard.mjs <snapshot.json>');
  const text = await readFile(process.argv[2], 'utf8');
  let snapshot;
  // Node's own message for invalid JSON quotes the text around the error, and that text is a private snapshot.
  try { snapshot = JSON.parse(text); } catch { throw new Error('The snapshot is not valid JSON'); }
  process.stdout.write(JSON.stringify(contractScorecard(snapshot), null, 2) + '\n');
}

// Run as a command? Compared by real path on both sides: reached through a symbolic link, the command would
// otherwise not recognise itself, do nothing and exit 0.
const invoked = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
})();
if (invoked) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
