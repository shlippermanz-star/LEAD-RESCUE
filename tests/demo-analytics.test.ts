import { beforeAll, describe, expect, it } from "vitest";
import { asService, asUser } from "@/lib/db/client";
import { createDemoWorkspace } from "@/lib/demo/seed";
import { getMetrics } from "@/lib/data/analytics";
import { createBusiness, createUser, freshDb } from "./helpers";

let demo: Awaited<ReturnType<typeof createDemoWorkspace>>;
beforeAll(async () => {
  await freshDb();
  demo = await createDemoWorkspace();
});

describe("demo workspace + analytics", () => {
  it("creates a labelled, isolated demo business with leads, conversations and appointments", async () => {
    const rows = await asUser(demo.userId, (db) => db.query<{ is_demo: boolean }>(`select is_demo from leads`));
    expect(rows.length).toBeGreaterThan(25);
    expect(rows.every((r) => r.is_demo)).toBe(true);
    const appts = await asUser(demo.userId, (db) => db.query(`select * from appointments`));
    expect(appts.length).toBeGreaterThan(3);
  });
  it("two demo visitors get separate sandboxes", async () => {
    const other = await createDemoWorkspace();
    const mine = await asUser(demo.userId, (db) => db.query<{ business_id: string }>(`select distinct business_id from leads`));
    expect(mine).toEqual([{ business_id: demo.businessId }]);
    expect(other.businessId).not.toBe(demo.businessId);
  });
  it("metrics are computed from the data", async () => {
    const m = await asUser(demo.userId, (db) => getMetrics(db, demo.businessId));
    const direct = await asService(async (db) => (await db.query<{ n: number; w: number }>(`select count(*)::int n, count(*) filter (where status='won')::int w from leads where business_id=$1`, [demo.businessId]))[0]);
    expect(m.totalLeads).toBe(direct.n);
    expect(m.won).toBe(direct.w);
    expect(m.conversionRate).toBeCloseTo(direct.w / direct.n);
    expect(m.confirmedRevenueCents).toBeGreaterThan(0);
    expect(m.avgResponseMinutes).toBeGreaterThan(0);
    expect(m.pendingApprovals).toBe(3);
    expect(m.daily).toHaveLength(30);
  });
  it("a brand-new real business has zero everything (no fake numbers)", async () => {
    const u = await createUser("empty@test.invalid");
    const b = await createBusiness(u);
    const m = await asUser(u, (db) => getMetrics(db, b.id));
    expect(m.totalLeads).toBe(0);
    expect(m.confirmedRevenueCents).toBe(0);
    expect(m.avgResponseMinutes).toBeNull();
  });
});
