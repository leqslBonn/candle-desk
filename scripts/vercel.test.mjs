import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { test } from 'node:test';
import { encode } from '@auth/core/jwt';
import { PGlite } from '@electric-sql/pglite';

register('./ts-resolve-hook.mjs', import.meta.url);
const [{ default: vercel }, { postgresQuery }, { handleDeskApi }, { ensureSecuritySchema }, { chargeWindow }] = await Promise.all([
  import('../server/vercel.ts'), import('../server/postgres.ts'), import('../worker/api.ts'),
  import('../server/security-schema.ts'), import('../worker/rate-window.ts'),
]);
const origin = 'https://candle.example';

test('Vercel derives the account from the signed Google session rather than request headers', async (t) => {
  const secret = 'local-test-secret-used-only-for-this-test';
  const config = { AUTH_SECRET: secret, GOOGLE_CLIENT_ID: 'local-test-client', GOOGLE_CLIENT_SECRET: 'local-test-client-secret' };
  const previous = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const claimedIdentity = { 'oai-authenticated-user-id': 'fake', 'oai-authenticated-user-email': 'fake@example.test' };
  const address = `${origin}/api/candle?deskPath=account`;
  const unauthenticated = await vercel.fetch(new Request(address, { headers: claimedIdentity }));
  assert.equal(unauthenticated.status, 401);
  const guestMarketCap = await vercel.fetch(new Request(`${origin}/api/candle?deskPath=market-cap`));
  assert.notEqual(guestMarketCap.status, 401);

  const salt = '__Secure-authjs.session-token';
  const cookie = await encode({ secret, salt, token: { sub: 'google:123', email: 'account@example.test' } });
  const authenticated = await vercel.fetch(new Request(address, {
    headers: { ...claimedIdentity, cookie: `${salt}=${cookie}` },
  }));
  assert.equal(authenticated.status, 200);
  assert.deepEqual(await authenticated.json(), { owner: 'google:123', email: 'account@example.test' });
  const secondCookie = await encode({ secret, salt, token: { sub: 'google:456', email: 'other@example.test' } });
  const secondAccount = await vercel.fetch(new Request(address, {
    headers: { ...claimedIdentity, cookie: `${salt}=${secondCookie}` },
  }));
  assert.deepEqual(await secondAccount.json(), { owner: 'google:456', email: 'other@example.test' });
  const csrf = await vercel.fetch(new Request(`${origin}/api/auth/csrf`));
  const cookies = csrf.headers.getSetCookie().map((value) => value.split(';', 1)[0]);
  const { csrfToken } = await csrf.json();
  const signOut = await vercel.fetch(new Request(`${origin}/api/auth/signout`, {
    method: 'POST',
    headers: { cookie: [...cookies, `${salt}=${cookie}`].join('; '), 'X-Auth-Return-Redirect': '1' },
    body: new URLSearchParams({ csrfToken, callbackUrl: origin }),
  }));
  assert.equal(signOut.status, 200);
  assert.ok(signOut.headers.getSetCookie().some((value) => value.startsWith(`${salt}=;`) && value.includes('Max-Age=0')));
});

