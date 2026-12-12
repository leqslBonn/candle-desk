import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../dist/server/index.js';

const origin = 'https://candle.example';
const minute = 60_000;
const end = Math.floor(Date.now() / minute) * minute;
const cookie = 'oai-authenticated-user-id';

async function createDesk() {
  const sql = new DatabaseSync(':memory:');
  for (const migration of ['0000_desk_state', '0001_alert_checkpoints', '0002_drawing_history', '0003_market_cap', '0004_secure_sync_market_cap']) {
    sql.exec(await readFile(new URL('../drizzle/' + migration + '.sql', import.meta.url), 'utf8'));
  }
  const DB = {
    prepare(query) {
      return { bind(...values) {
        return {
          all: async () => ({ results: sql.prepare(query).all(...values) }),
          run: () => sql.prepare(query).run(...values),
        };
      }, all: async () => ({ results: sql.prepare(query).all() }) };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try { statements.forEach((statement) => statement.run()); sql.exec('COMMIT'); }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const request = (path, owner, method = 'GET', data, requestOrigin = origin) => worker.fetch(
    new Request(origin + path, {
      method,
      headers: { Origin: requestOrigin, ...(owner ? { [cookie]: owner } : {}),
        ...(data ? { 'Content-Type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    }), { DB });
  return {
    sql, request,
    async save(key, value, owner = 'owner-a') {
      const response = await request('/api/state', owner, 'POST', {
        owner, operations: [{ key, value, id: crypto.randomUUID() }],
      });
      assert.equal(response.status, 200);
    },
    async setup(symbol, props = {}, owner = 'owner-a') {
      const id = crypto.randomUUID();
      const key = 'alert:' + symbol + ':' + id;
      const value = { id, symbol, direction: 'up', price: 100, background: true, createdAt: end - 4 * minute, ...props };
      await this.save(key, value, owner);
      return { key, value };
    },
  };
}

function kline(offset, open, high, low, close) {
  const time = end + offset * minute;
  return [time, open, high, low, close, 10, time + minute - 1];
}

test('only confirmed crossings are recorded, and a second check does not send them again', async (t) => {
  const desk = await createDesk();
  t.after(() => desk.sql.close());
  const prices = {
    BTCUSDT: [kline(-3, 98, 103, 97, 98)],
    ETHUSDT: [kline(-3, 103, 105, 98, 99)],
    SOLUSDT: [kline(-4, 99, 105, 98, 99), kline(-3, 97, 99, 95, 98)],
    ADAUSDT: [kline(-3, 102, 104, 97, 103)],
  };
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input);
    const symbol = url.searchParams.get('symbol');
    if (!(symbol in prices)) return new Response(null, { status: 503 });
    const from = Number(url.searchParams.get('startTime'));
    const to = Number(url.searchParams.get('endTime'));
    return Response.json(prices[symbol].filter(([time]) => time >= from && time <= to));
  });
  const up = await desk.setup('BTCUSDT');
  const unclear = await desk.setup('ETHUSDT');
  const old = await desk.setup('SOLUSDT', { createdAt: end - 4 * minute + 500 });
  const down = await desk.setup('ADAUSDT', { direction: 'down' });
  const liveOnly = await desk.setup('BTCUSDT', { background: false });
  const other = await desk.setup('BTCUSDT', {}, 'owner-b');
  assert.equal((await desk.request('/api/ready')).status, 200);
  assert.equal((await desk.request('/api/alerts/check', undefined, 'POST')).status, 401);
  assert.equal((await desk.request('/api/alerts/check', 'owner-a', 'POST', undefined, 'https://other.example')).status, 403);

  const results = await Promise.all([0, 1].map(async () =>
    (await desk.request('/api/alerts/check', 'owner-a', 'POST')).json()));
  assert.equal(results.flatMap(({ found }) => found).length, 2);
  assert.deepEqual(new Set(results.flatMap(({ found }) => found.map(({ symbol }) => symbol))), new Set(['BTCUSDT', 'ADAUSDT']));

  const { items } = await (await desk.request('/api/state', 'owner-a')).json();
  assert.equal(items[up.key].source, 'history');
  assert.equal(items[down.key].source, 'history');
  for (const key of [unclear.key, old.key, liveOnly.key]) assert.equal(items[key].firedAt, undefined);
  const otherCopy = await (await desk.request('/api/state', 'owner-b')).json();
  assert.equal(otherCopy.items[other.key].firedAt, undefined);

  const mcp = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_price_alerts' } };
  const unauthed = await (await desk.request('/mcp', undefined, 'POST', mcp)).json();
  assert.equal(unauthed.result.isError, true);
  const authenticated = await (await desk.request('/mcp', 'owner-b', 'POST', mcp)).json();
  assert.equal(authenticated.result.structuredContent.found.length, 1);
  const repeated = await (await desk.request('/mcp', 'owner-b', 'POST', mcp)).json();
  assert.deepEqual(repeated.result.structuredContent.found, []);
});

test('market errors are reported and a check cannot resurrect a deleted rule', async (t) => {
  const desk = await createDesk();
  t.after(() => desk.sql.close());
  const alert = await desk.setup('BTCUSDT');
  let unblock;
  let started;
  const requested = new Promise((resolve) => { started = resolve; });
  const gate = new Promise((resolve) => { unblock = resolve; });
  t.mock.method(globalThis, 'fetch', async () => {
    started();
    await gate;
    return Response.json([kline(-2, 98, 102, 97, 99)]);
  });
  const scan = desk.request('/api/alerts/check', 'owner-a', 'POST');
  await requested;
  await desk.save(alert.key, null);
  unblock();
  assert.deepEqual((await (await scan).json()).found, []);
  await desk.save(alert.key, { ...alert.value, source: 'live', firedAt: end });
  const { items } = await (await desk.request('/api/state', 'owner-a')).json();
  assert.equal(items[alert.key], undefined);

  await desk.setup('ETHUSDT');
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 451 }));
  const response = await (await desk.request('/api/alerts/check', 'owner-a', 'POST')).json();
  assert.deepEqual(response.unavailable, ['ETHUSDT']);
  assert.deepEqual(response.found, []);
  assert.equal(desk.sql.prepare('SELECT count(*) AS count FROM desk_alert_checkpoints').get().count, 0);
});

test('externally fetched bars are validated and still limited to the signed-in owner', async (t) => {
  const desk = await createDesk();
  t.after(() => desk.sql.close());
  await desk.setup('BTCUSDT');
  const privateRule = await desk.setup('BTCUSDT', {}, 'owner-b');
  const plan = await (await desk.request('/api/alerts/check', 'owner-a', 'POST', { plan: true })).json();
  assert.equal(plan.markets.length, 1);
  const range = plan.markets[0];
  const simulated = { ...range, bars: [kline(-3, 98, 103, 97, 98).slice(0, 5)] };
  const dryRun = await (await desk.request('/mcp', 'owner-a', 'POST', {
    jsonrpc: '2.0', id: 2, method: 'tools/call', params: {
      name: 'check_price_alerts', arguments: { dry_run: true, market_data: simulated },
    },
  })).json();
  assert.equal(dryRun.result.structuredContent.marketReady, true);
  const response = await (await desk.request('/api/alerts/check', 'owner-a', 'POST', { market_data: simulated })).json();
  assert.equal(response.found.length, 1);
  const copy = await (await desk.request('/api/state', 'owner-b')).json();
  assert.equal(copy.items[privateRule.key].firedAt, undefined);
});

test('different accounts can save the same layout key with independent BTC studies', async (t) => {
  const desk = await createDesk();
  t.after(() => desk.sql.close());
  const layoutId = crypto.randomUUID();
  const key = 'layout:' + layoutId;
  const layout = {
    layoutId, name: 'BTC chart', symbol: 'BTCUSDT', interval: '1d', volume: true,
    chart: { style: 'candles', scale: 'normal', grid: true, inverted: false },
    studies: { ema: false, rsi: false, enabled: [], settings: { fast: 12, slow: 26, source: 'close' }, markers: true },
  };
  await desk.save(key, layout, 'owner-a');
  const studies = { ...layout.studies, mvrv: true, btcCosts: ['mean', 'lth'] };
  await desk.save(key, { ...layout, studies }, 'owner-b');
  const a = await (await desk.request('/api/state', 'owner-a')).json();
  const b = await (await desk.request('/api/state', 'owner-b')).json();
  assert.deepEqual(a.items[key].studies, layout.studies);
  assert.deepEqual(b.items[key].studies, studies);
  const spoofed = await desk.request('/api/state', 'owner-a', 'POST', { owner: 'owner-b', operations: [] });
  assert.equal(spoofed.status, 409);
});
