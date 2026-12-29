import { issuerMark } from './market-marks';
import type { Market } from './markets';
import { thaiStockList } from './thai-stock-list';
import type { Interval } from './timeframes';

// Preferred Thai names and marks for the best-known companies; every other listing uses the generated list. Each domain identifies the issuer rather than an unrelated ticker with the same name.
const knownStocks = [
  ['PTT', 'ปตท.', 'pttplc.com'], ['AOT', 'ท่าอากาศยานไทย', 'airportthai.co.th'],
  ['ADVANC', 'แอดวานซ์ อินโฟร์ เซอร์วิส', 'ais.co.th'], ['DELTA', 'เดลต้า อีเลคโทรนิคส์ (ประเทศไทย)', 'deltathailand.com'],
  ['CPALL', 'ซีพี ออลล์', 'cpall.co.th'], ['CPAXT', 'ซีพี แอ็กซ์ตร้า', 'cpaxtra.com'],
  ['KBANK', 'ธนาคารกสิกรไทย', 'kasikornbank.com'], ['BBL', 'ธนาคารกรุงเทพ', 'bangkokbank.com'],
  ['KTB', 'ธนาคารกรุงไทย', 'krungthai.com'], ['SCB', 'เอสซีบี เอกซ์', 'scbx.com'],
  ['BAY', 'ธนาคารกรุงศรีอยุธยา', 'krungsri.com'], ['BDMS', 'กรุงเทพดุสิตเวชการ', 'bdms.co.th'],
  ['BH', 'โรงพยาบาลบำรุงราษฎร์', 'bumrungrad.com'], ['GULF', 'กัลฟ์ ดีเวลลอปเมนท์', 'gulf.co.th'],
  ['PTTEP', 'ปตท. สำรวจและผลิตปิโตรเลียม', 'pttep.com'], ['OR', 'ปตท. น้ำมันและการค้าปลีก', 'pttor.com'],
  ['SCC', 'ปูนซิเมนต์ไทย', 'scg.com'], ['TRUE', 'ทรู คอร์ปอเรชั่น', 'truecorp.co.th'],
  ['CPN', 'เซ็นทรัลพัฒนา', 'centralpattana.co.th'], ['CRC', 'เซ็นทรัล รีเทล', 'centralretail.com'],
  ['MINT', 'ไมเนอร์ อินเตอร์เนชั่นแนล', 'minor.com'], ['CPF', 'เจริญโภคภัณฑ์อาหาร', 'cpfworldwide.com'],
  ['GPSC', 'โกลบอล เพาเวอร์ ซินเนอร์ยี่', 'gpscgroup.com'], ['TOP', 'ไทยออยล์', 'thaioilgroup.com'],
] as const;

// TradingView has no mark for the first five and a former company's mark for the rest. Each site was matched to the listed company.
const issuerDomains = new Map(Object.entries({
  BANPU: 'banpu.com', FINNO: 'finnomena.com', FLE: 'front-line.co.th', QUICK: 'quick-transformation.com', TIPAK: 'tipak.co.th',
  GST: 'gulfspacetech.com', ASTR: 'astr.co.th', TL: 'techleadnext.com', SPTX: 'sptx.co.th', RABBIT: 'rabbitholdings.co.th',
  ALPHAX: 'alphadivisions.com', SMD100: 'smdrise.com', VIBE: 'vibe.co.th', GTV: 'gtv.co.th',
}));

const officialMarks = new Map(Object.entries({
  ITD: 'https://www.itd.co.th/images/shared/logo-footer.png',
  SCB: 'https://www.scbx.com/wp-content/uploads/2023/06/apple-touch-icon.webp',
  BAY: 'https://www.krungsri.com/getmedia/88619fad-764b-4582-b053-4b3acc50026f/logo-krungsri-m.webp?ext=.webp',
  SCC: 'https://www.scg.com/icon/favicon.ico',
  CPN: 'https://www.centralpattana.co.th/storage/favicon-cpn.jpg',
  CRC: 'https://s3-symbol-logo.tradingview.com/central-retail-corporation.svg',
  TOP: 'https://thaioilwebsite.s3.ap-southeast-1.amazonaws.com/wp-content/uploads/2025/10/30101948/cropped-Thaioil-Logo-1.jpg',
}));

/** Keyed like Yahoo Finance (`PTT.BK`). A colon would break saved keys such as `favorite:PTT.BK`. */
const known = new Map<string, readonly [string, string, string]>(knownStocks.map((stock) => [stock[0], stock]));
export const thaiMarkets: Market[] = thaiStockList.map(([base, , , thai]) => ({
  symbol: `${base}.BK`, base, quote: 'THB', name: known.get(base)?.[1] ?? thai, digits: 2, tick: 0.01, source: 'thai',
}));
const bySymbol = new Map(thaiMarkets.map((market) => [market.symbol, market]));
const boards = new Map(thaiStockList.map(([base, , board]) => [base, board]));
const listLogos = new Map(thaiStockList.map(([base, , , , logo]) => [base, logo]));
const englishNames = new Map(thaiStockList.map(([base, name]) => [base, name]));

export function thaiMarket(symbol: string | undefined) { return symbol ? bySymbol.get(symbol) : undefined; }
export function isThai(market: Market) { return market.source === 'thai'; }
/** One image address per listing: the issuer's own file, its site's mark, or TradingView's symbol logo. */
export function thaiLogo(market: Market) {
  const official = officialMarks.get(market.base);
  if (official) return official;
  const domain = known.get(market.base)?.[2] ?? issuerDomains.get(market.base);
  if (domain) return issuerMark(domain);
  const logo = listLogos.get(market.base);
  return logo ? `https://s3-symbol-logo.tradingview.com/${logo}.svg` : undefined;
}
export function thaiBoard(market: Market) { return boards.get(market.base) ?? 'SET'; }

const compact = (text: string) => text.toUpperCase().replace(/[\s/_-]/g, '');

/** Shares matching a ticker or a Thai or English name: the exact ticker first, then tickers that start with the query. */
export function searchThai(text: string) {
  const query = compact(text);
  if (!query) return thaiMarkets;
  const rank = (market: Market) => {
    const base = compact(market.base);
    if (base === query || market.symbol === text.trim().toUpperCase()) return 0;
    if (base.startsWith(query)) return 1;
    if (base.includes(query)) return 2;
    return compact(`${market.name} ${englishNames.get(market.base)}`).includes(query) ? 3 : 4;
  };
  return thaiMarkets.map((market) => ({ market, order: rank(market) })).filter(({ order }) => order < 4)
    .sort((a, b) => a.order - b.order).map(({ market }) => market);
}
export function thaiQuoteUrl(market: Market) {
  return `https://finance.yahoo.com/quote/${encodeURIComponent(market.symbol)}`;
}

/** What Yahoo serves for SET, with the longest history it allows; every other interval is merged from these. */
export const thaiSources = { '5m': '60d', '15m': '60d', '30m': '60d', '1h': '730d', '1d': 'all' } as const;
export type ThaiSource = keyof typeof thaiSources;
export const thaiIntervals: readonly Interval[] = ['5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M', '1y'];