test('the shared Desk queries run on Postgres with isolated accounts, history, and alert checkpoints', async (t) => {
  const db = new PGlite();
  const errors = [];
  t.after(() => db.close());
  await db.exec(await readFile(new URL('../server/desk-schema.sql', import.meta.url), 'utf8'));
  function statement(query, values = []) {
    return {
      bind: (...parameters) => statement(query, parameters),
      async all() {
        try { return { results: (await db.query(query, values)).rows }; }
        catch (error) { errors.push(error.message); throw error; }
      },
      run: (connection) => connection.query(query, values),
    };
  }
  const DB = {
    prepare: (query) => statement(postgresQuery(query)),
    batch: (statements) => db.transaction(async (connection) => {
      for (const item of statements) await item.run(connection);
    }),
  };
  await ensureSecuritySchema(DB);
  await ensureSecuritySchema(DB);
  const request = (path, owner, body) => handleDeskApi(new Request(origin + path, {
    headers: { Origin: origin, 'Content-Type': 'application/json', 'oai-authenticated-user-id': owner },
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
  }), { DB });
  assert.equal((await request('/api/ready', 'google:1')).status, 200);
  const result = await request('/api/state', 'google:1', {
    owner: 'google:1',
    operations: [{ id: crypto.randomUUID(), key: 'favorite:BTCUSDT', value: true }],
  });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).items['favorite:BTCUSDT'], true);
  assert.deepEqual((await (await request('/api/state', 'google:2')).json()).items, {});
  const stateKey = 'studies:active';
  const first = {
    studies: { ema: true, rsi: false, enabled: ['cdc'], settings: { fast: 10, slow: 35, source: 'hl2' }, markers: false },
    volume: true, script: { source: 'plot(close)', active: true },
  };
  const second = { studies: { ...first.studies, ema: false, rsi: true, enabled: [] }, volume: false };
  const preference = (value) => ({ id: crypto.randomUUID(), key: stateKey, value });
  assert.equal((await request('/api/state', 'google:1', {
    owner: 'google:1', operations: [preference(first)],
  })).status, 200);
  assert.equal((await request('/api/state', 'google:2', {
    owner: 'google:1', operations: [preference(first)],
  })).status, 409);
  assert.equal((await request('/api/state', 'google:2', {
    owner: 'google:2', operations: [preference(second)],
  })).status, 200);
  assert.equal((await request('/api/state', 'google:1', {
    owner: 'google:1', operations: [preference({ ...first, script: { source: 'x'.repeat(8_001), active: true } })],
  })).status, 400);
  for (const [owner, settings] of [['google:1', first], ['google:2', second]]) {
    const response = await request('/api/state', owner);
    const { items } = await response.json();
    assert.deepEqual(items[stateKey], settings);
    assert.equal(items['favorite:BTCUSDT'], owner === 'google:1' ? true : undefined);
  }
  const history = await request('/api/drawing-history', 'google:1');
  assert.equal(history.status, 200, errors.join('\n'));
  assert.deepEqual((await history.json()).entries, []);
  const plan = await request('/api/alerts/check', 'google:1', { plan: true });
  assert.equal(plan.status, 200, errors.join('\n'));
  assert.deepEqual((await plan.json()).markets, []);
  assert.equal((await request('/api/market-cap?before=1', 'google:1')).status, 200);

  const minute = 60_000;
  const now = Math.floor(Date.now() / minute) * minute + 18_000;
  t.mock.method(Date, 'now', () => now);
  await db.query('UPDATE desk_rate_windows SET window_start = $1, used = 119 WHERE bucket_key = $2', [
    now - 18_000, 'sync:GET:google:1',
  ]);
  const reads = await Promise.all([request('/api/state', 'google:1'), request('/api/state', 'google:1')]);
  assert.deepEqual(reads.map(({ status }) => status).sort(), [200, 429]);
  assert.equal(reads.find(({ status }) => status === 429).headers.get('Retry-After'), '42');
  assert.equal((await request('/api/state', 'google:2')).status, 200);
  assert.equal((await request('/api/state', 'google:1', { owner: 'google:1', operations: [] })).status, 200);
  await db.query('UPDATE desk_rate_windows SET used = 40 WHERE bucket_key = $1', ['sync:POST:google:1']);
  assert.equal((await request('/api/state', 'google:1', { owner: 'google:1', operations: [] })).status, 429);
  assert.equal(await chargeWindow(DB, 'sync:GET:google:1', 120, minute, now + minute), 0);
});

test('Strategy cost is public, needs no database, and memoizes strategy.com', async (t) => {
  const { resetStrategyCostMemo } = await import('../worker/strategy-cost.ts');
  const realFetch = globalThis.fetch;
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  let calls = 0;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://api.strategy.com/v2/btc/ledgerData');
    calls++;
    return Response.json({ data: [{ date: '2026-12-21', avg_btc_cost_usd: 75_340, btc_holdings: 855_000 }] });
  };
  resetStrategyCostMemo();
  t.after(() => {
    globalThis.fetch = realFetch;
    resetStrategyCostMemo();
    if (previous !== undefined) process.env.DATABASE_URL = previous;
  });
  const first = await vercel.fetch(new Request(`${origin}/api/candle?deskPath=strategy-cost`));
  assert.equal(first.status, 200);
  assert.match(first.headers.get('Cache-Control'), /s-maxage=3600/);
  assert.deepEqual((await first.json()).rows, [['2026-12-21', 75_340, 855_000]]);
  const busted = await vercel.fetch(new Request(`${origin}/api/candle?deskPath=strategy-cost&sample=1`));
  assert.equal(busted.status, 200, 'a cache-busting query is answered from the memo');
  const again = await vercel.fetch(new Request(`${origin}/api/candle?deskPath=strategy-cost`));
  assert.equal(again.status, 200);
  assert.equal(calls, 1, 'a second request inside the memo window does not call strategy.com');
  assert.equal((await vercel.fetch(new Request(`${origin}/api/candle?deskPath=strategy-cost`, { method: 'POST' }))).status, 405);
});
