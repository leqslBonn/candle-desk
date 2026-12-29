import { parseYahooChart, type ThaiBars } from '../src/thai-candles';
import { thaiMarket, thaiSources, type ThaiSource } from '../src/thai-markets';

const memoFor = 60_000;
const failureBackoff = 30_000;
interface Entry { bars?: ThaiBars; at: number; failedAt: number; pending?: Promise<ThaiBars> }
/** The most recently used charts; about 900 symbols by 5 intervals would not fit in memory. */
const memoSize = 60;
const memo = new Map<string, Entry>();

function yahooUrl(symbol: string, interval: ThaiSource, now: number) {
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set('interval', interval);
  const range = thaiSources[interval];
  // `range=max` answers with monthly bars, so the full daily history is asked for by date.
  if (range === 'all') {
    url.searchParams.set('period1', '0');
    url.searchParams.set('period2', String(Math.floor(now / 1_000)));
  } else url.searchParams.set('range', range);
  return url;
}

async function thaiBars(symbol: string, interval: ThaiSource): Promise<ThaiBars> {
  const key = `${symbol}|${interval}`;
  const now = Date.now();
  const entry = memo.get(key) ?? { at: 0, failedAt: 0 };
  memo.delete(key);
  memo.set(key, entry);
  if (memo.size > memoSize) memo.delete(memo.keys().next().value!);
  if (entry.bars && now - entry.at < memoFor) return entry.bars;
  if (now - entry.failedAt < failureBackoff) throw new Error('Yahoo recently failed');
  entry.pending ??= (async () => {
    try {
      const response = await fetch(yahooUrl(symbol, interval, now), {
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error(`Yahoo ${response.status}`);
      entry.bars = parseYahooChart(await response.json(), interval);
      entry.at = Date.now();
      return entry.bars;
    } catch (error) {
      entry.failedAt = Date.now();
      throw error;
    } finally {
      entry.pending = undefined;
    }
  })();
  return entry.pending;
}

/** Test hook: forget cached charts. */
export function resetThaiStockMemo() { memo.clear(); }

// Yahoo sends no CORS header, so the page reads SET candles through this route. Only listed symbols and intervals
// pass, and other query parameters are ignored (Vercel's rewrite adds its own).
export async function thaiStockResponse(request: Request) {
  const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET' } });
  const params = new URL(request.url).searchParams;
  const market = thaiMarket(params.get('symbol') ?? undefined);
  const interval = params.get('interval') ?? '';
  if (!market || !Object.hasOwn(thaiSources, interval)) {
    return Response.json({ error: 'Unknown Thai stock or interval' }, { status: 400, headers: noStore });
  }
  try {
    const bars = await thaiBars(market.symbol, interval as ThaiSource);
    return Response.json({ source: 'Yahoo Finance, delayed about 15 minutes', ...bars }, {
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return Response.json({ error: 'Thai stock data temporarily unavailable' }, { status: 503, headers: noStore });
  }
}
