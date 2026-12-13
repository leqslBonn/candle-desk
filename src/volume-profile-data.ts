import { parseCandle, type Candle } from './binance';
import { fetchKlines } from './markets';
import { calendarInterval, candleClose, intervals, type Interval } from './timeframes';

const historyLimit = 4_000;
const granularities: Exclude<Interval, '1y' | '1M'>[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w'];

export function candleEnd(open: number, interval: Interval) {
  return candleClose(open, interval);
}

export function finerVolumeInterval(chart: Interval, from: number, to: number) {
  const seconds = intervals[chart].seconds;
  return granularities.find((candidate) => {
    const size = intervals[candidate].seconds;
    return size < seconds && (calendarInterval(chart) ? size <= 86_400 : seconds % size === 0)
      && Math.ceil((to - from) / size) <= historyLimit;
  });
}

export async function loadVolumeBars(symbol: string, interval: Interval, from: number, to: number, signal: AbortSignal) {
  const candles: Candle[] = [];
  const size = intervals[interval].seconds;
  for (let start = from; start < to;) {
    const count = Math.min(1_000, Math.ceil((to - start) / size));
    const query = new URLSearchParams({
      symbol, interval, limit: String(count), startTime: String(start * 1_000), endTime: String(Math.ceil(to * 1_000) - 1),
    });
    const rows: unknown = await fetchKlines(query, signal);
    if (!Array.isArray(rows)) throw new Error('Invalid volume history');
    const page = rows.flatMap((row) => {
      const bar = Array.isArray(row) ? parseCandle(row) : undefined;
      return bar && bar.time >= start && bar.time < to ? [bar] : [];
    });
    if (page.length !== count || page.some((bar, index) => bar.time !== start + index * size)) {
      throw new Error('Incomplete volume history');
    }
    candles.push(...page);
    start = page.at(-1)!.time + size;
  }
  return candles;
}
