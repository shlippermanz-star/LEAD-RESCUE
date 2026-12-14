import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { ingestLead, tick } from "@/lib/agent/engine";
import { emailFooter, unsubscribeToken, verifyUnsubscribeToken } from "@/lib/email/unsubscribe";
import { GET, POST } from "@/app/u/[token]/route";
import type { Lead } from "@/lib/types";
import { createBusiness, createUser, freshDb } from "./helpers";

let bizId = "";
beforeAll(async () => {
  await freshDb();
  bizId = (await createBusiness(await createUser("owner-unsub@test.invalid"))).id;
});

const call = (fn: typeof GET, token: string, n = 1) =>
  fn(new Request(`http://test/u/${token}`, { method: fn === GET ? "GET" : "POST", headers: { "x-forwarded-for": `198.51.100.${n}` } }), { params: Promise.resolve({ token }) });
const lead = (id: string) => asService(async (db) => (await db.query<Lead>(`select * from leads where id = $1`, [id]))[0]);

describe("unsubscribe links", () => {
  it("tokens verify, and any tampering is rejected", () => {
    const id = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
    const t = unsubscribeToken(id);
    expect(verifyUnsubscribeToken(t)).toBe(id);
    expect(verifyUnsubscribeToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(verifyUnsubscribeToken("6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e50" + t.slice(36))).toBeNull(); // another lead's id
    expect(verifyUnsubscribeToken("garbage")).toBeNull();
  });

  it("footer identifies the sender and offers a way out, with or without a link", () => {
    const b = { name: "Test Co (TEST)", phone: "(416) 555-0100", email: "office@test.invalid", mailing_address: "PO Box 1, Toronto ON" };
    const f = emailFooter(b, "https://x.invalid/u/t");
    expect(f).toContain("Test Co (TEST)");
    expect(f).toContain("PO Box 1, Toronto ON");
    expect(f).toContain("(416) 555-0100 · office@test.invalid");
    expect(f).toContain("Unsubscribe: https://x.invalid/u/t");
    expect(emailFooter({ ...b, mailing_address: "" }, null)).toMatch(/Reply STOP\.$/);
  });

  it("GET only asks to confirm (link scanners must not unsubscribe anyone); POST unsubscribes and stops automation", async () => {
    const l = await ingestLead({ businessId: bizId, name: "Una Sub (TEST)", email: "una@example.invalid", inquiry: "Quote for a new water heater please", source: "website" });
    await tick({ businessId: bizId });
    const token = unsubscribeToken(l.id);
    const g = await call(GET, token);
    expect(g.status).toBe(200);
    expect(await g.text()).toContain("<form method=\"post\">");
    expect((await lead(l.id)).opted_out).toBe(false);

    const p = await call(POST, token);
    expect(p.status).toBe(200);
    expect(await p.text()).toContain("unsubscribed");
    const L = await lead(l.id);
    expect(L.opted_out).toBe(true);
    expect(L.status).toBe("lost");
    const pending = await asService((db) => db.query(`select 1 from messages where lead_id = $1 and status in ('pending_approval','approved')`, [l.id]));
    expect(pending).toHaveLength(0);
    const queued = await asService((db) => db.query(`select 1 from jobs where lead_id = $1 and status = 'queued'`, [l.id]));
    expect(queued).toHaveLength(0);
    // Idempotent: a second click (or the mail app's one-click POST) is fine and logs nothing new.
    expect((await call(POST, token)).status).toBe(200);
    const events = await asService((db) => db.query(`select 1 from agent_events where lead_id = $1 and type = 'lead.opted_out'`, [l.id]));
    expect(events).toHaveLength(1);
  });

  it("invalid or forged tokens get a 404 and change nothing", async () => {
    expect((await call(POST, "not-a-token", 2)).status).toBe(404);
    expect((await call(GET, `${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}.${"A".repeat(32)}`, 2)).status).toBe(404);
  });

  it("escapes the business name in the page (no HTML injection)", async () => {
    await asService((db) => db.query(`update businesses set name = '<script>alert(1)</script> Co' where id = $1`, [bizId]));
    const l = await ingestLead({ businessId: bizId, name: "Esc Ape (TEST)", email: "esc@example.invalid", inquiry: "Need a drain cleaned please", source: "website" });
    const html = await (await call(GET, unsubscribeToken(l.id), 3)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
