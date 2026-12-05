ALTER TABLE desk_operations ADD COLUMN recorded_at INTEGER;
--> statement-breakpoint
CREATE INDEX desk_operations_owner_history ON desk_operations (owner, seq DESC);
