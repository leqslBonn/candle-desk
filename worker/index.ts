import assets from 'virtual:candle-assets';
import { handleDeskApi } from './api';
import type { Database } from './alert-monitor';

interface Env { DB: Database }
const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export default {
  async fetch(request: Request, env: Env) {
    const api = await handleDeskApi(request, env);
    if (api) return api;
    const url = new URL(request.url);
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
