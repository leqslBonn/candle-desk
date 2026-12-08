import assets from 'virtual:candle-assets';
import { isDrawing, isDrawingStyle, isPriceAlert, validOperation, type Operation, type StateValue } from '../src/state-schema';
import { checkPriceAlerts, priceAlertPlan, type Database } from './alert-monitor';
import type { AlertMarketData } from '../src/alert-market-data';
import { captureMarketCap, marketCapPage, pageSize, storeSubmittedSample } from './market-cap';
interface Env { DB: Database }

const insert = `
  INSERT INTO desk_operations (owner, op_id, item_key, payload, recorded_at)
  VALUES (?, ?, ?, ?, ?) ON CONFLICT (owner, op_id) DO NOTHING`;
const liveAlertFire = `
  INSERT INTO desk_operations (owner, op_id, item_key, payload)
  SELECT ?, ?, ?, ? WHERE EXISTS (
    SELECT 1 FROM (SELECT payload FROM desk_operations WHERE owner = ? AND item_key = ? ORDER BY seq DESC LIMIT 1)
    WHERE payload IS NOT NULL AND json_extract(payload, '$.firedAt') IS NULL
  ) ON CONFLICT(owner, op_id) DO NOTHING`;
const latest = `
  SELECT operation.item_key, operation.payload
  FROM desk_operations AS operation
  JOIN (
    SELECT max(seq) AS seq FROM desk_operations WHERE owner = ? GROUP BY item_key
  ) AS newest ON newest.seq = operation.seq
  WHERE operation.payload IS NOT NULL
  ORDER BY operation.seq`;
const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: noStore });

async function state(request: Request, env: Env, url: URL) {
  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) return json({ error: 'Sign-in required' }, 401);
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin
        || !request.headers.get('Content-Type')?.startsWith('application/json')) {
      return json({ error: 'Invalid request origin or content type' }, 403);
    }
    if (Number(request.headers.get('Content-Length')) > 65_536) return json({ error: 'Request too large' }, 413);
    const raw = await request.text();
    if (raw.length > 65_536) return json({ error: 'Request too large' }, 413);
    let body: { owner?: unknown; operations?: unknown };
    try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400); }
    if (!body || typeof body !== 'object') return json({ error: 'Invalid request' }, 400);
    if (body.owner !== owner) return json({ error: 'Account changed' }, 409);
    if (!Array.isArray(body.operations) || body.operations.length > 50 || !body.operations.every(validOperation)) {
      return json({ error: 'Invalid changes' }, 400);
    }
    if (body.operations.length) {
      await env.DB.batch(body.operations.flatMap(({ id, key, value }: Operation) => {
        if (value && isPriceAlert(value) && value.firedAt) {
          return [env.DB.prepare(liveAlertFire).bind(owner, id, key, JSON.stringify(value), owner, key)];
        }
        const operation = env.DB.prepare(insert).bind(owner, id, key, value === null ? null : JSON.stringify(value), Date.now());
        return value === null && key.startsWith('alert:')
          ? [operation, env.DB.prepare('DELETE FROM desk_alert_checkpoints WHERE owner = ? AND item_key = ?').bind(owner, key)]
          : [operation];
      }));
    }
  }
  const rows = await env.DB.prepare(latest).bind(owner).all<{ item_key: string; payload: string }>();
  const items = Object.fromEntries(rows.results.map(({ item_key, payload }) => [item_key, JSON.parse(payload) as StateValue]));
  return json({ owner, items });
}

const drawingHistory = `
  SELECT event.seq, event.item_key, event.recorded_at, event.payload IS NULL AS deleted,
    COALESCE(event.payload, (
      SELECT prior.payload FROM desk_operations AS prior
      WHERE prior.owner = event.owner AND prior.item_key = event.item_key
        AND prior.seq < event.seq AND prior.payload IS NOT NULL ORDER BY prior.seq DESC LIMIT 1
    )) AS drawing,
    (SELECT prop.payload FROM desk_operations AS prop WHERE prop.owner = event.owner
      AND prop.item_key = 'drawing-style:' || substr(event.item_key, instr(event.item_key, ':') + 1)
      AND prop.seq < event.seq ORDER BY prop.seq DESC LIMIT 1) AS style,
    EXISTS (SELECT 1 FROM desk_operations AS prior WHERE prior.owner = event.owner AND prior.item_key = event.item_key
      AND prior.seq < event.seq AND prior.payload IS NOT NULL) AS earlier
  FROM desk_operations AS event
  WHERE event.owner = ? AND event.seq < ?
    AND (event.item_key GLOB 'drawing:*' OR event.item_key GLOB 'drawing-v2:*')
  ORDER BY event.seq DESC LIMIT 31`;

