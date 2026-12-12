import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../dist/server/index.js';

register('./ts-resolve-hook.mjs', import.meta.url);
const { bucketStart, capCandles, capMarket, capValue, parseGlobal, parseRows, searchCaps } = await import('../src/market-cap.ts');

const hour = 3_600;
const day = 86_400;
const global = (updated, total, btc, eth) => ({
  data: { updated_at: updated, total_market_cap: { usd: total, btc: 1 }, market_cap_percentage: { btc, eth } },
});

test('TOTAL2 removes BTC and TOTAL3 removes BTC and ETH, in USD billions', () => {
  const sample = { time: 1, total: 2_000e9, btc: 55, eth: 10 };
  assert.equal(capValue(sample, 'TOTAL'), 2_000);
  assert.ok(Math.abs(capValue(sample, 'TOTAL2') - 900) < 1e-9);
  assert.ok(Math.abs(capValue(sample, 'TOTAL3') - 700) < 1e-9);
  assert.equal(capMarket('TOTAL1').symbol, 'TOTAL');
  assert.deepEqual(searchCaps('total').map(({ symbol }) => symbol), ['TOTAL']);
  assert.deepEqual(searchCaps('tot').map(({ symbol }) => symbol), ['TOTAL', 'TOTAL2', 'TOTAL3']);
  assert.deepEqual(searchCaps('total3').map(({ symbol }) => symbol), ['TOTAL3']);
  assert.deepEqual(searchCaps('to'), []);
});

test('CoinGecko global data and stored rows are validated', () => {
  assert.deepEqual(parseGlobal(global(1_800_000_000, 3e12, 56.3, 10.2)),
    { time: 1_800_000_000, total: 3e12, btc: 56.3, eth: 10.2 });
  assert.equal(parseGlobal(global(1_800_000_000, 0, 56, 10)), undefined);
  assert.equal(parseGlobal(global(1_800_000_000, 3e12, 95, 10)), undefined);
  assert.equal(parseGlobal({}), undefined);
  assert.deepEqual(parseRows([[20, 2, 3, 4], [10, 1, 2, 3]]).map(({ time }) => time), [10, 20]);
  assert.throws(() => parseRows([[10, -1, 2, 3]]));
  assert.throws(() => parseRows({}));
});

test('samples become UTC bars with first, highest, lowest and last values', () => {
  const start = Date.UTC(2026, 11, 7) / 1_000;
  const samples = [
    { time: start + 600, total: 2_000e9, btc: 50, eth: 10 },
    { time: start + 1_800, total: 2_100e9, btc: 50, eth: 10 },
    { time: start + 3_000, total: 1_900e9, btc: 50, eth: 10 },
    { time: start + 3_300, total: 2_050e9, btc: 50, eth: 10 },
    { time: start + hour + 60, total: 2_200e9, btc: 50, eth: 10 },
  ];
  const bars = capCandles(samples, 'TOTAL', '1h', hour, start + hour + 120);
  assert.deepEqual(bars.map(({ time, open, high, low, close, closed }) => [time, open, high, low, close, closed]), [
    [start, 2_000, 2_100, 1_900, 2_050, true],
    [start + hour, 2_200, 2_200, 2_200, 2_200, false],
  ]);
  assert.equal(capCandles(samples, 'TOTAL', '1d', day).length, 1);
  const monday = Date.UTC(2026, 11, 7) / 1_000;
  assert.equal(new Date(monday * 1_000).getUTCDay(), 1);
  assert.equal(bucketStart(monday + 3 * day, '1w', 604_800), monday);
  assert.equal(bucketStart(monday - 1, '1w', 604_800), monday - 604_800);
  assert.equal(bucketStart(monday, '1y', 31_536_000), Date.UTC(2026, 0, 1) / 1_000);
});

