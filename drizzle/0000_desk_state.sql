CREATE TABLE desk_operations (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL,
  op_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  payload TEXT,
  UNIQUE (owner, op_id)
);
--> statement-breakpoint
CREATE INDEX desk_operations_item ON desk_operations (owner, item_key, seq DESC);