async function history(request: Request, env: Env, url: URL) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) return json({ error: 'Sign-in required' }, 401);
  const before = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(before) || before < 1) return json({ error: 'Invalid cursor' }, 400);
  const { results } = await env.DB.prepare(drawingHistory).bind(owner, before).all<{
    seq: number; item_key: string; recorded_at: number | null; deleted: number;
    drawing: string | null; style: string | null; earlier: number;
  }>();
  const entries = results.slice(0, 30).flatMap((row) => {
    if (!row.drawing) return [];
    const drawing = JSON.parse(row.drawing) as StateValue;
    if (!isDrawing(drawing)) return [];
    const [, symbol, interval] = row.item_key.split(':');
    const style = row.style && JSON.parse(row.style) as StateValue;
    return [{ seq: row.seq, symbol, interval, recordedAt: row.recorded_at,
      action: row.deleted ? 'deleted' : row.earlier ? 'edited' : 'created',
      drawing, style: style && isDrawingStyle(style) ? style : undefined }];
  });
  return json({ owner, entries, before: results.length > 30 ? results[29].seq : null });
}

const alertTool = {
  name: 'check_price_alerts',
  description: 'Use plan:true to read the exact Binance Spot 1-minute ranges due for the signed-in owner. If cloud requests cannot reach Binance directly, obtain those ranges from the Binance Spot kline connector, then submit one symbol at a time as market_data. Each bar contains the five numeric values openTime, open, high, low, close. The to timestamp is exclusive. Use dry_run with the plan sample to verify without changing rules.',
  inputSchema: {
    type: 'object', additionalProperties: false, properties: {
      dry_run: { type: 'boolean' }, plan: { type: 'boolean' },
      market_data: {
        type: 'object', additionalProperties: false, required: ['symbol', 'from', 'to', 'bars'],
        properties: {
          symbol: { type: 'string' }, from: { type: 'number' }, to: { type: 'number' },
          bars: { type: 'array', maxItems: 1440, items: { type: 'array', minItems: 5, maxItems: 5, items: { type: 'number' } } },
        },
      },
    },
  },
};
const mcpVersion = '2026-07-28';
const alertBodyLimit = 180_000;
interface AlertRequest { dry_run?: boolean; plan?: boolean; market_data?: AlertMarketData }

async function runAlertRequest(db: Database, owner: string, args?: AlertRequest) {
  if (args?.plan === true) return priceAlertPlan(db, owner);
  return checkPriceAlerts(db, owner, args?.dry_run === true, args?.market_data);
}

