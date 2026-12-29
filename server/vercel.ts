import { Auth, type AuthConfig } from '@auth/core';
import { getToken } from '@auth/core/jwt';
import Google from '@auth/core/providers/google';
import { postgresDatabase } from './postgres';
import { ensureSecuritySchema } from './security-schema';
import type { Database } from '../worker/alert-monitor';
import { handleDeskApi } from '../worker/api';
import { strategyCostResponse } from '../worker/strategy-cost';
import { thaiStockResponse } from '../worker/thai-stock';

const apiPaths = new Set(['/api/account', '/api/state', '/api/drawing-history', '/api/alerts/check', '/api/market-cap', '/api/ready']);
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
let database: Database | undefined;
let schemaReady: Promise<void> | undefined;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}

function authConfig(secure: boolean): AuthConfig | undefined {
  const { AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!AUTH_SECRET || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return;
  return {
    basePath: '/api/auth',
    secret: AUTH_SECRET,
    trustHost: true,
    useSecureCookies: secure,
    providers: [Google({ clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET })],
    session: { strategy: 'jwt' },
    callbacks: {
      jwt({ token, account }) {
        if (account?.provider === 'google') token.sub = `google:${account.providerAccountId}`;
        return token;
      },
    },
  };
}

export default {
  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/candle') {
      const path = url.searchParams.get('deskPath');
      if (!path || !/^[a-z-]+(?:\/[a-z-]+)*$/.test(path)) return json({ error: 'Not found' }, 404);
      url.pathname = `/api/${path}`;
      url.searchParams.delete('deskPath');
    }
    const secure = url.protocol === 'https:';
    const auth = authConfig(secure);
    const restored = new Request(url, request);
    restored.headers.delete('oai-authenticated-user-id');
    restored.headers.delete('oai-authenticated-user-email');

    if (url.pathname.startsWith('/api/auth/')) {
      return auth ? Auth(restored, auth) : json({ error: 'Google sign-in is not configured' }, 503);
    }
    // Public market data that needs neither an account nor the database.
    if (url.pathname === '/api/strategy-cost') return strategyCostResponse(restored);
    if (url.pathname === '/api/thai-stock') return thaiStockResponse(restored);
    if (!apiPaths.has(url.pathname)) return json({ error: 'Not found' }, 404);

    // Readiness and shared market-cap history need no account.
    if (url.pathname !== '/api/ready' && url.pathname !== '/api/market-cap') {
      const token = auth ? await getToken({ req: restored, secret: auth.secret!, secureCookie: secure }) : null;
      const owner = token?.sub;
      if (!owner?.startsWith('google:')) return json({ error: 'Sign-in required' }, 401);
      const email = typeof token?.email === 'string' ? token.email : null;
      if (url.pathname === '/api/account' && request.method === 'GET') return json({ owner, email });
      restored.headers.set('oai-authenticated-user-id', owner);
    }

    const connection = process.env.DATABASE_URL;
    if (!connection) return json({ error: 'Cloud storage is not configured' }, 503);
    database ??= postgresDatabase(connection);
    try {
      await (schemaReady ??= ensureSecuritySchema(database).catch((error) => {
        schemaReady = undefined;
        throw error;
      }));
    } catch (error) {
      console.error('Candle Wolf schema initialization failed', error instanceof Error ? error.name : 'UnknownError');
      return json({ error: 'Cloud storage is temporarily unavailable' }, 503);
    }
    return await handleDeskApi(restored, { DB: database, coinGeckoKey: process.env.COINGECKO_DEMO_API_KEY })
      ?? json({ error: 'Not found' }, 404);
  },
};
