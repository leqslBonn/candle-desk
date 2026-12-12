import { uiText } from './language';
import { fetchFuturesData, futuresSuffix, type Market, type MarketTicker } from './markets';

/** Binance Futures lists stocks, ETFs and commodities as USDT perpetuals that trade around the clock. */
export const futuresTradeUrl = 'https://www.binance.com/en/futures/';

export type FuturesAsset = NonNullable<Market['asset']>;
export type StockGroup = 'tech' | 'etf' | 'all';

const stockRegions: Record<string, string> = {
  EQUITY: 'US', HK_EQUITY: 'HK', KR_EQUITY: 'KR', TW_EQUITY: 'TW', CN_EQUITY: 'CN',
};

const names: Record<string, string> = {
  NVDA: 'NVIDIA', AAPL: 'Apple', MSFT: 'Microsoft', GOOGL: 'Alphabet', AMZN: 'Amazon', META: 'Meta Platforms',
  TSLA: 'Tesla', AVGO: 'Broadcom', TSM: 'TSMC', AMD: 'AMD', ORCL: 'Oracle', NFLX: 'Netflix', PLTR: 'Palantir',
  MU: 'Micron', INTC: 'Intel', QCOM: 'Qualcomm', ARM: 'Arm Holdings', ASML: 'ASML', ADBE: 'Adobe', CRM: 'Salesforce',
  IBM: 'IBM', DELL: 'Dell', SMCI: 'Supermicro', CRWD: 'CrowdStrike', PANW: 'Palo Alto Networks', NET: 'Cloudflare',
  SNOW: 'Snowflake', SHOP: 'Shopify', UBER: 'Uber', AMAT: 'Applied Materials', LRCX: 'Lam Research',
  KLAC: 'KLA', MRVL: 'Marvell', TXN: 'Texas Instruments', NOW: 'ServiceNow', APP: 'AppLovin', DDOG: 'Datadog',
  ANET: 'Arista Networks', CSCO: 'Cisco', HPE: 'Hewlett Packard Enterprise', WDC: 'Western Digital', SNDK: 'SanDisk',
  COIN: 'Coinbase', HOOD: 'Robinhood', MSTR: 'Strategy', CRCL: 'Circle', BABA: 'Alibaba', PDD: 'PDD Holdings',
  SONY: 'Sony', RDDT: 'Reddit', TEAM: 'Atlassian', MDB: 'MongoDB', ZS: 'Zscaler', PATH: 'UiPath', IONQ: 'IonQ',
  NBIS: 'Nebius', CRWV: 'CoreWeave', JPM: 'JPMorgan Chase', V: 'Visa', WMT: 'Walmart', COST: 'Costco',
  DIS: 'Disney', LLY: 'Eli Lilly', NVO: 'Novo Nordisk', 'BRKB': 'Berkshire Hathaway B', XOM: 'Exxon Mobil',
  QQQ: 'Invesco QQQ (Nasdaq-100)', SPY: 'SPDR S&P 500', IWM: 'iShares Russell 2000', SMH: 'VanEck Semiconductor',
  SOXX: 'iShares Semiconductor', IGV: 'iShares Software', XLE: 'Energy Select Sector', GDX: 'VanEck Gold Miners',
  IBIT: 'iShares Bitcoin Trust', BITO: 'ProShares Bitcoin Strategy', TQQQ: 'ProShares UltraPro QQQ',
  SQQQ: 'ProShares UltraPro Short QQQ', SOXL: 'Direxion Semiconductor Bull 3x', SOXS: 'Direxion Semiconductor Bear 3x',
  XAU: uiText('ทองคำ (Gold)', "Gold"), XAG: uiText('เงิน (Silver)', "Silver"), XPT: uiText('แพลทินัม (Platinum)', "Platinum"), XPD: uiText('แพลเลเดียม (Palladium)', "Palladium"),
  COPPER: uiText('ทองแดง (Copper)', "Copper"), CL: uiText('น้ำมันดิบ WTI', "WTI crude oil"), BZ: uiText('น้ำมันดิบเบรนต์', "Brent crude oil"), NATGAS: uiText('ก๊าซธรรมชาติ', "Natural gas"),
  SAMSUNG: 'Samsung Electronics', SKHYNIX: 'SK hynix', TENCENT: 'Tencent', XIAOMI: 'Xiaomi',
  MEDIATEK: 'MediaTek', FOXCONN: 'Foxconn',
};

/** Large technology names first, in this order, when the Tech group has no other ranking. */
export const techStocks = [
  'NVDA', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AVGO', 'TSM', 'AMD', 'ORCL', 'NFLX', 'PLTR', 'MU',
  'INTC', 'QCOM', 'ARM', 'ASML', 'ADBE', 'CRM', 'IBM', 'DELL', 'SMCI', 'CRWD', 'PANW', 'NET', 'SNOW', 'SHOP',
  'UBER', 'AMAT', 'LRCX', 'KLAC', 'MRVL', 'TXN', 'NOW', 'APP', 'DDOG', 'ANET', 'CSCO',
];
const techSet = new Set(techStocks);
const etfs = new Set([
  'QQQ', 'SPY', 'IWM', 'SMH', 'SOXX', 'IGV', 'XLE', 'GDX', 'IBIT', 'BITO', 'TQQQ', 'SQQQ', 'SOXL', 'SOXS',
  'EWY', 'EWJ', 'EWZ', 'EWT', 'XBI', 'URNM', 'UVXY', 'TMF', 'TBT', 'TZA', 'NVDL', 'TSLL', 'AMDL', 'MSTU',
  'KODEX200', 'EWZS', 'EIDO',
]);

