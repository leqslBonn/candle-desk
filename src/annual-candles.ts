import type { UTCTimestamp } from 'lightweight-charts';
import type { Candle } from './binance';

export function annualCandles(months: readonly Candle[]) {
  const byYear = new Map<UTCTimestamp, Candle>();
  for (const month of months) {
    const date = new Date(month.time * 1_000);
    const year = date.getUTCFullYear();
    const time = (Date.UTC(year, 0, 1) / 1_000) as UTCTimestamp;
    const current = byYear.get(time);
    const closed = date.getUTCMonth() === 11 && month.closed === true;
    if (current) {
      current.high = Math.max(current.high, month.high);
      current.low = Math.min(current.low, month.low);
      current.close = month.close;
      current.volume += month.volume;
      current.closed = closed;
    } else byYear.set(time, { ...month, time, closed });
  }
  return [...byYear.values()];
}
