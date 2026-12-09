import type { PriceAlert } from '../src/state-schema';
import { alertMinute as minute, loadAlertMarketData, parseAlertMinutes, type AlertMarketData, type AlertMinute } from '../src/alert-market-data';

export interface Statement {
  bind(...values: (number | string | null)[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
}
export interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
interface AlertRow {
  seq: number;
  item_key: string;
  payload: string;
  next_minute: number | null;
  closing_price: number | null;
}
interface Candidate { row: AlertRow; rule: PriceAlert; from: number }
interface Hit { symbol: string; direction: PriceAlert['direction']; price: number; time: number }
const maximumMinutes = 24 * 60;
const maxSymbols = 20;

const active = `
  SELECT entry.seq, entry.item_key, entry.payload, cp.next_minute, cp.closing_price
  FROM desk_operations AS entry
  JOIN (
    SELECT max(seq) AS seq FROM desk_operations
    WHERE owner = ? AND item_key LIKE 'alert:%' GROUP BY item_key
  ) AS newest ON newest.seq = entry.seq
  LEFT JOIN desk_alert_checkpoints AS cp ON cp.owner = entry.owner AND cp.item_key = entry.item_key
  WHERE CAST(json_extract(entry.payload, '$.background') AS TEXT) IN ('1', 'true')
    AND json_extract(entry.payload, '$.firedAt') IS NULL`;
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
  SELECT 1 FROM desk_operations AS current_op
  WHERE owner = ? AND op_id = ?
  AND seq = (SELECT max(seq) FROM desk_operations WHERE owner = current_op.owner AND item_key = current_op.item_key)`;

export function showsCrossing(bar: AlertMinute, prior: number | undefined,
    rule: Pick<PriceAlert, 'price' | 'direction'>) {
  const { price, direction } = rule;
  // Open and close give a known order. A high and a low alone do not.
  return direction === 'up'
    ? ((bar.open < price || (prior !== undefined && prior < price)) && bar.high >= price)
        || (bar.low < price && bar.close >= price)
    : ((bar.open > price || (prior !== undefined && prior > price)) && bar.low <= price)
        || (bar.high > price && bar.close <= price);
}

async function groupPlan(db: Database, owner: string, to: number) {
  const { results } = await db.prepare(active).bind(owner).all<AlertRow>();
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
  return [...groups.entries()]
    .map(([symbol, rules]) => ({ symbol, rules, from: Math.min(...rules.map(({ from }) => from)) }))
    .sort((first, second) => first.from - second.from);
}

export async function priceAlertPlan(db: Database, owner: string) {
  const to = Math.floor(Date.now() / minute) * minute;
  const groups = await groupPlan(db, owner, to);
  return { markets: groups.slice(0, maxSymbols).map(({ symbol, from }) => ({ symbol, from, to })),
    pending: Math.max(0, groups.length - maxSymbols), sample: { symbol: 'BTCUSDT', from: to - minute * 3, to } };
}

export async function checkPriceAlerts(db: Database, owner: string, dryRun = false, supplied?: AlertMarketData) {
  const to = Math.floor(Date.now() / minute) * minute;
  if (supplied && (typeof supplied.symbol !== 'string' || !/^[\p{L}\p{N}]{1,30}USDT$/u.test(supplied.symbol)
    || !Number.isSafeInteger(supplied.from) || !Number.isSafeInteger(supplied.to) || supplied.from <= 0
    || supplied.to > to || supplied.from >= supplied.to || supplied.to - supplied.from > maximumMinutes * minute)) {
    throw new Error('Invalid market data interval');
  }
  const suppliedBars = supplied && parseAlertMinutes(supplied.bars, supplied.from, supplied.to);
  if (dryRun) {
    const sample = suppliedBars ?? parseAlertMinutes((await loadAlertMarketData({ symbol: 'BTCUSDT', from: to - minute * 3, to })).bars, to - minute * 3, to);
    return { checked: 0, pending: 0, unavailable: [], found: [], marketReady: sample.length > 0 };
  }
  const ordered = await groupPlan(db, owner, to);
  const found: Hit[] = [];
  const unavailable: string[] = [];
  let checked = 0;
  const batch = supplied ? ordered.filter(({ symbol }) => symbol === supplied.symbol) : ordered.slice(0, maxSymbols);
  for (let offset = 0; offset < batch.length; offset += 4) {
    await Promise.all(batch.slice(offset, offset + 4).map(async ({ symbol, rules, from }) => {
      let candles: AlertMinute[];
      try {
        if (supplied && supplied.from > from) { unavailable.push(symbol); return; }
        candles = suppliedBars ?? parseAlertMinutes((await loadAlertMarketData({ symbol, from, to })).bars, from, to);
      }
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
