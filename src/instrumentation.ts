/**
 * Local development worker: when running on the embedded database (no DATABASE_URL),
 * process background jobs inside the server process every 20 seconds, so follow-ups
 * run without any external scheduler and without a browser tab open.
 * In production, Vercel Cron calls /api/cron/tick instead (see vercel.json).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const enabled = process.env.INPROCESS_WORKER === "true" || (!process.env.DATABASE_URL && process.env.INPROCESS_WORKER !== "false");
  if (!enabled || process.env.NEXT_PHASE === "phase-production-build") return;
  const g = globalThis as typeof globalThis & { __lrWorker?: NodeJS.Timeout };
  if (g.__lrWorker) return;
  const { tick } = await import("./lib/agent/engine");
  let running = false;
  g.__lrWorker = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const r = await tick({ limit: 10 });
      if (r.claimed) console.log(`[worker] processed ${r.claimed} job(s): ${r.succeeded} ok, ${r.failed} failed, ${r.retried} retrying`);
    } catch (e) {
      console.error("[worker] tick failed", e);
    } finally {
      running = false;
    }
  }, 20_000);
  console.log("[worker] in-process background worker started (every 20s)");
}
