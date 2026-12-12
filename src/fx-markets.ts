import { uiText } from './language';
import type { Market } from './markets';

export const ecbReferenceUrl =
  'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';
const quotes = {
  USD: { name: uiText('ดอลลาร์สหรัฐ', "US dollar"), digits: 4 },
  THB: { name: uiText('บาทไทย', "Thai baht"), digits: 4 },
  JPY: { name: uiText('เยนญี่ปุ่น', "Japanese yen"), digits: 2 },
  GBP: { name: uiText('ปอนด์อังกฤษ', "British pound"), digits: 5 },
  CHF: { name: uiText('ฟรังก์สวิส', "Swiss franc"), digits: 4 },
};

export const forexMarkets: Market[] = Object.entries(quotes).map(([quote, { name, digits }]) => ({
  symbol: `FXEUR${quote}`, base: 'EUR', quote, name, digits, tick: 10 ** -digits, source: 'ecb',
}));
const bySymbol = new Map(forexMarkets.map((market) => [market.symbol, market]));
export function forexMarket(symbol: string | undefined) { return symbol ? bySymbol.get(symbol) : undefined; }
export function pairName(market: Market) { return `${market.base}/${market.quote ?? 'USDT'}`; }
export function isForex(market: Market) { return market.source === 'ecb'; }
