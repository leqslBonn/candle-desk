import { parseStrategyLedger, strategyLedgerUrl } from '../src/strategy-costs';

// strategy.com's ledger sends no CORS header, so the page reads it through this route.
// The answer is the same for everyone: a CDN may keep it for an hour.
export async function strategyCostResponse(request: Request) {
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } });
  }
  try {
    const response = await fetch(strategyLedgerUrl, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`Strategy ledger ${response.status}`);
    const rows = parseStrategyLedger(await response.json());
    return Response.json({ source: 'strategy.com ledger (8-K filings)', rows }, {
      headers: {
        'Cache-Control': 'public, max-age=900, s-maxage=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json({ error: 'Strategy ledger temporarily unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }
}
