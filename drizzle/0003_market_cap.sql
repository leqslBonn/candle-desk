CREATE TABLE market_cap_samples (
  observed_at INTEGER PRIMARY KEY,
  total_usd REAL NOT NULL,
  btc_share REAL NOT NULL,
  eth_share REAL NOT NULL
);
