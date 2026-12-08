import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve-hook.mjs', import.meta.url);
const { assetLabel, parseFuturesDirectory, parseFuturesTickers, stockGroupOf, stockRows } = await import('../src/futures-markets.ts');
const { contractSymbol, fetchKlines, hasBinanceBars, isFuturesSymbol } = await import('../src/markets.ts');
const { validOperation } = await import('../src/state-schema.ts');

const id = '00000000-0000-4000-8000-000000000000';
const contract = (symbol, baseAsset, underlyingType, extra = {}) => ({
  symbol, baseAsset, quoteAsset: 'USDT', status: 'TRADING', contractType: 'TRADIFI_PERPETUAL', underlyingType,
  filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01000' }], ...extra,
});
const exchangeInfo = {
  symbols: [
    contract('NVDAUSDT', 'NVDA', 'EQUITY'),
    contract('QQQUSDT', 'QQQ', 'EQUITY'),
    contract('AAPLUSDT', 'AAPL', 'EQUITY'),
    contract('HOODUSDT', 'HOOD', 'EQUITY'),
    contract('TENCENTUSDT', 'TENCENT', 'HK_EQUITY'),
    contract('XAUUSDT', 'XAU', 'COMMODITY'),
    contract('NATGASUSDT', 'NATGAS', 'COMMODITY', { filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.00100' }] }),
    contract('BTCUSDT', 'BTC', 'COIN', { contractType: 'PERPETUAL' }),
    contract('OPENAIUSDT', 'OPENAI', 'PREMARKET'),
    contract('USDBRLUSDT', 'USDBRL', 'FX'),
    contract('SPCXUSD1', 'SPCX', 'EQUITY', { quoteAsset: 'USD1' }),
    contract('INTCUSDT', 'INTC', 'EQUITY', { status: 'SETTLING' }),
  ],
};

test('the futures directory keeps only trading stock and commodity perpetuals, keyed with .P', () => {
  const directory = parseFuturesDirectory(exchangeInfo);
  assert.deepEqual([...directory.keys()].sort(), [
    'AAPLUSDT.P', 'HOODUSDT.P', 'NATGASUSDT.P', 'NVDAUSDT.P', 'QQQUSDT.P', 'TENCENTUSDT.P', 'XAUUSDT.P',
  ]);
  const nvidia = directory.get('NVDAUSDT.P');
  assert.equal(nvidia.name, 'NVIDIA');
  assert.equal(nvidia.source, 'futures');
  assert.equal(nvidia.asset, 'stock');
  assert.equal(nvidia.region, 'US');
  assert.equal(nvidia.digits, 2);
  assert.equal(directory.get('TENCENTUSDT.P').region, 'HK');
  assert.equal(directory.get('XAUUSDT.P').asset, 'commodity');
  assert.equal(directory.get('XAUUSDT.P').region, undefined);
  assert.equal(directory.get('NATGASUSDT.P').digits, 3);
  assert.throws(() => parseFuturesDirectory({ symbols: [contract('BTCUSDT', 'BTC', 'COIN', { contractType: 'PERPETUAL' })] }));
  assert.throws(() => parseFuturesDirectory({}));
});

test('tickers join the directory, drop bad rows and rank by turnover; groups keep stocks apart from crypto', () => {
  const directory = parseFuturesDirectory(exchangeInfo);
  const row = (symbol, lastPrice, quoteVolume) => ({ symbol, lastPrice, priceChangePercent: '1.5', priceChange: '2', quoteVolume });
  const markets = parseFuturesTickers([
    row('AAPLUSDT', '350', '1000'), row('NVDAUSDT', '129', '9000'), row('QQQUSDT', '600', '5000'),
    row('HOODUSDT', '80', '0'), row('XAUUSDT', '3780', '8000'), row('BTCUSDT', '46000', '99999'),
    row('TENCENTUSDT', 'nan', '10'), { symbol: 7 },
  ], directory);
  assert.deepEqual(markets.map(({ symbol }) => symbol), ['NVDAUSDT.P', 'XAUUSDT.P', 'QQQUSDT.P', 'AAPLUSDT.P', 'HOODUSDT.P']);
  assert.equal(markets[0].change, 0.015);
  assert.deepEqual(stockRows(markets, 'tech').map(({ base }) => base), ['NVDA', 'AAPL']);
  assert.deepEqual(stockRows(markets, 'etf').map(({ base }) => base), ['QQQ']);
  assert.deepEqual(stockRows(markets, 'all').map(({ base }) => base), ['NVDA', 'QQQ', 'AAPL', 'HOOD']);
  assert.ok(stockRows(markets, 'all').every(({ asset }) => asset === 'stock'));
  assert.equal(stockGroupOf(directory.get('HOODUSDT.P')), undefined);
  assert.equal(assetLabel(directory.get('QQQUSDT.P')), 'ETF US');
  assert.equal(assetLabel(directory.get('XAUUSDT.P')), 'สินค้าโภคภัณฑ์');
  assert.throws(() => parseFuturesTickers({}, directory));
});

test('.P keys route klines to Binance Futures with the bare contract symbol', async () => {
  assert.equal(isFuturesSymbol('NVDAUSDT.P'), true);
  assert.equal(isFuturesSymbol('BTCUSDT'), false);
  assert.equal(contractSymbol('NVDAUSDT.P'), 'NVDAUSDT');
  assert.equal(contractSymbol('BTCUSDT'), 'BTCUSDT');
  assert.equal(hasBinanceBars({ source: 'futures' }), true);
  assert.equal(hasBinanceBars({}), true);
  assert.equal(hasBinanceBars({ source: 'ratio' }), false);
  const seen = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => { seen.push(String(url)); return new Response('[]'); };
  try {
    await fetchKlines(new URLSearchParams({ symbol: 'NVDAUSDT.P', interval: '1h' }), AbortSignal.timeout(1000));
    await fetchKlines(new URLSearchParams({ symbol: 'BTCUSDT', interval: '1h' }), AbortSignal.timeout(1000));
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(seen[0], 'https://fapi.binance.com/fapi/v1/klines?symbol=NVDAUSDT&interval=1h');
  assert.equal(seen[1], 'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1h');
});

test('ratios may use stock or commodity legs and their keys stay within limits', async () => {
  const { parseRatioQuery, ratioLegs, ratioMarket } = await import('../src/ratio.ts');
  assert.deepEqual(parseRatioQuery('nvda/qqq'), ['NVDAUSDT', 'QQQUSDT']);
  assert.deepEqual(parseRatioQuery('NVDAUSDT.P/QQQUSDT.P'), ['NVDAUSDT.P', 'QQQUSDT.P']);
  assert.deepEqual(ratioLegs('BTCUSDT/QQQUSDT.P'), ['BTCUSDT', 'QQQUSDT.P']);
  for (const query of ['USDT.P/BTC', 'NVDA/USDT.P', 'NVDAUSDT.PP/QQQ']) assert.equal(parseRatioQuery(query), undefined, query);
  const directory = parseFuturesDirectory(exchangeInfo);
  const ratio = ratioMarket(directory.get('NVDAUSDT.P'), directory.get('QQQUSDT.P'), 0.2);
  assert.equal(ratio.symbol, 'NVDAUSDT.P/QQQUSDT.P');
  assert.equal(ratio.name, 'NVDA Perp ÷ QQQ Perp');
  const longest = `${'A'.repeat(15)}USDT.P/${'B'.repeat(15)}USDT.P`;
  assert.ok(ratioLegs(longest));
  assert.ok(`drawing-style:${longest}:15m:${id}`.length <= 112);
  assert.equal(validOperation({ id, key: `favorite:${ratio.symbol}`, value: true }), true);
  assert.equal(validOperation({ id, key: `drawing-style:${longest}:15m:${id}`, value: { drawingId: id } }), true);
});

test('state accepts stock favorites, drawings and layouts but not stock alerts or watchlist order', () => {
  const op = (key, value) => ({ id, key, value });
  assert.equal(validOperation(op('favorite:NVDAUSDT.P', true)), true);
  assert.equal(validOperation(op(`drawing:XAUUSDT.P:1h:${id}`, { id, kind: 'horizontal', anchors: [{ time: 1_800_000_000, price: 3780 }] })), true);
  assert.equal(validOperation(op(`drawing-style:NVDAUSDT.P:15m:${id}`, { drawingId: id, color: '#ffcc00' })), true);
  const layout = {
    layoutId: id, name: 'Tech', symbol: 'NVDAUSDT.P', interval: '1h', volume: true,
    chart: { style: 'candles', scale: 'normal', grid: true, inverted: false },
    studies: { ema: true, rsi: false, enabled: [], settings: { fast: 12, slow: 26, source: 'close' }, markers: false },
    second: { symbol: 'QQQUSDT.P', interval: '1d' },
  };
  assert.equal(validOperation(op(`layout:${id}`, layout)), true);
  assert.equal(validOperation(op(`alert:NVDAUSDT.P:${id}`, { id, symbol: 'NVDAUSDT.P', direction: 'up', price: 140 })), false);
  assert.equal(validOperation(op('watchlist:config', { bigcap: ['NVDAUSDT.P'], fast: [] })), false);
  assert.equal(validOperation(op('favorite:NVDAUSDT.PP', true)), false);
  assert.equal(validOperation(op('favorite:NVDA.P', true)), false);
});
