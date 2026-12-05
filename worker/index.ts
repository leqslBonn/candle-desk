import assets from 'virtual:candle-assets';
import { isPriceAlert, validOperation, type Operation, type StateValue } from '../src/state-schema';
import { checkPriceAlerts, type Database } from './alert-monitor';
interface Env { DB: Database }

const insert = `
  INSERT INTO desk_operations (owner, op_id, item_key, payload)
  VALUES (?, ?, ?, ?) ON CONFLICT (owner, op_id) DO NOTHING`;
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
        const operation = env.DB.prepare(insert).bind(owner, id, key, value === null ? null : JSON.stringify(value));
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

const alertTool = {
  name: 'check_price_alerts',
  description: 'Check opted-in Binance price alerts for the signed-in Candle Desk owner against completed 1-minute bars. Returns only newly confirmed crossings. Use dry_run to verify market access without changing any rules.',
  inputSchema: { type: 'object', properties: { dry_run: { type: 'boolean' } }, additionalProperties: false },
};
const mcpVersion = '2026-07-28';

async function alertMcp(request: Request, env: Env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const origin = request.headers.get('Origin');
  if (!request.headers.get('Content-Type')?.startsWith('application/json')
    || (origin && origin !== new URL(request.url).origin)) return json({ error: 'Invalid MCP request' }, 403);
  const raw = await request.text();
  if (raw.length > 16_384) return json({ error: 'Request too large' }, 413);
  let message: { id?: string | number; method?: string; params?: { name?: string; arguments?: { dry_run?: boolean } } };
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
  try {
    const scan = await checkPriceAlerts(env.DB, owner, message.params.arguments?.dry_run === true);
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
        ]);
        return json({ ready: true });
      } catch {
        return json({ ready: false }, 503);
      }
    }
    if (url.pathname === '/mcp') return alertMcp(request, env);
    if (url.pathname === '/api/alerts/check') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const owner = request.headers.get('oai-authenticated-user-id');
      if (!owner) return json({ error: 'Sign-in required' }, 401);
      if (request.headers.get('Origin') !== url.origin) return json({ error: 'Invalid request origin' }, 403);
      try { return json(await checkPriceAlerts(env.DB, owner)); }
      catch { return json({ error: 'Alert check temporarily unavailable' }, 503); }
    }
    if (url.pathname === '/api/state') {
      try { return await state(request, env, url); }
      catch { return json({ error: 'Sync temporarily unavailable' }, 503); }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    const asset = Object.hasOwn(assets, url.pathname) ? assets[url.pathname] : undefined;
    if (!asset) return new Response('Not found', { status: 404 });
    const body = request.method === 'HEAD' ? null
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
