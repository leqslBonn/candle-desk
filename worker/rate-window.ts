import type { Database } from './alert-monitor';

const consume = `
  INSERT INTO desk_rate_windows (bucket_key, window_start, used)
  VALUES (?, ?, 1)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = excluded.window_start,
    used = CASE WHEN desk_rate_windows.window_start = excluded.window_start
      THEN desk_rate_windows.used + 1 ELSE 1 END
  WHERE desk_rate_windows.window_start < excluded.window_start
    OR (desk_rate_windows.window_start = excluded.window_start AND desk_rate_windows.used < ?)
  RETURNING used`;

/** Atomically charges a request and returns the wait in seconds if the window is full. */
export async function chargeWindow(db: Database, key: string, limit: number, windowMs: number, now = Date.now()) {
  const start = Math.floor(now / windowMs) * windowMs;
  const { results } = await db.prepare(consume).bind(key, start, limit).all<{ used: number }>();
  return results.length ? 0 : Math.ceil((start + windowMs - now) / 1_000);
}
