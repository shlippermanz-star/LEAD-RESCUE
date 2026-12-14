import "server-only";
import { asService } from "../db/client";
import { DEMO_EMAIL_DOMAIN } from "../demo/seed";

/**
 * Keeps the database small and private: removes expired demo sandboxes and old operational records.
 * Business data (leads, messages, appointments, audit logs) is never touched here.
 * Safe to run any time; the cron route runs it at most once an hour.
 */
export async function housekeeping(): Promise<Record<string, number>> {
  return asService(async (db) => {
    const del = async (sql: string, params: unknown[] = []) => (await db.query(`with d as (${sql} returning 1) select count(*)::int as n from d`, params))[0] as { n: number };
    return {
      demoUsers: (await del(`delete from auth.users where email like $1 and created_at < now() - interval '24 hours'`, [`demo+%@${DEMO_EMAIL_DOMAIN}`])).n,
      rateLimits: (await del(`delete from rate_limits where window_start < now() - interval '2 days'`)).n,
      jobRuns: (await del(`delete from job_runs where created_at < now() - interval '90 days'`)).n,
      finishedJobs: (await del(`delete from jobs where status in ('succeeded','cancelled') and coalesce(finished_at, created_at) < now() - interval '90 days'`)).n,
      webhooks: (await del(`delete from processed_webhooks where created_at < now() - interval '60 days'`)).n,
      invitations: (await del(`delete from invitations where (accepted_at is not null or revoked_at is not null or expires_at < now()) and created_at < now() - interval '30 days'`)).n,
    };
  });
}
