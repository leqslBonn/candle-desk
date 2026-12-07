import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { loadCoinLogoCatalog } from '../src/coin-logo-catalog.ts';

const exchange = new URL('https://data-api.binance.vision/api/v3/exchangeInfo');
exchange.search = new URLSearchParams({ permissions: 'SPOT', symbolStatus: 'TRADING', showPermissionSets: 'false' }).toString();
const [logos, response] = await Promise.all([loadCoinLogoCatalog(), fetch(exchange, { signal: AbortSignal.timeout(10_000) })]);
assert(response.ok, `Binance exchange info returned ${response.status}`);
const { symbols } = await response.json();
const active = symbols.filter(({ status, quoteAsset, isSpotTradingAllowed }) =>
  status === 'TRADING' && quoteAsset === 'USDT' && isSpotTradingAllowed)
  .map(({ symbol }) => symbol).sort();
assert(active.length >= 100, 'Binance returned an incomplete Spot USDT registry');
const missing = active.filter((symbol) => !logos[symbol]);
assert.equal(missing.length, 0, 'Missing Binance logos for: ' + missing.join(', '));
const snapshot = Object.fromEntries(active.map((symbol) => [symbol, logos[symbol]]));
await writeFile(new URL('../src/coin-logo-snapshot.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n');
console.log(`Verified Binance logo mappings for all ${active.length} active Spot USDT pairs.`);