async function alertMcp(request: Request, env: Env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const origin = request.headers.get('Origin');
  if (!request.headers.get('Content-Type')?.startsWith('application/json')
    || (origin && origin !== new URL(request.url).origin)) return json({ error: 'Invalid MCP request' }, 403);
  if (Number(request.headers.get('Content-Length')) > alertBodyLimit) return json({ error: 'Request too large' }, 413);
  const raw = await request.text();
  if (raw.length > alertBodyLimit) return json({ error: 'Request too large' }, 413);
  let message: { id?: string | number; method?: string; params?: { name?: string; arguments?: AlertRequest } };
  try { message = JSON.parse(raw); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (!message || typeof message.method !== 'string') {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  }
  const result = (value: unknown) => json({ jsonrpc: '2.0', id: message.id ?? null, result: value });
  if (message.method === 'server/discover') return result({ supportedVersions: [mcpVersion], capabilities: { tools: {} } });
  if (message.method === 'initialize') return result({ protocolVersion: mcpVersion, capabilities: { tools: {} }, serverInfo: { name: 'Candle Desk', version: '1.0' } });
  if (message.method === 'notifications/initialized') return new Response(null, { status: 204 });
  if (message.method === 'tools/list') return result({ tools: [alertTool] });
  if (message.method !== 'tools/call' || message.params?.name !== alertTool.name) {
    return json({ jsonrpc: '2.0', id: message.id ?? null, error: { code: -32601, message: 'Method not found' } });
  }
  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) return result({ isError: true, content: [{ type: 'text', text: 'A signed-in Candle Desk identity is required.' }] });
  // The hourly alert task also keeps the market cap series sampled when nobody has the app open.
  await captureMarketCap(env.DB).catch(() => undefined);
  try {
    const scan = await runAlertRequest(env.DB, owner, message.params.arguments);
    return result({ structuredContent: scan, content: [{ type: 'text', text: JSON.stringify(scan) }] });
  } catch {
    return result({ isError: true, content: [{ type: 'text', text: 'Candle Desk or Binance is temporarily unavailable.' }] });
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ready' && request.method === 'GET') {
      try {
        await Promise.all([
          env.DB.prepare('SELECT seq FROM desk_operations LIMIT 0').all(),
          env.DB.prepare('SELECT next_minute FROM desk_alert_checkpoints LIMIT 0').all(),
          env.DB.prepare('SELECT recorded_at FROM desk_operations LIMIT 0').all(),
          env.DB.prepare('SELECT observed_at FROM market_cap_samples LIMIT 0').all(),
        ]);
        return json({ ready: true });
      } catch {
        return json({ ready: false }, 503);
      }
    }
    if (url.pathname === '/mcp') return alertMcp(request, env);
    if (url.pathname === '/api/account' && request.method === 'GET') {
      const owner = request.headers.get('oai-authenticated-user-id');
      return owner ? json({ owner, email: request.headers.get('oai-authenticated-user-email') }) : json({ error: 'Sign-in required' }, 401);
    }
    if (url.pathname === '/api/drawing-history') {
      try { return await history(request, env, url); }
      catch { return json({ error: 'Drawing history temporarily unavailable' }, 503); }
    }
    if (url.pathname === '/api/alerts/check') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const owner = request.headers.get('oai-authenticated-user-id');
      if (!owner) return json({ error: 'Sign-in required' }, 401);
      if (request.headers.get('Origin') !== url.origin) return json({ error: 'Invalid request origin' }, 403);
      if (Number(request.headers.get('Content-Length')) > alertBodyLimit) return json({ error: 'Request too large' }, 413);
      const body = await request.text();
      if (body.length > alertBodyLimit) return json({ error: 'Request too large' }, 413);
      let args: AlertRequest | undefined;
      try { args = body ? JSON.parse(body) : undefined; }
      catch { return json({ error: 'Invalid alert request' }, 400); }
      try { return json(await runAlertRequest(env.DB, owner, args)); }
      catch { return json({ error: 'Alert check temporarily unavailable' }, 503); }
    }
    if (url.pathname === '/api/market-cap') {
      if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      if (!request.headers.get('oai-authenticated-user-id')) return json({ error: 'Sign-in required' }, 401);
      if (request.method === 'POST') {
        if (request.headers.get('Origin') !== url.origin
            || !request.headers.get('Content-Type')?.startsWith('application/json')) {
          return json({ error: 'Invalid request origin or content type' }, 403);
        }
        if (Number(request.headers.get('Content-Length')) > 32_768) return json({ error: 'Request too large' }, 413);
        const raw = await request.text();
        if (raw.length > 32_768) return json({ error: 'Request too large' }, 413);
        let body: unknown;
        try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400); }
        try {
          const stored = await storeSubmittedSample(env.DB, body);
          return json({ source: 'CoinGecko', stored, captured: stored === 'stored', limit: pageSize, ...await marketCapPage(env.DB) });
        } catch {
          return json({ error: 'Market cap temporarily unavailable' }, 503);
        }
      }
      const beforeParam = url.searchParams.get('before');
      const before = beforeParam === null ? undefined : Number(beforeParam);
      if (before !== undefined && (!Number.isSafeInteger(before) || before <= 0)) return json({ error: 'Invalid range' }, 400);
      try {
        const captured = before === undefined ? await captureMarketCap(env.DB).catch(() => false) : false;
        return json({ source: 'CoinGecko', captured, limit: pageSize, ...await marketCapPage(env.DB, before) });
      } catch {
        return json({ error: 'Market cap temporarily unavailable' }, 503);
      }
    }
    if (url.pathname === '/api/state') {
      try { return await state(request, env, url); }
      catch { return json({ error: 'Sync temporarily unavailable' }, 503); }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    const asset = Object.hasOwn(assets, url.pathname) ? assets[url.pathname] : undefined;
    if (!asset) return new Response('Not found', { status: 404 });
    const identity = url.pathname === '/' ? request.headers.get('oai-authenticated-user-id') : null;
    const body = request.method === 'HEAD' ? null : identity
      ? asset.body.replace('<meta name="candle-account" content="">', `<meta name="candle-account" content="${encodeURIComponent(identity)}">`)
      : asset.binary ? Uint8Array.from(atob(asset.body), (byte) => byte.charCodeAt(0)) : asset.body;
    return new Response(body, {
      headers: {
        ...noStore,
        'Content-Type': asset.mime,
        'Cache-Control': url.pathname.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      },
    });
  },
};
