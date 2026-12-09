import { marketCapSourceUrl, parseGlobal, type MarketCapRow } from '../src/market-cap';
import type { Database } from './alert-monitor';

/** CoinGecko refreshes `/global` every few minutes. Ten minutes keeps calls light and bars useful. */
export const sampleGapSeconds = 600;
export const pageSize = 5_000;
const insert = `INSERT INTO market_cap_samples (observed_at, total_usd, btc_share, eth_share)
  VALUES (?, ?, ?, ?) ON CONFLICT (observed_at) DO NOTHING`;

export async function latestSampleTime(db: Database) {
  const { results } = await db.prepare('SELECT max(observed_at) AS time FROM market_cap_samples').all<{ time: number | null }>();
  return results[0]?.time ?? 0;
}

/** Stores one fresh CoinGecko observation when the newest stored one is older than ten minutes. */
export async function captureMarketCap(db: Database, now = Date.now()) {
  const last = await latestSampleTime(db);
  if (now / 1_000 - last < sampleGapSeconds) return false;
  const response = await fetch(marketCapSourceUrl, {
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
  const sample = parseGlobal(await response.json());
  if (!sample) throw new Error('Invalid CoinGecko global data');
  if (sample.time <= last) return false;
  await db.batch([db.prepare(insert).bind(sample.time, sample.total, sample.btc, sample.eth)]);
  return true;
}

/** A browser-submitted `/global` body must be this fresh. */
export const submitWindowSeconds = 1_200;
const maximumJump = 0.25;
export type SubmitResult = 'stored' | 'invalid' | 'stale' | 'recent' | 'implausible';

/**
 * Fallback for when the Site cannot reach CoinGecko itself: a signed-in browser fetches `/global` and
 * submits the body. It is stored only if it is current, ten minutes after the last sample, and within
 * 25% of a sample from the past week.
 */
export async function storeSubmittedSample(db: Database, body: unknown, now = Date.now()): Promise<SubmitResult> {
  const sample = parseGlobal(body);
  if (!sample) return 'invalid';
  const seconds = now / 1_000;
  if (Math.abs(seconds - sample.time) > submitWindowSeconds) return 'stale';
  const { results } = await db.prepare(
    'SELECT observed_at AS time, total_usd AS total FROM market_cap_samples ORDER BY observed_at DESC LIMIT 1',
  ).all<{ time: number; total: number }>();
  const last = results[0];
  if (last && sample.time - last.time < sampleGapSeconds) return 'recent';
  if (last && seconds - last.time < 7 * 86_400 && Math.abs(sample.total / last.total - 1) > maximumJump) return 'implausible';
  await db.batch([db.prepare(insert).bind(sample.time, sample.total, sample.btc, sample.eth)]);
  return 'stored';
}

/** The newest samples before `before`, oldest first. */
export async function marketCapPage(db: Database, before = Number.MAX_SAFE_INTEGER, limit = pageSize) {
  const { results } = await db.prepare(`
    SELECT observed_at AS time, total_usd AS total, btc_share AS btc, eth_share AS eth
    FROM market_cap_samples WHERE observed_at < ? ORDER BY observed_at DESC LIMIT ?`)
    .bind(before, limit).all<{ time: number; total: number; btc: number; eth: number }>();
  const rows: MarketCapRow[] = results.reverse().map(({ time, total, btc, eth }) => [time, total, btc, eth]);
  return { samples: rows, end: rows.length < limit };
}
