import { Auth, type AuthConfig } from '@auth/core';
import { getToken } from '@auth/core/jwt';
import Google from '@auth/core/providers/google';
import { postgresDatabase } from './postgres';
import type { Database } from '../worker/alert-monitor';
import { handleDeskApi } from '../worker/api';

const apiPaths = new Set(['/api/account', '/api/state', '/api/drawing-history', '/api/alerts/check', '/api/market-cap', '/api/ready']);
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
let database: Database | undefined;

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
    if (!apiPaths.has(url.pathname)) return json({ error: 'Not found' }, 404);

    if (url.pathname !== '/api/ready') {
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
    return await handleDeskApi(restored, { DB: database }) ?? json({ error: 'Not found' }, 404);
  },
};
