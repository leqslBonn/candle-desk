// Rebuilds src/thai-stock-list.ts: every share, REIT, fund and ETF on SET and mai, largest first.
// Usage: node scripts/build-thai-list.mjs   (run it again when companies list or delist)
// set.or.th refuses scripts, so the list and logo ids come from TradingView's public screener and Thai names from Wikidata (CC0).
// Depositary receipts are left out. A new listing without a Thai name or logo stops the script: add it to the tables below.
import { writeFile } from 'node:fs/promises';

// Every other row answered on Yahoo when checked on 2026-12-29.
const missingOnYahoo = new Set(['RABBIT.P']);

// Thai names Wikidata lacks, has under an older company name, or misspells. Checked on 2026-12-29 against news, fund and SEC pages.
const thaiNames = {
  VAYU1: 'กองทุนรวมวายุภักษ์ หนึ่ง', GST: 'กัลฟ์ สเปซ เทคโนโลยี', ASTR: 'แอสตรา เอ็นเตอร์ไพรส์', FINNO: 'ฟินโนมีนา',
  THREH: 'ไทยรี กรุ๊ป โฮลดิ้งส์', POWER: 'เพาเวอร์ โซลูชั่น เทคโนโลยี', TIPAK: 'อุตสาหกรรมไทยบรรจุภัณฑ์', PHAT: 'กลุ่มภัทร',
  COLOUR: 'สาลี่ คัลเล่อร์', CLV: 'ซีแอล เวนเจอร์', QUICK: 'ควิก ทรานส์ฟอร์เมชั่น', TBSP: 'ทีบีเอสพี',
  FLE: 'ฟร้อนท์ไลน์ เอ็นจิเนียริ่ง', VIBE: 'ไวบ์ ซินเนอร์จี้ กรุ๊ป', TL: 'เทคลีด เน็กซ์',
  '1DIV': 'กองทุนเปิดไทยเด็กซ์ SET High Dividend ETF', TDEX: 'กองทุนเปิดไทยเด็กซ์เซ็ท 50 อีทีเอฟ',
  '1I01BSET50': 'กองทุนเปิดบีแคป เซ็ท 50 เดย์ลี่ อินเวิร์ส อีทีเอฟ (-1X)', '2I01BSET50': 'กองทุนเปิดบีแคป เซ็ท 50 เดย์ลี่ อินเวิร์ส อีทีเอฟ (-2X)',
  '2X01BSET50': 'กองทุนเปิดบีแคป เซ็ท 50 เดย์ลี่ เลเวอเรจ อีทีเอฟ (2X)', BMSCG: 'กองทุนเปิด BCAP Mid Small CG ETF',
  BMSCITH: 'กองทุนเปิด BCAP MSCI Thailand ETF', BSET100: 'กองทุนเปิด BCAP SET100 ETF',
  CHINA: 'กองทุนเปิดดับเบิลยูไอเอสอี เคแทม ซีเอสไอ 300 ไชน่า แทร็กเกอร์', GLD: 'กองทุนเปิดเคแทม โกลด์ อีทีเอฟ แทร็กเกอร์',
  UBOT: 'กองทุนเปิด ยูไนเต็ด โรโบติกส์ & อาร์ติฟิเชียล อินเทลลิเจนซ์ อีทีเอฟ', UHERO: 'กองทุนเปิด ยูไนเต็ด ฮีโร่ อีทีเอฟ',
  BCP: 'บางจาก คอร์ปอเรชั่น', TU: 'ไทยยูเนี่ยน กรุ๊ป', CPAXT: 'ซีพี แอ็กซ์ตร้า', HMPRO: 'โฮม โปรดักส์ เซ็นเตอร์',
  M: 'เอ็มเค เรสโตรองต์ กรุ๊ป', CTARAF: 'กองทุนรวมสิทธิการเช่าอสังหาริมทรัพย์โรงแรมและรีสอร์ทในเครือเซ็นทารา',
  BTG: 'เบทาโกร', BA: 'การบินกรุงเทพ', 'S&J': 'เอส แอนด์ เจ อินเตอร์เนชั่นแนล เอนเตอร์ไพรส์',
  MJLF: 'กองทุนรวมสิทธิการเช่าอสังหาริมทรัพย์ เมเจอร์ ซีนีเพล็กซ์ ไลฟ์สไตล์',
};
// No usable mark was found for these; the app shows the first letter, or a mark listed in src/thai-markets.ts.
const withoutLogo = new Set(['BANPU', 'FINNO', 'FLE', 'ITD', 'QUICK', 'TIPAK']);

