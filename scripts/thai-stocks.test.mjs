import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve-hook.mjs', import.meta.url);
const [{ parseYahooChart, setIsTrading, thaiCandles, validThaiBars }, { resetThaiStockMemo }, { validOperation }, { default: vercel }] = await Promise.all([
  import('../src/thai-candles.ts'), import('../worker/thai-stock.ts'), import('../src/state-schema.ts'), import('../server/vercel.ts'),
]);

const at = (text) => Date.parse(text) / 1_000;
function yahoo(interval, rows, marketTime = rows.at(-1)[0]) {
  const column = (index) => rows.map((row) => row[index]);
  return { chart: { result: [{
    meta: { dataGranularity: interval, gmtoffset: 25_200, regularMarketTime: marketTime }, timestamp: column(0),
    indicators: { quote: [{ open: column(1), high: column(2), low: column(3), close: column(4), volume: column(5) }] },
  }] } };
}

test('Yahoo daily bars lose null rows and float noise and open at 00:00 UTC of the Bangkok date', () => {
  const { rows } = parseYahooChart(yahoo('1d', [
    [at('2026-12-25T03:00:00Z'), 38, 38.20000076293945, 37.900001525878906, 38.099998474121094, 100],
    [at('2026-12-28T03:00:00Z'), null, null, null, null, null],
    [at('2026-12-29T03:00:00Z'), 38.3, 38.7, 38.2, 38.6, 500],
    [at('2026-12-29T08:12:33Z'), 38.6, 38.8, 38.6, 38.8, 500],
  ]), '1d');
  assert.deepEqual(rows, [
    [at('2026-12-25T00:00:00Z'), 38, 38.2, 37.9, 38.1, 100],
    [at('2026-12-29T00:00:00Z'), 38.3, 38.8, 38.2, 38.8, 500],
  ]);
});

test('a latest daily bar without a close takes the market price of the same day only', () => {
  const body = yahoo('1d', [
    [at('2026-12-29T03:00:00Z'), 38.3, 38.8, 38.2, 38.8, 79],
    [at('2026-12-30T03:00:00Z'), 38.8, 38.9, 38.6, null, 55],
  ], at('2026-12-30T09:39:22Z'));
  body.chart.result[0].meta.regularMarketPrice = 38.7;
  assert.deepEqual(parseYahooChart(body, '1d').rows.at(-1), [at('2026-12-30T00:00:00Z'), 38.8, 38.9, 38.6, 38.7, 55]);
  body.chart.result[0].meta.regularMarketTime = at('2026-12-29T09:39:22Z');
  assert.equal(parseYahooChart(body, '1d').rows.length, 1);
});

test('the closing row joins its hour, and coarser answers than asked for are refused', () => {
  const body = yahoo('1h', [
    [at('2026-12-29T09:00:00Z'), 38.6, 38.7, 38.6, 38.7, 70],
    [at('2026-12-29T09:30:00Z'), 38.8, 38.8, 38.8, 38.8, 0],
  ]);
  assert.deepEqual(parseYahooChart(body, '1h').rows, [[at('2026-12-29T09:00:00Z'), 38.6, 38.8, 38.6, 38.8, 70]]);
  assert.throws(() => parseYahooChart(yahoo('1mo', [[at('2026-12-01T03:00:00Z'), 1, 1, 1, 1, 1]]), '1d'));
  assert.throws(() => parseYahooChart({ chart: { result: null, error: {} } }, '1d'));
});

test('weeks, months and years merge from daily bars and 4h bars follow the session', () => {
  const day = (date, price) => [at(`${date}T00:00:00Z`), price, price + 1, price - 1, price, 10];
  const days = [day('2025-12-30', 10), day('2026-01-02', 20), day('2026-01-05', 30), day('2026-01-06', 40)];
  const now = Date.parse('2026-01-06T12:00:00Z');
  const opens = (interval) => thaiCandles(days, interval, now).map(({ time }) => new Date(time * 1e3).toISOString().slice(0, 10));
  assert.deepEqual(opens('1w'), ['2025-12-29', '2026-01-05']);
  assert.deepEqual(opens('1M'), ['2025-12-01', '2026-01-01']);
  assert.deepEqual(opens('1y'), ['2025-01-01', '2026-01-01']);
  const january = thaiCandles(days, '1M', now)[1];
  assert.deepEqual([january.open, january.high, january.low, january.close, january.volume, january.closed], [20, 41, 19, 40, 30, false]);
  assert.equal(thaiCandles(days, '1w', now)[0].closed, true, 'a week that ended on Friday is closed');
  const hours = [3, 4, 5, 6, 7, 8, 9].map((hour) => [at(`2026-12-29T0${hour}:00:00Z`), 1, 1, 1, 1, 1]);
  assert.deepEqual(thaiCandles(hours, '4h').map(({ time, volume }) => [new Date(time * 1e3).getUTCHours(), volume]), [[3, 4], [7, 3]]);
});

