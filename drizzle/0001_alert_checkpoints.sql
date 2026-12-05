CREATE TABLE desk_alert_checkpoints (
  owner TEXT NOT NULL,
  item_key TEXT NOT NULL,
  next_minute INTEGER NOT NULL,
  closing_price REAL NOT NULL,
  PRIMARY KEY (owner, item_key)
);
