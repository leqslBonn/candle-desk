import type { Database } from '../worker/alert-monitor';

export async function ensureSecuritySchema(db: Database) {
  await db.batch([
    // Multiple Vercel instances may initialize the same database concurrently.
    db.prepare('SELECT pg_advisory_xact_lock(66328147)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS desk_rate_windows (
      bucket_key text PRIMARY KEY,
      window_start bigint NOT NULL,
      used integer NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS market_cap_verified_samples (
      observed_at bigint PRIMARY KEY,
      total_usd double precision NOT NULL,
      btc_share double precision NOT NULL,
      eth_share double precision NOT NULL
    )`),
  ]);
}
