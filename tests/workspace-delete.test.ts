import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { ingestLead, tick } from "@/lib/agent/engine";
import { deleteWorkspace } from "@/lib/data/delete-workspace";
import { createBusiness, createUser, freshDb } from "./helpers";

let owner = "", member = "", biz = "", keep = "";
const count = (table: string, id: string) => asService(async (db) => (await db.query<{ n: number }>(`select count(*)::int as n from ${table} where business_id = $1`, [id]))[0].n);

beforeAll(async () => {
  await freshDb();
  owner = await createUser("del-owner@test.invalid");
  member = await createUser("del-member@test.invalid");
  biz = (await createBusiness(owner, { name: "Doomed Drains (TEST)" })).id;
  keep = (await createBusiness(await createUser("other-owner@test.invalid"), { name: "Survivor Co (TEST)" })).id;
  await asService((db) => db.query(`insert into memberships(business_id, user_id, role) values ($1,$2,'member')`, [biz, member]));
  for (const id of [biz, keep]) {
    await ingestLead({ businessId: id, name: "Lead (TEST)", email: `${id.slice(0, 8)}@example.invalid`, inquiry: "Can I book a visit for a leaky tap?", source: "website" });
    await tick({ businessId: id });
  }
});

describe("delete workspace", () => {
  it("only the owner can delete, and only after typing the business name", async () => {
    await expect(deleteWorkspace(member, biz, "Doomed Drains (TEST)")).rejects.toThrow(/Only the owner/);
    await expect(deleteWorkspace(owner, biz, "Doomed")).rejects.toThrow(/Type the business name/);
    expect(await count("leads", biz)).toBe(1);
  });

  it("refuses (and deletes nothing) if a live subscription can't be cancelled", async () => {
    await asService((db) => db.query(`update subscriptions set stripe_subscription_id = 'sub_live', status = 'active' where business_id = $1`, [biz]));
    await expect(deleteWorkspace(owner, biz, "doomed drains (test)")).rejects.toThrow(/active subscription/);
    expect(await count("leads", biz)).toBe(1);
    await asService((db) => db.query(`update subscriptions set status = 'canceled' where business_id = $1`, [biz]));
  });

  it("removes every row of the workspace, keeps the owner's login and other workspaces untouched", async () => {
    await deleteWorkspace(owner, biz, "  Doomed Drains (TEST) ");
    for (const t of ["leads", "messages", "jobs", "agent_events", "audit_logs", "agent_settings", "subscriptions", "memberships", "appointments"]) {
      expect(await count(t, biz), t).toBe(0);
    }
    expect(await asService((db) => db.query(`select 1 from businesses where id = $1`, [biz]))).toHaveLength(0);
    expect(await asService((db) => db.query(`select 1 from auth.users where id = $1`, [owner]))).toHaveLength(1);
    expect(await count("leads", keep)).toBe(1);
    expect(await count("messages", keep)).toBeGreaterThan(0);
  });
});
