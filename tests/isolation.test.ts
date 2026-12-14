import { beforeAll, describe, expect, it } from "vitest";
import { asService, asUser } from "@/lib/db/client";
import { ingestLead } from "@/lib/agent/engine";
import { createBusiness, createUser, freshDb } from "./helpers";

let alice = "", bob = "", aBiz = "", bBiz = "", aLead = "", bLead = "";

beforeAll(async () => {
  await freshDb();
  alice = await createUser("alice@test.invalid");
  bob = await createUser("bob@test.invalid");
  aBiz = (await createBusiness(alice, { name: "Alice HVAC (TEST)" })).id;
  bBiz = (await createBusiness(bob, { name: "Bob Roofing (TEST)" })).id;
  aLead = (await ingestLead({ businessId: aBiz, name: "A Customer", email: "a@example.invalid", inquiry: "furnace" })).id;
  bLead = (await ingestLead({ businessId: bBiz, name: "B Customer", email: "b@example.invalid", inquiry: "roof" })).id;
});

describe("multi-tenant isolation enforced by Postgres RLS", () => {
  it("each user only sees their own business", async () => {
    const rows = await asUser(alice, (db) => db.query<{ id: string }>(`select id from businesses`));
    expect(rows.map((r) => r.id)).toEqual([aBiz]);
  });
  it("each user only sees their own leads, messages, events and jobs", async () => {
    for (const t of ["leads", "messages", "agent_events", "jobs", "audit_logs"]) {
      const rows = await asUser(alice, (db) => db.query<{ business_id: string }>(`select business_id from ${t}`));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.business_id === aBiz)).toBe(true);
    }
  });
  it("cannot read another tenant's lead even by id", async () => {
    const rows = await asUser(alice, (db) => db.query(`select * from leads where id = $1`, [bLead]));
    expect(rows).toHaveLength(0);
  });
  it("cannot update or delete another tenant's lead", async () => {
    const upd = await asUser(alice, (db) => db.query(`update leads set name = 'hacked' where id = $1 returning id`, [bLead]));
    expect(upd).toHaveLength(0);
    const del = await asUser(alice, (db) => db.query(`delete from leads where id = $1 returning id`, [bLead]));
    expect(del).toHaveLength(0);
    const still = await asService((db) => db.query<{ name: string }>(`select name from leads where id = $1`, [bLead]));
    expect(still[0].name).toBe("B Customer");
  });
  it("cannot insert data into another tenant's business", async () => {
    await expect(asUser(alice, (db) => db.query(`insert into leads(business_id, name) values ($1, 'x')`, [bBiz]))).rejects.toThrow(/row-level security/);
  });
  it("cannot write to agent-only tables (jobs/events) directly", async () => {
    await expect(asUser(alice, (db) => db.query(`insert into jobs(business_id, type, idempotency_key) values ($1,'send_message','x')`, [aBiz]))).rejects.toThrow();
    await expect(asUser(alice, (db) => db.query(`update agent_events set title = 'x'`))).rejects.toThrow();
  });
  it("audit log entries cannot be forged for another user", async () => {
    await expect(
      asUser(alice, (db) => db.query(`insert into audit_logs(business_id, actor_id, action) values ($1,$2,'x')`, [aBiz, bob])),
    ).rejects.toThrow(/row-level security/);
  });
  it("an anonymous / unknown user sees nothing", async () => {
    const ghost = "00000000-0000-4000-8000-000000000000";
    const rows = await asUser(ghost, (db) => db.query(`select * from leads`));
    expect(rows).toHaveLength(0);
  });
  it("rejects malformed user ids before touching the database", async () => {
    await expect(asUser("' or 1=1 --", (db) => db.query(`select 1`))).rejects.toThrow(/invalid user id/);
  });
});
