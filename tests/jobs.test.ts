import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { enqueue, runDueJobs } from "@/lib/jobs/queue";
import type { Job } from "@/lib/types";
import { createBusiness, createUser, freshDb } from "./helpers";

let biz = "";
beforeAll(async () => {
  await freshDb();
  biz = (await createBusiness(await createUser("jobs@test.invalid"))).id;
});

const job = (id: string) => asService(async (db) => (await db.query<Job>(`select * from jobs where id = $1`, [id]))[0]);

describe("background job queue", () => {
  it("prevents duplicate jobs with idempotency keys", async () => {
    const a = await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "dup-1" }));
    const b = await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "dup-1" }));
    expect(a).toBeTruthy();
    expect(b).toBeNull();
    await asService((db) => db.query(`update jobs set status = 'cancelled' where id = $1`, [a]));
  });

  it("runs due jobs exactly once, even with concurrent workers", async () => {
    let runs = 0;
    const id = await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "once-1" }));
    const handlers = { send_message: async () => { runs++; } };
    await Promise.all([runDueJobs(handlers), runDueJobs(handlers), runDueJobs(handlers)]);
    expect(runs).toBe(1);
    expect((await job(id!)).status).toBe("succeeded");
  });

  it("does not run future jobs", async () => {
    let runs = 0;
    await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "future-1", runAt: new Date(Date.now() + 3600_000) }));
    await runDueJobs({ send_message: async () => { runs++; } });
    expect(runs).toBe(0);
  });

  it("retries failures with backoff, then marks failed and logs an error event", async () => {
    const id = (await asService((db) => enqueue(db, { businessId: biz, type: "process_reply", key: "fail-1", maxAttempts: 2 })))!;
    const handlers = { process_reply: async () => { throw new Error("boom"); } };
    await runDueJobs(handlers);
    let j = await job(id);
    expect(j.status).toBe("queued");
    expect(j.attempts).toBe(1);
    expect(new Date(j.run_at).getTime()).toBeGreaterThan(Date.now());
    await asService((db) => db.query(`update jobs set run_at = now() where id = $1`, [id]));
    await runDueJobs(handlers);
    j = await job(id);
    expect(j.status).toBe("failed");
    expect(j.last_error).toBe("boom");
    const runs = await asService((db) => db.query(`select * from job_runs where job_id = $1`, [id]));
    expect(runs).toHaveLength(2);
    const ev = await asService((db) => db.query(`select * from agent_events where type = 'job.failed' and business_id = $1`, [biz]));
    expect(ev.length).toBe(1);
  });

  it("recovers jobs stuck in 'running' after a worker crash", async () => {
    const id = (await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "stuck-1" })))!;
    await asService((db) => db.query(`update jobs set status = 'running', locked_at = now() - interval '30 minutes', attempts = 1 where id = $1`, [id]));
    const r = await runDueJobs({ send_message: async () => {} });
    expect(r.recovered).toBe(1);
    expect((await job(id)).status).toBe("succeeded");
  });

  it("a job that timed out on its final attempt is failed (visibly), not retried forever", async () => {
    const id = (await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "poison-1" })))!;
    await asService((db) => db.query(`update jobs set status = 'running', locked_at = now() - interval '30 minutes', attempts = max_attempts where id = $1`, [id]));
    let ran = 0;
    const r = await runDueJobs({ send_message: async () => { ran++; } });
    expect(ran).toBe(0);
    expect(r.failed).toBeGreaterThanOrEqual(1);
    const j = await job(id);
    expect(j.status).toBe("failed");
    expect(j.last_error).toMatch(/timed out/);
    const ev = await asService((db) => db.query(`select 1 from agent_events where type = 'job.failed' and detail->>'error' like '%timed out%' and business_id = $1`, [biz]));
    expect(ev).toHaveLength(1);
  });

  it("skips paused businesses", async () => {
    await asService((db) => db.query(`update agent_settings set agent_paused = true where business_id = $1`, [biz]));
    const id = (await asService((db) => enqueue(db, { businessId: biz, type: "send_message", key: "paused-1" })))!;
    await runDueJobs({ send_message: async () => {} });
    expect((await job(id)).status).toBe("queued");
    await asService((db) => db.query(`update agent_settings set agent_paused = false where business_id = $1`, [biz]));
    await runDueJobs({ send_message: async () => {} });
    expect((await job(id)).status).toBe("succeeded");
  });
});

describe("housekeeping", () => {
  it("removes old operational records and expired demo sandboxes, never business data", async () => {
    const { housekeeping } = await import("@/lib/jobs/housekeeping");
    const { DEMO_EMAIL_DOMAIN } = await import("@/lib/demo/seed");
    const demoUser = await createUser(`demo+old1@${DEMO_EMAIL_DOMAIN}`);
    const realUser = await createUser("keeper@test.invalid");
    const keepBiz = await createBusiness(realUser, { name: "Keeper Co (TEST)" });
    await asService(async (db) => {
      await db.query(`update auth.users set created_at = now() - interval '3 days' where id in ($1, $2)`, [demoUser, realUser]);
      await db.query(`insert into rate_limits(key, window_start, count) values ('old-key', now() - interval '5 days', 3)`);
      await db.query(`insert into processed_webhooks(id, source, created_at) values ('old-hook', 'stripe', now() - interval '90 days')`);
      await db.query(`insert into leads(business_id, name, email, inquiry, source, created_at) values ($1, 'Old Lead (TEST)', 'old@test.invalid', 'From long ago', 'website', now() - interval '400 days')`, [keepBiz.id]);
    });
    const r = await housekeeping();
    expect(r.demoUsers).toBeGreaterThanOrEqual(1);
    expect(r.rateLimits).toBeGreaterThanOrEqual(1);
    expect(r.webhooks).toBeGreaterThanOrEqual(1);
    const left = await asService(async (db) => ({
      demo: await db.query(`select 1 from auth.users where id = $1`, [demoUser]),
      real: await db.query(`select 1 from auth.users where id = $1`, [realUser]),
      lead: await db.query(`select 1 from leads where business_id = $1`, [keepBiz.id]),
    }));
    expect(left.demo).toHaveLength(0);
    expect(left.real).toHaveLength(1);
    expect(left.lead).toHaveLength(1);
  });
});
