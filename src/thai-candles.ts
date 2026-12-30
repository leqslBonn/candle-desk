import type { UTCTimestamp } from 'lightweight-charts';
import type { Candle } from './binance';
import type { ThaiSource } from './thai-markets';
import { bucketOpen, candleClose, intervals, type Interval } from './timeframes';

export type ThaiRow = [time: number, open: number, high: number, low: number, close: number, volume: number];
export interface ThaiBars { rows: ThaiRow[]; marketTime: number }

const round = (value: number) => Math.round(value * 10_000) / 10_000;

/** Merges a later row into its bucket. */
function extend(bar: ThaiRow, row: ThaiRow, volume: number) {
  bar[2] = Math.max(bar[2], row[2]);
  bar[3] = Math.min(bar[3], row[3]);
  bar[4] = row[4];
  bar[5] = volume;
}

/**
 * Reads Yahoo's chart answer. Yahoo leaves null rows for bars without trades, stamps daily bars at the SET open,
 * and may end with a row stamped at the last trade, so every row is moved to its bucket's opening time.
 */
export function parseYahooChart(body: unknown, interval: ThaiSource): ThaiBars {
  const result = (body as { chart?: { result?: any[] } } | null)?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const times = result?.timestamp;
  // Asked for more than it keeps, Yahoo silently answers with coarser bars.
  if (!quote || !Array.isArray(times) || result.meta?.dataGranularity !== interval) throw new Error('Unexpected Yahoo chart');
  const offset = Number(result.meta.gmtoffset);
  if (!Number.isFinite(offset)) throw new Error('Missing Yahoo time zone');
  const size = intervals[interval].seconds;
  const shift = interval === '1d' ? offset : 0;
  // Overnight Yahoo blanks the close of the latest daily bar but still reports it as the market price of that day.
  const day = (stamp: number) => Math.floor((stamp + offset) / 86_400);
  const latestClose = (stamp: unknown, index: number) => interval === '1d' && index === times.length - 1
    && typeof stamp === 'number' && day(stamp) === day(Number(result.meta.regularMarketTime)) ? result.meta.regularMarketPrice : null;
  const rows: ThaiRow[] = [];
  times.forEach((stamp: unknown, index: number) => {
    const values = [quote.open?.[index], quote.high?.[index], quote.low?.[index], quote.close?.[index] ?? latestClose(stamp, index)];
    if (typeof stamp !== 'number' || !values.every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)) return;
    const [open, high, low, close] = values.map(round);
    const time = Math.floor((stamp + shift) / size) * size;
    const volume = Number(quote.volume?.[index]) || 0;
    const row: ThaiRow = [time, open, Math.max(open, high, low, close), Math.min(open, high, low, close), close, volume];
    const last = rows.at(-1);
    if (last && time < last[0]) return;
    // The trailing row repeats volume already counted in its bar.
    if (last?.[0] === time) extend(last, row, Math.max(last[5], volume));
    else rows.push(row);
  });
  if (!rows.length) throw new Error('Empty Yahoo chart');
  // Some funds keep a years-old quote time beside current bars.
  return { rows, marketTime: Math.max(Number(result.meta.regularMarketTime) || 0, rows.at(-1)![0]) };
}

export function validThaiBars(value: unknown): value is ThaiBars {
  const { rows, marketTime } = (value ?? {}) as ThaiBars;
  return Number.isFinite(marketTime) && Array.isArray(rows) && rows.length > 0 && rows.every((row, index) =>
    Array.isArray(row) && row.length === 6 && row.every(Number.isFinite) && (!index || row[0] > rows[index - 1][0]));
}

/** The Yahoo interval a chart interval is built from. */
export function thaiSource(interval: Interval): ThaiSource {
  if (interval === '5m' || interval === '15m' || interval === '30m') return interval;
  return interval === '1h' || interval === '4h' ? '1h' : '1d';
}

const sessionOpen = 3 * 3_600; // SET opens at 10:00 in Bangkok, 03:00 UTC.

function barOpen(time: number, interval: Interval) {
  const date = new Date(time * 1_000);
  if (interval === '1y') return Date.UTC(date.getUTCFullYear(), 0, 1) / 1_000;
  if (interval === '1M') return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1_000;
  // Four-hour bars follow the session (10:00 and 14:00 Bangkok) instead of splitting its first hour off at 04:00 UTC.
  if (interval === '4h') return Math.floor((time - sessionOpen) / 14_400) * 14_400 + sessionOpen;
  return interval === '1w' ? bucketOpen(time, interval) : time;
}

export function thaiCandles(rows: readonly ThaiRow[], interval: Interval, now = Date.now()): Candle[] {
  const bars: ThaiRow[] = [];
  for (const row of rows) {
    const time = barOpen(row[0], interval);
    const last = bars.at(-1);
    if (last?.[0] === time) extend(last, row, last[5] + row[5]);
    else bars.push([time, row[1], row[2], row[3], row[4], row[5]]);
  }
  return bars.map(([time, open, high, low, close, volume], index) => ({
    time: time as UTCTimestamp, open, high, low, close, volume,
    closed: index < bars.length - 1 || candleClose(time, interval) * 1_000 <= now,
  }));
}

/** SET trades 10:00-16:30 Bangkok on weekdays; delayed prices and the closing auction arrive until about 17:15. */
export function setIsTrading(now: number) {
  const date = new Date(now);
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  return date.getUTCDay() % 6 !== 0 && minutes >= 175 && minutes <= 615;
}