interface FuturesSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
  contractType: string;
  underlyingType: string;
  filters: { filterType: string; tickSize?: string }[];
}

function digitsOf(step: string) {
  return (step.split('.')[1] ?? '').replace(/0+$/, '').length;
}

/** Stock and commodity perpetuals from `/fapi/v1/exchangeInfo`, keyed `NVDAUSDT.P`. */
export function parseFuturesDirectory(data: unknown) {
  const symbols = (data as { symbols?: unknown })?.symbols;
  if (!Array.isArray(symbols)) throw new Error('Missing Binance futures symbols');
  const directory = new Map<string, Market>();
  for (const item of symbols as FuturesSymbol[]) {
    if (item?.contractType !== 'TRADIFI_PERPETUAL' || item.status !== 'TRADING' || item.quoteAsset !== 'USDT'
        || typeof item.baseAsset !== 'string' || !/^[\p{L}\p{N}]{1,30}USDT$/u.test(item.symbol)) continue;
    const region = stockRegions[item.underlyingType];
    const asset: FuturesAsset | undefined = region ? 'stock' : item.underlyingType === 'COMMODITY' ? 'commodity' : undefined;
    if (!asset) continue;
    const step = Array.isArray(item.filters) ? item.filters.find((filter) => filter?.filterType === 'PRICE_FILTER')?.tickSize : undefined;
    const tick = Number(step);
    if (!step || !(tick > 0)) continue;
    const symbol = `${item.symbol}${futuresSuffix}`;
    directory.set(symbol, {
      symbol, base: item.baseAsset, name: names[item.baseAsset] ?? item.baseAsset, quote: 'USDT', tick,
      digits: digitsOf(step), source: 'futures', asset, ...(region ? { region } : {}),
    });
  }
  if (!directory.size) throw new Error('Missing Binance stock and commodity contracts');
  return directory;
}

export async function loadFuturesDirectory() {
  return parseFuturesDirectory(await fetchFuturesData('exchangeInfo', new URLSearchParams(), AbortSignal.timeout(10_000)));
}

interface FuturesTickerRow {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  priceChange: string;
  quoteVolume: string;
}

/** 24h tickers for the directory's contracts, busiest first. Quiet contracts keep a zero turnover. */
export function parseFuturesTickers(rows: unknown, directory: Map<string, Market>): MarketTicker[] {
  if (!Array.isArray(rows)) throw new Error('Missing Binance futures tickers');
  const markets: MarketTicker[] = [];
  for (const row of rows as FuturesTickerRow[]) {
    const market = typeof row?.symbol === 'string' ? directory.get(`${row.symbol}${futuresSuffix}`) : undefined;
    if (!market) continue;
    const price = Number(row.lastPrice);
    const turnover = Number(row.quoteVolume);
    const change = Number(row.priceChangePercent) / 100;
    const priceChange = Number(row.priceChange);
    if (price > 0 && turnover >= 0 && [price, turnover, change, priceChange].every(Number.isFinite)) {
      markets.push({ ...market, price, change, priceChange, turnover });
    }
  }
  return markets.sort((first, second) => second.turnover - first.turnover);
}

export async function loadFuturesTickers(directory: Map<string, Market>) {
  const rows = await fetchFuturesData('ticker/24hr', new URLSearchParams(), AbortSignal.timeout(10_000));
  const markets = parseFuturesTickers(rows, directory);
  if (!markets.length) throw new Error('Missing Binance stock and commodity tickers');
  return markets;
}

export function stockGroupOf(market: Market): Exclude<StockGroup, 'all'> | undefined {
  if (market.asset !== 'stock') return;
  return etfs.has(market.base) ? 'etf' : techSet.has(market.base) ? 'tech' : undefined;
}

/** Rows for a stock group: Tech keeps the curated order, the others follow 24h turnover. */
export function stockRows(markets: readonly MarketTicker[], group: StockGroup) {
  const stocks = markets.filter((market) => market.asset === 'stock');
  if (group === 'all') return stocks;
  const rows = stocks.filter((market) => stockGroupOf(market) === group);
  if (group === 'tech') rows.sort((first, second) => techStocks.indexOf(first.base) - techStocks.indexOf(second.base));
  return rows;
}

export function assetLabel(market: Market) {
  if (market.asset === 'commodity') return uiText('สินค้าโภคภัณฑ์', "Commodity");
  if (market.asset !== 'stock') return '';
  return etfs.has(market.base) ? `ETF ${market.region ?? ''}`.trim() : uiText(`หุ้น ${market.region ?? ''}`, `Stock ${market.region ?? ''}`).trim();
}
