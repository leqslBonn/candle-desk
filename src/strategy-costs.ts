// Strategy (MSTR) bitcoin average cost, as each 8-K filing reports it on strategy.com's public ledger.
// The filing's own aggregate average is used rather than one rebuilt from purchases, because
// Strategy has also sold bitcoin.

export const strategyLedgerUrl = 'https://api.strategy.com/v2/btc/ledgerData';
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/** [filing date (UTC), average cost per BTC in USD, BTC held]. */
export type StrategyCostRow = [string, number, number];

export function parseStrategyLedger(input: unknown): StrategyCostRow[] {
  const data = (input as { data?: unknown })?.data;
  if (!Array.isArray(data)) throw new Error('Invalid Strategy ledger');
  const byDay = new Map<string, StrategyCostRow>();
  for (const entry of data) {
    const { date, avg_btc_cost_usd: cost, btc_holdings: held } = (entry ?? {}) as Record<string, unknown>;
    if (typeof date !== 'string' || !isoDay.test(date)) continue;
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost <= 0) continue;
    if (typeof held !== 'number' || !Number.isFinite(held) || held <= 0) continue;
    // Two filings on one day: keep the larger holding, which is the later one.
    const known = byDay.get(date);
    if (!known || held > known[2]) byDay.set(date, [date, cost, held]);
  }
  const rows = [...byDay.values()].sort(([a], [b]) => (a < b ? -1 : 1));
  if (!rows.length) throw new Error('Strategy ledger has no usable rows');
  return rows;
}

export function validStrategyRows(input: unknown): input is StrategyCostRow[] {
  if (!Array.isArray(input) || !input.length) return false;
  let last = '';
  return input.every((row) => {
    const valid = Array.isArray(row) && row.length === 3 && typeof row[0] === 'string' && isoDay.test(row[0])
      && row[0] > last && Number.isFinite(row[1]) && row[1] > 0 && Number.isFinite(row[2]) && row[2] > 0;
    if (valid) last = row[0];
    return valid;
  });
}
