import { marketCapSourceUrl, parseGlobal, type MarketCapRow } from '../src/market-cap';
import type { Database } from './alert-monitor';
import { chargeWindow } from './rate-window';

/** CoinGecko refreshes `/global` every few minutes. Ten minutes keeps calls light and bars useful. */
export const sampleGapSeconds = 600;
export const pageSize = 5_000;
// The legacy table mixed server and browser submissions without provenance.
const insert = `INSERT INTO market_cap_verified_samples (observed_at, total_usd, btc_share, eth_share)
  VALUES (?, ?, ?, ?) ON CONFLICT (observed_at) DO NOTHING`;

export async function latestSampleTime(db: Database) {
  const { results } = await db.prepare('SELECT max(observed_at) AS time FROM market_cap_verified_samples').all<{ time: number | null }>();
  return results[0]?.time ?? 0;
}

/** Stores one fresh CoinGecko observation when the newest stored one is older than ten minutes. */
export async function captureMarketCap(db: Database, demoKey?: string, now = Date.now()) {
  const last = await latestSampleTime(db);
  if (now / 1_000 - last < sampleGapSeconds) return false;
  if (await chargeWindow(db, 'market-cap:refresh', 1, 120_000, now)) return false;
  const response = await fetch(marketCapSourceUrl, {
    headers: { Accept: 'application/json', ...(demoKey ? { 'x-cg-demo-api-key': demoKey } : {}) },
    redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
  const sample = parseGlobal(await response.json());
  if (!sample) throw new Error('Invalid CoinGecko global data');
  if (sample.time <= last || sample.time > now / 1_000 + 60 || sample.time < now / 1_000 - 3_600) return false;
  await db.batch([db.prepare(insert).bind(sample.time, sample.total, sample.btc, sample.eth)]);
  return true;
}

/** The newest samples before `before`, oldest first. */
export async function marketCapPage(db: Database, before = Number.MAX_SAFE_INTEGER, limit = pageSize) {
  const { results } = await db.prepare(`
    SELECT observed_at AS time, total_usd AS total, btc_share AS btc, eth_share AS eth
    FROM market_cap_verified_samples WHERE observed_at < ? ORDER BY observed_at DESC LIMIT ?`)
    .bind(before, limit).all<{ time: number; total: number; btc: number; eth: number }>();
  const rows: MarketCapRow[] = results.reverse().map(({ time, total, btc, eth }) => [time, total, btc, eth]);
  return { samples: rows, end: rows.length < limit };
}
