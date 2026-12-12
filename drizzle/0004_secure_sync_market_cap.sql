CREATE TABLE IF NOT EXISTS desk_rate_windows (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  used INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS market_cap_verified_samples (
  observed_at INTEGER PRIMARY KEY,
  total_usd REAL NOT NULL,
  btc_share REAL NOT NULL,
  eth_share REAL NOT NULL
);