test('polling follows SET hours and saved keys accept only listed shares', () => {
  assert.equal(setIsTrading(Date.parse('2026-12-29T04:00:00Z')), true);
  assert.equal(setIsTrading(Date.parse('2026-12-29T12:00:00Z')), false);
  assert.equal(setIsTrading(Date.parse('2026-12-27T04:00:00Z')), false);
  const favorite = (key) => validOperation({ id: '3f2b8c1e-6d4a-4b7e-9c51-0a1b2c3d4e5f', key, value: true });
  assert.equal(favorite('favorite:PTT.BK'), true);
  assert.equal(favorite('favorite:NOPE.BK'), false);
});

test('the Thai stock route is public, allowlisted, memoized and backs off after a failure', async (t) => {
  const realFetch = globalThis.fetch;
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  const calls = [];
  let status = 200;
  globalThis.fetch = async (input) => {
    calls.push(new URL(String(input)));
    return status === 200 ? Response.json(yahoo('1d', [[at('2026-12-29T03:00:00Z'), 38, 39, 37, 38.8, 5]])) : new Response('', { status });
  };
  resetThaiStockMemo();
  t.after(() => {
    globalThis.fetch = realFetch;
    resetThaiStockMemo();
    if (previous !== undefined) process.env.DATABASE_URL = previous;
  });
  const get = (query, init) => vercel.fetch(new Request(`https://desk.test/api/candle?deskPath=thai-stock&${query}`, init));
  const first = await get('symbol=PTT.BK&interval=1d');
  assert.equal(first.status, 200);
  assert.match(first.headers.get('Cache-Control'), /s-maxage=60/);
  assert.equal(validThaiBars(await first.json()), true);
  assert.equal((await get('symbol=PTT.BK&interval=1d&bust=1')).status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].host, 'query1.finance.yahoo.com');
  assert.equal(calls[0].searchParams.get('period1'), '0');
  assert.equal((await get('symbol=AAPL&interval=1d')).status, 400);
  assert.equal((await get('symbol=PTT.BK&interval=1m')).status, 400);
  assert.equal((await get('symbol=PTT.BK&interval=1d', { method: 'POST' })).status, 405);
  assert.equal(calls.length, 1, 'refused requests never reach Yahoo');
  status = 429;
  assert.equal((await get('symbol=AOT.BK&interval=1d')).status, 503);
  assert.equal((await get('symbol=AOT.BK&interval=1d')).status, 503);
  assert.equal(calls.length, 2, 'a failure is not retried at once');
});

test('the list covers SET and mai, and search puts the exact ticker first', async () => {
  const { searchThai, thaiBoard, thaiMarket, thaiMarkets } = await import('../src/thai-markets.ts');
  assert.ok(thaiMarkets.length > 850);
  assert.ok(thaiMarkets.filter((market) => thaiBoard(market) === 'mai').length > 150);
  for (const symbol of ['PTT.BK', 'S&J.BK', 'SE-ED.BK', 'CPNREIT.BK']) assert.ok(thaiMarket(symbol), symbol);
  assert.equal(searchThai('or')[0].symbol, 'OR.BK');
  assert.equal(searchThai('se-ed')[0].symbol, 'SE-ED.BK');
  assert.equal(searchThai('กสิกร')[0].symbol, 'KBANK.BK');
  assert.equal(searchThai('kasikorn')[0].symbol, 'KBANK.BK');
  assert.equal(searchThai('zzzzzz').length, 0);
});

test('every Thai listing has a clean Thai name and a logo, and is found by ticker, Thai name or English name', async () => {
  const [{ searchThai, thaiLogo, thaiMarkets }, { thaiStockList }] = await Promise.all([
    import('../src/thai-markets.ts'), import('../src/thai-stock-list.ts'),
  ]);
  assert.ok(thaiMarkets.length >= 900);
  for (const market of thaiMarkets) {
    assert.match(market.name, /[ก-๙]/, market.base);
    assert.doesNotMatch(market.name, /มหาชน|จำกัด|^บริษัท(?!หลักทรัพย์)/, market.base);
    assert.match(thaiLogo(market) ?? '', /^https:\/\//, market.base);
  }
  assert.equal(thaiStockList.find(([symbol]) => symbol === 'EGCO')[3], 'ผลิตไฟฟ้า');
  for (const text of ['TIDLOR', 'ติดล้อ', 'tidlor holdings']) assert.equal(searchThai(text)[0].base, 'TIDLOR');
});
