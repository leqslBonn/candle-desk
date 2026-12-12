import { uiText } from './language';
import type { Candle } from './binance';
import type { Market } from './markets';
import type { Interval } from './timeframes';

/** One CoinGecko `/global` observation: total USD market cap and the BTC and ETH shares in percent. */
export interface MarketCapSample { time: number; total: number; btc: number; eth: number }
export type MarketCapRow = [time: number, total: number, btc: number, eth: number];

export const marketCapSourceUrl = 'https://api.coingecko.com/api/v3/global';
export const marketCapChartsUrl = 'https://www.coingecko.com/en/global-charts';
/** Samples arrive at most every ten minutes, so minute bars would only repeat one value. */
export const marketCapIntervals: readonly Interval[] = ['1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1y'];

const capNames = {
  TOTAL: uiText('มูลค่าตลาดคริปโตรวม', "Total crypto market cap"),
  TOTAL2: uiText('มูลค่าตลาดรวม ไม่รวม BTC', "Market cap excluding BTC"),
  TOTAL3: uiText('มูลค่าตลาดรวม ไม่รวม BTC และ ETH', "Market cap excluding BTC and ETH"),
} as const;
export type CapSymbol = keyof typeof capNames;

export const capMarkets: Market[] = (Object.keys(capNames) as CapSymbol[]).map((symbol) => ({
  symbol, base: symbol, quote: 'USD', name: capNames[symbol], digits: 2, tick: 0.01, source: 'cap',
}));
const bySymbol = new Map(capMarkets.map((market) => [market.symbol, market]));

export function capMarket(symbol: string | undefined) {
  if (!symbol) return;
  return bySymbol.get(symbol === 'TOTAL1' ? 'TOTAL' : symbol);
}

export function isCap(market: Market) {
  return market.source === 'cap';
}

/** Market cap rows that a search such as `total`, `total1` or `TOTAL3` should list. */
export function searchCaps(query: string) {
  const text = query.trim().toUpperCase().replace(/[\s/_-]/g, '');
  if (text.length < 3) return [];
  const exact = capMarket(text);
  return exact ? [exact] : capMarkets.filter(({ symbol }) => symbol.startsWith(text));
}

export function parseGlobal(body: unknown): MarketCapSample | undefined {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  const totals = data?.total_market_cap as Record<string, unknown> | undefined;
  const shares = data?.market_cap_percentage as Record<string, unknown> | undefined;
  const time = Number(data?.updated_at);
  const total = Number(totals?.usd);
  const btc = Number(shares?.btc);
  const eth = Number(shares?.eth);
  if (!Number.isSafeInteger(time) || time <= 0 || !Number.isFinite(total) || total <= 0
      || !(btc >= 0) || !(eth >= 0) || btc + eth >= 100) return;
  return { time, total, btc, eth };
}

export function parseRows(value: unknown): MarketCapSample[] {
  if (!Array.isArray(value)) throw new Error('Missing market cap samples');
  const samples = value.map((row) => {
    if (!Array.isArray(row) || row.length !== 4) return;
    const [time, total, btc, eth] = row.map(Number);
    if (!Number.isSafeInteger(time) || time <= 0 || !(total > 0) || !(btc >= 0) || !(eth >= 0) || btc + eth >= 100) return;
    return { time, total, btc, eth };
  });
  if (!samples.every((sample): sample is MarketCapSample => Boolean(sample))) throw new Error('Invalid market cap samples');
  return samples.sort((a, b) => a.time - b.time);
}

/** USD billions, matching the chart's price scale. */
export function capValue(sample: MarketCapSample, symbol: string) {
  const excluded = symbol === 'TOTAL2' ? sample.btc : symbol === 'TOTAL3' ? sample.btc + sample.eth : 0;
  return sample.total * (1 - excluded / 100) / 1e9;
}

const week = 604_800;
const mondayOffset = 345_600;

/** Bar start in UTC: calendar years, Monday weeks as on Binance, and fixed steps otherwise. */
export function bucketStart(time: number, interval: Interval, seconds: number) {
  if (interval === '1y') return Date.UTC(new Date(time * 1_000).getUTCFullYear(), 0, 1) / 1_000;
  if (interval === '1w') return Math.floor((time - mondayOffset) / week) * week + mondayOffset;
  return Math.floor(time / seconds) * seconds;
}

export function capCandles(samples: readonly MarketCapSample[], symbol: string, interval: Interval, seconds: number,
  now = Date.now() / 1_000): Candle[] {
  const bars = new Map<number, Candle>();
  for (const sample of samples) {
    const value = capValue(sample, symbol);
    const start = bucketStart(sample.time, interval, seconds);
    const bar = bars.get(start);
    if (!bar) {
      bars.set(start, { time: start as Candle['time'], open: value, high: value, low: value, close: value, volume: 0 });
      continue;
    }
    bar.high = Math.max(bar.high, value);
    bar.low = Math.min(bar.low, value);
    bar.close = value;
  }
  const candles = [...bars.values()].sort((a, b) => a.time - b.time);
  for (const candle of candles) {
    const end = interval === '1y' ? Date.UTC(new Date(candle.time * 1_000).getUTCFullYear() + 1, 0, 1) / 1_000
      : candle.time + (interval === '1w' ? week : seconds);
    candle.closed = end <= now;
  }
  return candles;
}
