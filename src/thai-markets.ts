import type { Market } from './markets';
import type { Interval } from './timeframes';

// SET-listed companies. Each domain identifies the issuer rather than an unrelated ticker with the same name.
const thaiStocks = [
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

const officialMarks = new Map(Object.entries({
  SCB: 'https://www.scbx.com/wp-content/uploads/2023/06/apple-touch-icon.webp',
  BAY: 'https://www.krungsri.com/getmedia/88619fad-764b-4582-b053-4b3acc50026f/logo-krungsri-m.webp?ext=.webp',
  SCC: 'https://www.scg.com/icon/favicon.ico',
  CPN: 'https://www.centralpattana.co.th/storage/favicon-cpn.jpg',
  CRC: 'https://www.centralretail.com/storage/favicon-app.png',
  TOP: 'https://thaioilwebsite.s3.ap-southeast-1.amazonaws.com/wp-content/uploads/2025/10/30101948/cropped-Thaioil-Logo-1.jpg',
}));

/** Keyed like Yahoo Finance (`PTT.BK`). A colon would break saved keys such as `favorite:PTT.BK`. */
export const thaiMarkets: Market[] = thaiStocks.map(([base, name]) => ({
  symbol: `${base}.BK`, base, quote: 'THB', name, digits: 2, tick: 0.01, source: 'thai',
}));
const bySymbol = new Map(thaiMarkets.map((market) => [market.symbol, market]));
const domains = new Map<string, string>(thaiStocks.map(([base, , domain]) => [base, domain]));

export function thaiMarket(symbol: string | undefined) { return symbol ? bySymbol.get(symbol) : undefined; }
export function isThai(market: Market) { return market.source === 'thai'; }
export function thaiIssuer(market: Market) {
  return { domain: domains.get(market.base) ?? '', officialImage: officialMarks.get(market.base) };
}
export function thaiQuoteUrl(market: Market) {
  return `https://finance.yahoo.com/quote/${encodeURIComponent(market.symbol)}`;
}

/** What Yahoo serves for SET, with the longest history it allows; every other interval is merged from these. */
export const thaiSources = { '5m': '60d', '15m': '60d', '30m': '60d', '1h': '730d', '1d': 'all' } as const;
export type ThaiSource = keyof typeof thaiSources;
export const thaiIntervals: readonly Interval[] = ['5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M', '1y'];
