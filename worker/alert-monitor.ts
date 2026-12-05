import type { PriceAlert } from '../src/state-schema';
import { fetchMarketData } from '../src/markets';

export interface Statement {
  bind(...values: (number | string | null)[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
}
export interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
interface Minute { time: number; open: number; high: number; low: number; close: number }
interface AlertRow {
  seq: number;
  item_key: string;
  payload: string;
  next_minute: number | null;
  closing_price: number | null;
}
interface Candidate { row: AlertRow; rule: PriceAlert; from: number }
interface Hit { symbol: string; direction: PriceAlert['direction']; price: number; time: number }
const minute = 60_000;
const maximumMinutes = 24 * 60;
const maxSymbols = 20;

const active = `
  SELECT entry.seq, entry.item_key, entry.payload, cp.next_minute, cp.closing_price
  FROM desk_operations AS entry
  JOIN (
    SELECT max(seq) AS seq FROM desk_operations
    WHERE owner = ? AND item_key GLOB 'alert:*' GROUP BY item_key
  ) AS newest ON newest.seq = entry.seq
  LEFT JOIN desk_alert_checkpoints AS cp ON cp.owner = entry.owner AND cp.item_key = entry.item_key
  WHERE json_extract(entry.payload, '$.background') = 1 AND json_extract(entry.payload, '$.firedAt') IS NULL`;
const checkpoint = `
  INSERT INTO desk_alert_checkpoints (owner, item_key, next_minute, closing_price)
  SELECT ?, ?, ?, ? WHERE (SELECT max(seq) FROM desk_operations WHERE owner = ? AND item_key = ?) = ?
  ON CONFLICT(owner, item_key) DO UPDATE SET next_minute = excluded.next_minute, closing_price = excluded.closing_price
  WHERE excluded.next_minute >= desk_alert_checkpoints.next_minute`;
const fired = `
  INSERT INTO desk_operations (owner, op_id, item_key, payload)
  SELECT ?, ?, ?, ? WHERE (SELECT max(seq) FROM desk_operations WHERE owner = ? AND item_key = ?) = ?
  ON CONFLICT(owner, op_id) DO NOTHING`;
const confirmed = `
  SELECT 1 FROM desk_operations AS current
  WHERE owner = ? AND op_id = ?
  AND seq = (SELECT max(seq) FROM desk_operations WHERE owner = current.owner AND item_key = current.item_key)`;

export function showsCrossing(bar: Pick<Minute, 'open' | 'high' | 'low' | 'close'>, prior: number | undefined,
    rule: Pick<PriceAlert, 'price' | 'direction'>) {
  const { price, direction } = rule;
  // Open and close give a known order. A high and a low alone do not.
  return direction === 'up'
    ? ((bar.open < price || (prior !== undefined && prior < price)) && bar.high >= price)
        || (bar.low < price && bar.close >= price)
    : ((bar.open > price || (prior !== undefined && prior > price)) && bar.low <= price)
        || (bar.high > price && bar.close <= price);
}

async function loadMinutes(symbol: string, from: number, to: number) {
  const candles: Minute[] = [];
  const signal = AbortSignal.timeout(6_000);
  let start = from;
  for (let page = 0; start < to && page < 2; page++) {
    const query = new URLSearchParams({
      symbol, interval: '1m', startTime: String(start), endTime: String(to - 1), limit: '1000',
    });
    const rows: unknown = await fetchMarketData('klines', query, signal);
    if (!Array.isArray(rows)) throw new Error('Invalid Binance response');
    let previousTime = start - 1;
    for (const row of rows) {
      if (!Array.isArray(row)) throw new Error('Invalid Binance bar');
      const [time, open, high, low, close] = row.slice(0, 5).map(Number);
      if (!Number.isSafeInteger(time) || time < start || time >= to || time <= previousTime || time % minute !== 0
        || ![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)
        || low > Math.min(open, close) || high < Math.max(open, close)) throw new Error('Invalid Binance bar');
      candles.push({ time, open, high, low, close });
      previousTime = time;
    }
    if (rows.length < 1000) break;
    start = previousTime + minute;
  }
  return candles;
}

export async function checkPriceAlerts(db: Database, owner: string, dryRun = false, now = Date.now()) {
  const to = Math.floor(now / minute) * minute;
  const { results } = await db.prepare(active).bind(owner).all<AlertRow>();
  if (dryRun) {
    const candles = await loadMinutes('BTCUSDT', to - minute * 3, to);
    return { checked: 0, pending: 0, unavailable: [], found: [], marketReady: candles.length > 0 };
  }
  const cutoff = to - minute * maximumMinutes;
  const groups = new Map<string, Candidate[]>();
  for (const row of results) {
    const rule: PriceAlert = JSON.parse(row.payload);
    if (typeof rule.createdAt !== 'number') continue;
    const from = Math.max(cutoff, row.next_minute ?? Math.ceil(rule.createdAt / minute) * minute);
    if (from >= to) continue;
    const group = groups.get(rule.symbol) ?? [];
    group.push({ row, rule, from });
    groups.set(rule.symbol, group);
  }
  const ordered = [...groups.entries()]
    .map(([symbol, rules]) => ({ symbol, rules, from: Math.min(...rules.map(({ from }) => from)) }))
    .sort((first, second) => first.from - second.from);
  const found: Hit[] = [];
  const unavailable: string[] = [];
  let checked = 0;
  const batch = ordered.slice(0, maxSymbols);
  for (let offset = 0; offset < batch.length; offset += 4) {
    await Promise.all(batch.slice(offset, offset + 4).map(async ({ symbol, rules, from }) => {
      let candles: Minute[];
      try { candles = await loadMinutes(symbol, from, to); }
      catch { unavailable.push(symbol); return; }
      const last = candles.at(-1);
      if (!last) { unavailable.push(symbol); return; }
      const commits: Statement[] = [];
      const reported: { id: string; hit: Hit }[] = [];
      for (const { row, rule, from } of rules) {
        let previous = row.next_minute === from ? row.closing_price ?? undefined : undefined;
        const match = candles.find((bar) => {
          if (bar.time < from) return false;
          const result = showsCrossing(bar, previous, rule);
          previous = bar.close;
          return result;
        });
        if (match) {
          const id = crypto.randomUUID();
          const fireAt = match.time + minute - 1;
          commits.push(db.prepare(fired).bind(owner, id, row.item_key,
            JSON.stringify({ ...rule, firedAt: fireAt, source: 'history' }), owner, row.item_key, row.seq));
          reported.push({ id, hit: { symbol, direction: rule.direction, price: rule.price, time: fireAt } });
        } else if (last.time >= from) {
          commits.push(db.prepare(checkpoint).bind(owner, row.item_key, last.time + minute, last.close, owner, row.item_key, row.seq));
        }
      }
      if (commits.length) await db.batch(commits);
      for (const { id, hit } of reported) {
        const result = await db.prepare(confirmed).bind(owner, id).all();
        if (result.results.length) found.push(hit);
      }
      checked++;
    }));
  }
  found.sort((a, b) => a.time - b.time);
  return { checked, pending: Math.max(0, ordered.length - maxSymbols), unavailable, found };
}
