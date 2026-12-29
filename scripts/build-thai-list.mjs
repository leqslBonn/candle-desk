// Rebuilds src/thai-stock-list.ts: every share, REIT, fund and ETF on SET and mai, largest first.
// Usage: node scripts/build-thai-list.mjs   (run it again when companies list or delist)
// set.or.th refuses scripts, so the list comes from TradingView's public screener. Depositary receipts are left out.
import { writeFile } from 'node:fs/promises';

// Every other row answered on Yahoo when checked on 2026-12-29.
const missingOnYahoo = new Set(['RABBIT.P']);

const response = await fetch('https://scanner.tradingview.com/thailand/scan', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000),
  body: JSON.stringify({
    columns: ['name', 'description', 'indexes'], range: [0, 3000], options: { lang: 'en' },
    filter: [{ left: 'type', operation: 'in_range', right: ['stock', 'fund'] }],
    sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
  }),
});
if (!response.ok) throw new Error(`Screener ${response.status}`);
const { data } = await response.json();
const shorten = (name) => name.replace(/[\s,]+(?:Public\s+)?(?:PCL|(?:Co(?:mpany|\.)?[,.]*\s*)(?:Ltd|Limited)?)\.?$/i, '')
  .replace(/\s+(?:Public|Units?)$/i, '').trim();
const rows = data.map(({ d: [symbol, name, indexes] }) =>
  [symbol, shorten(name), indexes?.some((index) => index.name === 'SET MAI') ? 'mai' : 'SET'])
  .filter(([symbol, name]) => /^[A-Z0-9&-]{1,15}$/.test(symbol) && name && !missingOnYahoo.has(symbol));
const mai = rows.filter(([, , board]) => board === 'mai').length;
if (rows.length < 800 || mai < 150 || new Set(rows.map(([symbol]) => symbol)).size !== rows.length) {
  throw new Error(`Unexpected list: ${rows.length} rows, ${mai} on mai`);
}
await writeFile(new URL('../src/thai-stock-list.ts', import.meta.url),
  `// Written by scripts/build-thai-list.mjs on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.
export const thaiStockList: readonly (readonly [symbol: string, name: string, board: 'SET' | 'mai'])[] = [
${rows.map((row) => `  ${JSON.stringify(row)},`).join('\n')}
];
`);
console.log(`${rows.length} listed: ${rows.length - mai} SET, ${mai} mai`);