const response = await fetch('https://scanner.tradingview.com/thailand/scan', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000),
  body: JSON.stringify({
    columns: ['name', 'description', 'indexes', 'logoid'], range: [0, 3000], options: { lang: 'en' },
    filter: [{ left: 'type', operation: 'in_range', right: ['stock', 'fund'] }],
    sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
  }),
});
if (!response.ok) throw new Error(`Screener ${response.status}`);
const { data } = await response.json();
const shorten = (name) => name.replace(/[\s,]+(?:Public\s+)?(?:PCL|(?:Co(?:mpany|\.)?[,.]*\s*)(?:Ltd|Limited)?)\.?$/i, '')
  .replace(/\s+(?:Public|Units?)$/i, '').trim();

const query = `SELECT ?ticker ?th ?en WHERE { ?item p:P414 ?listing. ?listing ps:P414 wd:Q1330208; pq:P249 ?ticker.
  ?item rdfs:label ?th FILTER(lang(?th) = "th") OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en) = "en") } }`;
const wikidata = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query })}`, {
  headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'CandleTool/1.0' }, signal: AbortSignal.timeout(60_000),
});
if (!wikidata.ok) throw new Error(`Wikidata ${wikidata.status}`);
const labels = new Map();
for (const { ticker, th, en } of (await wikidata.json()).results.bindings) {
  const key = ticker.value.trim().toUpperCase();
  labels.set(key, [...labels.get(key) ?? [], { th: th.value, en: en?.value ?? '' }]);
}
const cleanThai = (name) => name.normalize('NFC').replaceAll('\u0e4d\u0e32', '\u0e33').replace(/\s*จำกัด\s*(\(?มหาชน\)?)?\s*$/, '')
  .replace(/^บริษัท(?!หลักทรัพย์)\s*/, '').replace(/\s+/g, ' ').trim();
const pairs = (text) => {
  const plain = shorten(text).toLowerCase().replace(/[^a-z0-9]/g, '');
  return new Set(Array.from({ length: plain.length - 1 }, (_, index) => plain.slice(index, index + 2)));
};
const similarity = (a, b) => {
  const [left, right] = [pairs(a), pairs(b)];
  return 2 * [...left].filter((pair) => right.has(pair)).length / (left.size + right.size || 1);
};
// Two companies can carry one ticker on Wikidata (EGCO, MINT): the closest English name wins.
const thaiName = (symbol, name) => thaiNames[symbol] ?? cleanThai((labels.get(symbol) ?? [])
  .map((label) => ({ ...label, score: similarity(name, label.en) })).sort((a, b) => b.score - a.score)[0]?.th ?? '');
const rows = data.map(({ d: [symbol, name, indexes, logo] }) =>
  [symbol, shorten(name), indexes?.some((index) => index.name === 'SET MAI') ? 'mai' : 'SET', thaiName(symbol, name), logo ?? ''])
  .filter(([symbol, name]) => /^[A-Z0-9&-]{1,15}$/.test(symbol) && name && !missingOnYahoo.has(symbol));
const mai = rows.filter(([, , board]) => board === 'mai').length;
if (rows.length < 800 || mai < 150 || new Set(rows.map(([symbol]) => symbol)).size !== rows.length) {
  throw new Error(`Unexpected list: ${rows.length} rows, ${mai} on mai`);
}
const unnamed = rows.filter(([, , , thai]) => !/[ก-๙]/.test(thai)).map(([symbol]) => symbol);
const unmarked = rows.filter(([symbol, , , , logo]) => !/^[a-z0-9-]+$/.test(logo) && !withoutLogo.has(symbol)).map(([symbol]) => symbol);
if (unnamed.length || unmarked.length) throw new Error(`No Thai name: ${unnamed.join(' ') || '-'} · no logo: ${unmarked.join(' ') || '-'}`);
await writeFile(new URL('../src/thai-stock-list.ts', import.meta.url),
  `// Written by scripts/build-thai-list.mjs on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.
export const thaiStockList: readonly (readonly [symbol: string, name: string, board: 'SET' | 'mai', thai: string, logo: string])[] = [
${rows.map((row) => `  ${JSON.stringify(row)},`).join('\n')}
];
`);
console.log(`${rows.length} listed: ${rows.length - mai} SET, ${mai} mai`);