async function createDesk() {
  const sql = new DatabaseSync(':memory:');
  for (const migration of ['0000_desk_state', '0001_alert_checkpoints', '0002_drawing_history', '0003_market_cap']) {
    sql.exec(await readFile(new URL('../drizzle/' + migration + '.sql', import.meta.url), 'utf8'));
  }
  const DB = {
    prepare(query) {
      return {
        bind(...values) {
          return { all: async () => ({ results: sql.prepare(query).all(...values) }), run: () => sql.prepare(query).run(...values) };
        },
        all: async () => ({ results: sql.prepare(query).all() }),
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try { statements.forEach((statement) => statement.run()); sql.exec('COMMIT'); }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const request = (path, owner = 'owner-1') => worker.fetch(new Request('https://candle.example' + path, {
    headers: owner ? { 'oai-authenticated-user-id': owner } : {},
  }), { DB });
  return { sql, db: DB, request };
}

test('the worker samples CoinGecko at most every ten minutes and pages older samples', async (context) => {
  const now = Math.floor(Date.now() / 1_000);
  let calls = 0;
  let next = global(now - 30, 3e12, 56, 10);
  context.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), 'https://api.coingecko.com/api/v3/global');
    calls++;
    return Response.json(next);
  });
  const desk = await createDesk();
  assert.equal((await desk.request('/api/market-cap', null)).status, 401);
  assert.equal((await desk.request('/api/ready')).status, 200);

  let body = await (await desk.request('/api/market-cap')).json();
  assert.equal(body.captured, true);
  assert.deepEqual(body.samples, [[now - 30, 3e12, 56, 10]]);
  body = await (await desk.request('/api/market-cap')).json();
  assert.equal(body.captured, false);
  assert.equal(calls, 1);

  const insert = desk.sql.prepare('INSERT INTO market_cap_samples VALUES (?, ?, ?, ?)');
  for (let index = 1; index <= 3; index++) insert.run(now - index * 3_600, 2e12 + index, 50, 10);
  body = await (await desk.request(`/api/market-cap?before=${now - 3_600}`)).json();
  assert.deepEqual(body.samples.map(([time]) => time), [now - 10_800, now - 7_200]);
  assert.equal(body.end, true);
  assert.equal(calls, 1);
  assert.equal((await desk.request('/api/market-cap?before=abc')).status, 400);

  desk.sql.exec('DELETE FROM market_cap_samples');
  next = { error: 'rate limited' };
  const failed = await desk.request('/api/market-cap');
  assert.equal(failed.status, 200);
  assert.deepEqual((await failed.json()).samples, []);
});

test('a signed-in browser can submit a current CoinGecko body when the Worker cannot reach it', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  const desk = await createDesk();
  const now = Math.floor(Date.now() / 1_000);
  const submit = (body, headers = {}) => worker.fetch(new Request('https://candle.example/api/market-cap', {
    method: 'POST',
    headers: { 'oai-authenticated-user-id': 'owner-1', Origin: 'https://candle.example', 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }), { DB: desk.db });

  assert.equal((await (await desk.request('/api/market-cap')).json()).captured, false);
  assert.equal((await submit(global(now - 60, 3e12, 56, 10), { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await submit('{')).status, 400);
  assert.equal((await (await submit(global(now - 3_600, 3e12, 56, 10))).json()).stored, 'stale');
  assert.equal((await (await submit({})).json()).stored, 'invalid');

  const stored = await (await submit(global(now - 60, 3e12, 56, 10))).json();
  assert.equal(stored.stored, 'stored');
  assert.deepEqual(stored.samples, [[now - 60, 3e12, 56, 10]]);
  assert.equal((await (await submit(global(now - 30, 3e12, 56, 10))).json()).stored, 'recent');

  desk.sql.exec(`UPDATE market_cap_samples SET observed_at = ${now - 1_200}`);
  assert.equal((await (await submit(global(now - 30, 5e12, 56, 10))).json()).stored, 'implausible');
  assert.equal((await (await submit(global(now - 30, 3.2e12, 56, 10))).json()).stored, 'stored');
});
