import { NextResponse } from "next/server";
import { tick } from "@/lib/agent/engine";
import { safeEqual } from "@/lib/security";
import { housekeeping } from "@/lib/jobs/housekeeping";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * The background worker entry point. Vercel Cron calls this every few minutes with
 * `Authorization: Bearer $CRON_SECRET`. Any scheduler (GitHub Actions, cron-job.org, Supabase pg_cron + pg_net)
 * can call it the same way. Safe to call concurrently: jobs are claimed atomically.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  if (!safeEqual(req.headers.get("authorization"), `Bearer ${secret}`)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const result = await tick({ limit: 25 });
  const cleaned = (await rateLimit("housekeeping", 1, 3600)) ? await housekeeping().catch((e) => ({ error: String(e) })) : null;
  return NextResponse.json({ ok: true, ...result, cleaned, ms: Date.now() - started });
}
