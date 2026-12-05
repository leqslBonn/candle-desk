import type { Market } from './markets';

export const ecbReferenceUrl =
  'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';
const quotes = {
  USD: { name: 'ดอลลาร์สหรัฐ', digits: 4 },
  THB: { name: 'บาทไทย', digits: 4 },
  JPY: { name: 'เยนญี่ปุ่น', digits: 2 },
  GBP: { name: 'ปอนด์อังกฤษ', digits: 5 },
  CHF: { name: 'ฟรังก์สวิส', digits: 4 },
};

export const forexMarkets: Market[] = Object.entries(quotes).map(([quote, { name, digits }]) => ({
  symbol: `FXEUR${quote}`, base: 'EUR', quote, name, digits, tick: 10 ** -digits, source: 'ecb',
}));
const bySymbol = new Map(forexMarkets.map((market) => [market.symbol, market]));
export function forexMarket(symbol: string | undefined) { return symbol ? bySymbol.get(symbol) : undefined; }
export function pairName(market: Market) { return `${market.base}/${market.quote ?? 'USDT'}`; }
export function isForex(market: Market) { return market.source === 'ecb'; }
