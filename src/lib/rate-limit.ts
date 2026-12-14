import { asService } from "./db/client";

/**
 * Fixed-window rate limiter stored in Postgres, so it works across serverless instances.
 * Returns true if the action is allowed.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return asService(async (db) => {
    const rows = await db.query<{ count: number }>(
      `insert into rate_limits(key, window_start, count) values ($1, now(), 1)
       on conflict (key) do update set
         count = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then 1 else rate_limits.count + 1 end,
         window_start = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then now() else rate_limits.window_start end
       returning count`,
      [key.slice(0, 200), String(windowSeconds)],
    );
    return rows[0].count <= limit;
  });
}
