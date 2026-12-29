const restUrl = 'https://data-api.binance.vision/api/v3/';
const futuresRestUrl = 'https://fapi.binance.com/fapi/v1/';
/** Binance Futures contracts are keyed like TradingView's perpetuals, e.g. `NVDAUSDT.P`, so they never collide with spot pairs. */
export const futuresSuffix = '.P';
const fiatAssets = new Set(['ARS', 'AUD', 'BRL', 'COP', 'CZK', 'EUR', 'GBP', 'IDR', 'JPY', 'MXN', 'NGN', 'PLN', 'RON', 'TRY', 'UAH', 'ZAR']);

export interface Market {
  symbol: string;
  base: string;
  name: string;
  tick: number;
  digits: number;
  quote?: string;
  source?: 'ecb' | 'ratio' | 'cap' | 'futures' | 'thai';
  legs?: readonly [Market, Market];
  /** Binance Futures TradFi contracts only: what the perpetual tracks. */
  asset?: 'stock' | 'commodity';
  /** Stock contracts only: the listing market, such as US or HK. */
  region?: string;
}

export interface MarketTicker extends Market {
  price: number;
  change: number;
  priceChange: number;
  turnover: number;
}

export const bitcoin: Market = {
  symbol: 'BTCUSDT', base: 'BTC', name: 'Bitcoin', tick: 0.01, digits: 2,
};

const names: Record<string, string> = {
  BTC: 'Bitcoin', ETH: 'Ethereum', BNB: 'BNB', SOL: 'Solana', XRP: 'XRP',
  DOGE: 'Dogecoin', ADA: 'Cardano', AVAX: 'Avalanche', LINK: 'Chainlink',
  LTC: 'Litecoin', TRX: 'TRON', BCH: 'Bitcoin Cash', DOT: 'Polkadot',
  XLM: 'Stellar', UNI: 'Uniswap', SUI: 'Sui', HBAR: 'Hedera', TAO: 'Bittensor',
  XMR: 'Monero', ZEC: 'Zcash', XAUT: 'Tether Gold', PAXG: 'PAX Gold',
};

async function fetchJson(base: string, path: string, params: URLSearchParams, signal: AbortSignal) {
  const url = new URL(path, base);
  url.search = params.toString();
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Binance HTTP ${response.status}`);
  return response.json();
}

export function fetchMarketData(path: string, params: URLSearchParams, signal: AbortSignal) {
  return fetchJson(restUrl, path, params, signal);
}

export function fetchFuturesData(path: string, params: URLSearchParams, signal: AbortSignal) {
  return fetchJson(futuresRestUrl, path, params, signal);
}

export function isFuturesSymbol(symbol: string) {
  return symbol.endsWith(futuresSuffix);
}

/** The exchange symbol behind a desk key: `NVDAUSDT.P` trades as `NVDAUSDT`. */
export function contractSymbol(symbol: string) {
  return isFuturesSymbol(symbol) ? symbol.slice(0, -futuresSuffix.length) : symbol;
}

/** Klines for a spot pair, or for a futures contract when `symbol` carries the `.P` suffix. */
declare global {
  interface Window { __candleWolfKlines?: { query: string; rows: Promise<unknown>; at: number } }
}

/** The page head starts the first chart's klines before this bundle loads; use that answer once, if it is fresh. */
async function prefetchedKlines(params: URLSearchParams) {
  const early = typeof window === 'undefined' ? undefined : window.__candleWolfKlines;
  if (!early || early.query !== params.toString()) return;
  window.__candleWolfKlines = undefined;
  if (Date.now() - early.at > 10_000) return;
  return (await early.rows) ?? undefined;
}

export async function fetchKlines(params: URLSearchParams, signal: AbortSignal) {
  const symbol = params.get('symbol') ?? '';
  if (!isFuturesSymbol(symbol)) return (await prefetchedKlines(params)) ?? fetchMarketData('klines', params, signal);
  const query = new URLSearchParams(params);
  query.set('symbol', contractSymbol(symbol));
  return fetchFuturesData('klines', query, signal);
}

export function isFutures(market: Market) {
  return market.source === 'futures';
}

/** Spot pairs and futures contracts both chart real Binance klines, volume included. */
export function hasBinanceBars(market: Market) {
  return !market.source || market.source === 'futures';
}

/** Markets whose bars carry traded volume. Unlike hasBinanceBars, this says nothing about where the bars come from. */
export function hasVolume(market: Market) {
  return hasBinanceBars(market) || market.source === 'thai';
}

interface ExchangeSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
  isSpotTradingAllowed: boolean;
  filters: { filterType: string; tickSize?: string }[];
}

export async function loadDirectory(): Promise<Map<string, Market>> {
  const query = new URLSearchParams({
    permissions: 'SPOT', showPermissionSets: 'false', symbolStatus: 'TRADING',
  });
  const data = await fetchMarketData('exchangeInfo', query, AbortSignal.timeout(10_000));
  if (!Array.isArray(data?.symbols)) throw new Error('Missing Binance spot symbols');
  const directory = new Map<string, Market>();
  for (const item of data.symbols as ExchangeSymbol[]) {
    if (item.quoteAsset !== 'USDT' || !item.isSpotTradingAllowed || item.status !== 'TRADING'
        || fiatAssets.has(item.baseAsset)) continue;
    const step = item.filters.find((filter) => filter.filterType === 'PRICE_FILTER')?.tickSize;
    const tick = Number(step);
    if (!step || !(tick > 0)) continue;
    const fraction = step.split('.')[1] ?? '';
    directory.set(item.symbol, {
      symbol: item.symbol,
      base: item.baseAsset,
      name: names[item.baseAsset] ?? item.baseAsset,
      tick,
      digits: fraction.replace(/0+$/, '').length,
    });
  }
  if (!directory.size) throw new Error('Missing Binance USDT markets');
  return directory;
}

interface TickerRow {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  priceChange: string;
  quoteVolume: string;
}

export async function loadRankedMarkets(directory: Map<string, Market>): Promise<MarketTicker[]> {
  const rows = await fetchMarketData('ticker/24hr', new URLSearchParams({ symbolStatus: 'TRADING' }), AbortSignal.timeout(10_000));
  if (!Array.isArray(rows)) throw new Error('Missing Binance 24h tickers');
  const markets: MarketTicker[] = [];
  for (const row of rows as TickerRow[]) {
    const market = directory.get(row.symbol);
    if (!market) continue;
    const price = Number(row.lastPrice);
    const turnover = Number(row.quoteVolume);
    const change = Number(row.priceChangePercent) / 100;
    const priceChange = Number(row.priceChange);
    if (price > 0 && turnover > 0 && [price, turnover, change, priceChange].every(Number.isFinite)) {
      markets.push({ ...market, price, change, priceChange, turnover });
    }
  }
  if (!markets.length) throw new Error('Missing Binance USDT tickers');
  return markets.sort((first, second) => second.turnover - first.turnover);
}
