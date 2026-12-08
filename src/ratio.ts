import type { Candle, FeedStatus, HistoryStatus } from './binance';
import type { Market } from './markets';

// Two Binance USDT legs, each with a base of at most 15 characters, so every saved key stays short.
// A leg may be a futures stock or commodity contract keyed with `.P`, as in `NVDAUSDT.P/QQQUSDT.P`.
export const ratioPattern = /^([\p{L}\p{N}]{1,15}USDT(?:\.P)?)\/([\p{L}\p{N}]{1,15}USDT(?:\.P)?)$/u;

export interface RatioMarket extends Market {
  source: 'ratio';
  legs: readonly [Market, Market];
}

export function isRatio(market: Market): market is RatioMarket {
  return market.source === 'ratio';
}

/** The two leg symbols of a canonical ratio key such as `ETHUSDT/BTCUSDT`. */
export function ratioLegs(symbol: string): [string, string] | undefined {
  const match = ratioPattern.exec(symbol);
  return match && match[1] !== match[2] ? [match[1], match[2]] : undefined;
}

/** Reads `ETH/BTC` or `ETHUSDT/BTCUSDT` from the search box. `ETH/USDT` stays an ordinary pair. */
export function parseRatioQuery(query: string): [string, string] | undefined {
  const parts = query.trim().toUpperCase().split('/');
  if (parts.length !== 2) return;
  const legs = parts.map((part) => part.replace(/[\s_-]/g, ''));
  if (legs.some((leg) => !leg || leg === 'USDT' || leg === 'USDT.P')) return;
  return ratioLegs(legs.map((leg) => leg.endsWith('USDT') || leg.endsWith('USDT.P') ? leg : `${leg}USDT`).join('/'));
}

/** Five significant figures for any ratio size, from about 1,000 down to 1e-10. */
export function ratioDigits(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 8;
  return Math.min(14, Math.max(2, 4 - Math.floor(Math.log10(value))));
}

/** Spot legs read `ETH/USDT`; futures stock and commodity legs read `NVDA Perp`. */
function legName(market: Market) {
  return market.source === 'futures' ? `${market.base} Perp` : `${market.base}/USDT`;
}

export function ratioMarket(first: Market, second: Market, price?: number): RatioMarket {
  const digits = price === undefined ? 8 : ratioDigits(price);
  return {
    symbol: `${first.symbol}/${second.symbol}`,
    base: first.base,
    quote: second.base,
    name: `${legName(first)} ÷ ${legName(second)}`,
    digits,
    tick: 10 ** -digits,
    source: 'ratio',
    legs: [first, second],
  };
}

/**
 * Open and close are exact. High and low follow spread charts: each leg's high over the other's high
 * (and low over low), widened to cover open and close. The true intrabar extremes are unknown.
 */
export function ratioCandle(first: Candle, second: Candle): Candle | undefined {
  if (first.time !== second.time) return;
  const open = first.open / second.open;
  const close = first.close / second.close;
  const high = Math.max(open, close, first.high / second.high);
  const low = Math.min(open, close, first.low / second.low);
  if (![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) return;
  return {
    time: first.time, open, high, low, close, volume: 0,
    closed: first.closed === true && second.closed === true,
  };
}

/** Bars whose times exist in both legs, in time order. */
export function combineRatio(first: ReadonlyMap<number, Candle>, second: ReadonlyMap<number, Candle>) {
  const bars: Candle[] = [];
  for (const [time, candle] of first) {
    const other = second.get(time);
    const bar = other && ratioCandle(candle, other);
    if (bar) bars.push(bar);
  }
  return bars.sort((a, b) => a.time - b.time);
}

const severity: FeedStatus[] = ['error', 'offline', 'reconnecting', 'loading', 'polling', 'live', 'reference'];

export function worstStatus(first: FeedStatus, second: FeedStatus): FeedStatus {
  return severity.indexOf(first) <= severity.indexOf(second) ? first : second;
}

/**
 * Older shared bars can only appear below the later-starting leg's first bar, so that leg decides
 * whether the shared history has ended.
 */
export function olderStatus(legs: readonly { first?: number; older: HistoryStatus }[]): HistoryStatus {
  if (legs.some(({ older }) => older === 'loading')) return 'loading';
  if (legs.some(({ older }) => older === 'error')) return 'error';
  const start = Math.max(...legs.map(({ first }) => first ?? Infinity));
  return legs.some(({ first, older }) => older === 'end' && first !== undefined && first >= start) ? 'end' : 'idle';
}
