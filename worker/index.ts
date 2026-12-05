import assets from 'virtual:candle-assets';
import { validOperation, type Operation, type StateValue } from '../src/state-schema';

interface Statement {
  bind(...values: (string | null)[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
}
interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
interface Env { DB: Database }

const insert = `
  INSERT INTO desk_operations (owner, op_id, item_key, payload)
  VALUES (?, ?, ?, ?) ON CONFLICT (owner, op_id) DO NOTHING`;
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
      await env.DB.batch(body.operations.map(({ id, key, value }: Operation) => (
        env.DB.prepare(insert).bind(owner, id, key, value === null ? null : JSON.stringify(value))
      )));
    }
  }
  const rows = await env.DB.prepare(latest).bind(owner).all<{ item_key: string; payload: string }>();
  const items = Object.fromEntries(rows.results.map(({ item_key, payload }) => [item_key, JSON.parse(payload) as StateValue]));
  return json({ owner, items });
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ready' && request.method === 'GET') {
      try {
        await env.DB.prepare('SELECT seq FROM desk_operations LIMIT 0').all();
        return json({ ready: true });
      } catch {
        return json({ ready: false }, 503);
      }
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
