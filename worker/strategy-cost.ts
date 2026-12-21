import { parseStrategyLedger, strategyLedgerUrl, type StrategyCostRow } from '../src/strategy-costs';

const memoFor = 15 * 60_000;
const failureBackoff = 60_000;
let memo: { at: number; rows: StrategyCostRow[] } | undefined;
let failedAt = 0;
let pending: Promise<StrategyCostRow[]> | undefined;

async function ledgerRows(now: number) {
  if (memo && now - memo.at < memoFor) return memo.rows;
  // After a failure, answer from the last good copy (or fail) instead of calling strategy.com again at once.
  if (now - failedAt < failureBackoff) {
    if (memo) return memo.rows;
    throw new Error('Strategy ledger recently failed');
  }
  pending ??= (async () => {
    try {
      const response = await fetch(strategyLedgerUrl, {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error(`Strategy ledger ${response.status}`);
      const rows = parseStrategyLedger(await response.json());
      memo = { at: Date.now(), rows };
      return rows;
    } catch (error) {
      failedAt = Date.now();
      if (memo) return memo.rows;
      throw error;
    } finally {
      pending = undefined;
    }
  })();
  return pending;
}

/** Test hook: forget the cached ledger. */
export function resetStrategyCostMemo() {
  memo = undefined;
  failedAt = 0;
  pending = undefined;
}

// strategy.com's ledger sends no CORS header, so the page reads it through this route.
// The answer is the same for everyone: a CDN may keep it for an hour. Query strings are refused so
// they cannot be used to skip that cache, and the instance memo limits calls to strategy.com.
export async function strategyCostResponse(request: Request) {
  const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET' } });
  if (new URL(request.url).search) return Response.json({ error: 'No query parameters' }, { status: 400, headers: noStore });
  try {
    const rows = await ledgerRows(Date.now());
    return Response.json({ source: 'strategy.com ledger (8-K filings)', rows }, {
      headers: {
        'Cache-Control': 'public, max-age=900, s-maxage=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json({ error: 'Strategy ledger temporarily unavailable' }, { status: 503, headers: noStore });
  }
}
