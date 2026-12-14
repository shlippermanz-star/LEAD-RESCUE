import type { Db } from "../db/client";
import { asService } from "../db/client";
import type { Job, JobType } from "../types";
import { logEvent } from "../data/repo";

export async function enqueue(
  db: Db,
  j: { businessId: string; leadId?: string | null; type: JobType; key: string; runAt?: Date; payload?: Record<string, unknown>; maxAttempts?: number },
): Promise<string | null> {
  // Duplicate prevention: the idempotency key is UNIQUE, so re-enqueueing is a no-op.
  const rows = await db.query<{ id: string }>(
    `insert into jobs(business_id, lead_id, type, payload, run_at, idempotency_key, max_attempts)
     values ($1,$2,$3,$4,$5,$6,$7) on conflict (idempotency_key) do nothing returning id`,
    [j.businessId, j.leadId ?? null, j.type, JSON.stringify(j.payload ?? {}), j.runAt ?? new Date(), j.key, j.maxAttempts ?? 3],
  );
  return rows[0]?.id ?? null;
}

export async function cancelJobs(db: Db, leadId: string, types: JobType[]): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update jobs set status = 'cancelled', finished_at = now(), last_error = 'cancelled: superseded'
     where lead_id = $1 and status = 'queued' and type = any($2::text[]) returning id`,
    [leadId, types],
  );
  return rows.length;
}

export type JobHandler = (job: Job) => Promise<void>;

export interface RunResult {
  claimed: number;
  succeeded: number;
  failed: number;
  retried: number;
  recovered: number;
}

const STALE_MINUTES = 10;

/**
 * Claims due jobs atomically and runs them. Safe to call concurrently from several
 * workers/cron invocations (FOR UPDATE SKIP LOCKED + status transitions).
 * Jobs belonging to paused/emergency-stopped businesses stay queued.
 */
export async function runDueJobs(handlers: Partial<Record<JobType, JobHandler>>, opts: { limit?: number; businessId?: string } = {}): Promise<RunResult> {
  const result: RunResult = { claimed: 0, succeeded: 0, failed: 0, retried: 0, recovered: 0 };
  const claimed = await asService(async (db) => {
    // A worker died mid-job (timeout/crash). Give it another go, unless it has used all its attempts:
    // otherwise a job that always kills its worker would loop forever.
    const dead = await db.query<Job>(
      `update jobs set status = 'failed', locked_at = null, finished_at = now(), last_error = 'worker timed out on every attempt'
       where status = 'running' and locked_at < now() - interval '${STALE_MINUTES} minutes' and attempts >= max_attempts returning *`,
    );
    for (const j of dead) {
      await logEvent(db, {
        business_id: j.business_id,
        lead_id: j.lead_id,
        type: "job.failed",
        status: "error",
        title: `Background task failed after ${j.attempts} attempts`,
        detail: { jobType: j.type, error: "worker timed out on every attempt" },
      });
    }
    const rec = await db.query(
      `update jobs set status = 'queued', locked_at = null, last_error = 'recovered after worker timeout'
       where status = 'running' and locked_at < now() - interval '${STALE_MINUTES} minutes' returning id`,
    );
    result.recovered = rec.length;
    result.failed += dead.length;
    return db.query<Job>(
      `update jobs set status = 'running', locked_at = now(), attempts = attempts + 1
       where id in (
         select j.id from jobs j
         join agent_settings s on s.business_id = j.business_id
         where j.status = 'queued' and j.run_at <= now()
           and s.agent_paused = false and s.emergency_stop = false
           ${opts.businessId ? "and j.business_id = $2" : ""}
         order by j.run_at asc
         limit $1
         for update of j skip locked
       ) returning *`,
      opts.businessId ? [opts.limit ?? 20, opts.businessId] : [opts.limit ?? 20],
    );
  });
  result.claimed = claimed.length;

  for (const job of claimed) {
    const started = Date.now();
    try {
      const h = handlers[job.type];
      if (!h) throw new Error(`no handler for job type ${job.type}`);
      await h(job);
      await asService(async (db) => {
        await db.query(`update jobs set status = 'succeeded', finished_at = now(), last_error = null where id = $1`, [job.id]);
        await db.query(`insert into job_runs(job_id, business_id, attempt, ok, duration_ms) values ($1,$2,$3,true,$4)`, [job.id, job.business_id, job.attempts, Date.now() - started]);
      });
      result.succeeded++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const final = job.attempts >= job.max_attempts;
      await asService(async (db) => {
        await db.query(`insert into job_runs(job_id, business_id, attempt, ok, error, duration_ms) values ($1,$2,$3,false,$4,$5)`, [job.id, job.business_id, job.attempts, msg.slice(0, 2000), Date.now() - started]);
        if (final) {
          await db.query(`update jobs set status = 'failed', finished_at = now(), last_error = $2 where id = $1`, [job.id, msg.slice(0, 2000)]);
          await logEvent(db, {
            business_id: job.business_id,
            lead_id: job.lead_id,
            type: "job.failed",
            status: "error",
            title: `Background task failed after ${job.attempts} attempts`,
            detail: { jobType: job.type, error: msg.slice(0, 500) },
          });
        } else {
          // exponential backoff: 1, 4, 16 minutes...
          const delayMin = Math.pow(4, job.attempts - 1);
          await db.query(`update jobs set status = 'queued', locked_at = null, last_error = $2, run_at = now() + ($3 || ' minutes')::interval where id = $1`, [job.id, msg.slice(0, 2000), String(delayMin)]);
        }
      });
      if (final) result.failed++;
      else result.retried++;
    }
  }
  return result;
}
