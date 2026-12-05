import { fetchMarketData } from './markets';

export const alertMinute = 60_000;
export interface AlertMinute { time: number; open: number; high: number; low: number; close: number }
export interface AlertRange { symbol: string; from: number; to: number }
export interface AlertMarketData extends AlertRange { bars: number[][] }

export function parseAlertMinutes(rows: unknown, from: number, to: number): AlertMinute[] {
  if (!Array.isArray(rows) || rows.length > 1440) throw new Error('Invalid Binance response');
  let previousTime = from - 1;
  return rows.map((row) => {
    if (!Array.isArray(row)) throw new Error('Invalid Binance bar');
    const [time, open, high, low, close] = row.slice(0, 5).map(Number);
    if (!Number.isSafeInteger(time) || time < from || time >= to || time <= previousTime || time % alertMinute !== 0
      || ![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)
      || low > Math.min(open, close) || high < Math.max(open, close)) throw new Error('Invalid Binance bar');
    previousTime = time;
    return { time, open, high, low, close };
  });
}

export async function loadAlertMarketData({ symbol, from, to }: AlertRange): Promise<AlertMarketData> {
  const bars: number[][] = [];
  const signal = AbortSignal.timeout(7_000);
  let start = from;
  for (let page = 0; start < to && page < 2; page++) {
    const query = new URLSearchParams({
      symbol, interval: '1m', startTime: String(start), endTime: String(to - 1), limit: '1000',
    });
    const rows = await fetchMarketData('klines', query, signal);
    const candles = parseAlertMinutes(rows, start, to);
    bars.push(...candles.map(({ time, open, high, low, close }) => [time, open, high, low, close]));
    if (candles.length < 1000) break;
    start = candles.at(-1)!.time + alertMinute;
  }
  return { symbol, from, to, bars };
}
