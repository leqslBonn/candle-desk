// Rebuilds public/btc-etf-costs.json from data/farside-btc-etf-flows.csv and Binance BTCUSDT daily closes.
// Refresh the CSV first: open https://farside.co.uk/bitcoin-etf-flow-all-data/ in a browser and copy the
// table (Farside blocks scripted requests), then run: node scripts/build-etf-costs.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { buildEtfCosts, parseFarsideCsv, etfCostKeys } from '../src/etf-costs.ts';

const root = new URL('..', import.meta.url);
const table = parseFarsideCsv(readFileSync(new URL('data/farside-btc-etf-flows.csv', root), 'utf8'));
const closes = new Map();
let start = Date.parse('2024-01-01T00:00:00Z');
const end = Date.parse(table.days.at(-1).day + 'T00:00:00Z');
while (start <= end) {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&startTime=${start}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Binance ${response.status}`);
  const rows = await response.json();
  if (!rows.length) break;
  for (const row of rows) closes.set(new Date(row[0]).toISOString().slice(0, 10), Number(row[4]));
  start = rows.at(-1)[0] + 86_400_000;
}

const series = buildEtfCosts(table, closes);
const file = {
  source: 'Farside Investors daily US spot bitcoin ETF flows; Binance BTCUSDT daily close',
  method: 'Average cost: inflows buy at the UTC daily close, outflows sell at the running average. GBTC pre-ETF coins at the 10 Jan 2024 close.',
  built: new Date().toISOString().slice(0, 10),
  lastFlow: table.days.at(-1).day,
  series,
};
writeFileSync(new URL('public/btc-etf-costs.json', root), JSON.stringify(file) + '\n');
for (const key of etfCostKeys) {
  const [day, cost, btc] = series[key].at(-1);
  console.log(`${key.padEnd(4)} ${day} avg $${cost.toLocaleString('en-US')} · ${btc.toLocaleString('en-US')} BTC`);
}
const spin = series.gbtc.find(([day]) => day >= '2024-07-30');
console.log('GBTC on 30 Jul 2024 (filing implies ~269,358 BTC):', series.gbtc.find(([day]) => day === '2024-07-30')?.[2], spin?.[0]);
