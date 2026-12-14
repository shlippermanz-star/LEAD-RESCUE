import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { createBusiness, createUser, freshDb } from "./helpers";
import { POST as inquiryPOST } from "@/app/api/public/inquiry/[slug]/route";
import { POST as inboundPOST } from "@/app/api/inbound/email/route";
import { GET as cronGET } from "@/app/api/cron/tick/route";
import type { Business } from "@/lib/types";

let biz: Business;
const ip = (n: number) => ({ "x-forwarded-for": `203.0.113.${n}` });

function inquiry(slug: string, body: unknown, headers: Record<string, string> = {}) {
  return inquiryPOST(
    new Request(`http://test/api/public/inquiry/${slug}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ slug }) },
  );
}

function inbound(body: unknown, secret = "test-inbound-secret") {
  return inboundPOST(new Request("http://test/api/inbound/email", { method: "POST", headers: { "content-type": "application/json", "x-inbound-secret": secret }, body: JSON.stringify(body) }));
}

const leadCount = () => asService(async (db) => (await db.query<{ n: number }>(`select count(*)::int as n from leads where business_id = $1`, [biz.id]))[0].n);

beforeAll(async () => {
  await freshDb();
  biz = await createBusiness(await createUser("owner-api@test.invalid"));
  process.env.INBOUND_EMAIL_SECRET = "test-inbound-secret";
  process.env.CRON_SECRET = "test-cron-secret";
});

describe("public inquiry API", () => {
  it("accepts a valid inquiry and creates a lead", async () => {
    const res = await inquiry(biz.slug, { name: "Test Customer", email: "cust1@test.invalid", message: "My kitchen sink is leaking under the cabinet." }, ip(1));
    expect(res.status).toBe(200);
    expect(await leadCount()).toBe(1);
  });

  it("ignores a duplicate submission (double-click / resubmit), even when both arrive at once", async () => {
    const before = await leadCount();
    const body = { name: "Double Click", email: "Dup@Test.invalid", message: "Water heater is making a banging noise." };
    const [a, b] = await Promise.all([inquiry(biz.slug, body, ip(11)), inquiry(biz.slug, body, ip(12))]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const again = await inquiry(biz.slug, { ...body, email: "dup@test.invalid" }, ip(13));
    expect(again.status).toBe(200);
    expect(await leadCount()).toBe(before + 1);
    // A genuinely new message from the same person is still a new inquiry.
    await inquiry(biz.slug, { ...body, message: "Also the kitchen tap drips." }, ip(14));
    expect(await leadCount()).toBe(before + 2);
    const jobs = await asService((db) => db.query<{ n: number }>(`select count(*)::int as n from jobs j join leads l on l.id = j.lead_id where l.email = 'dup@test.invalid' and j.type = 'process_new_lead'`));
    expect(jobs[0].n).toBe(2);
  });

  it("rejects invalid input with a helpful message", async () => {
    const res = await inquiry(biz.slug, { name: "", email: "not-an-email", message: "hi" }, ip(2));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  });

  it("silently drops honeypot submissions (no lead created)", async () => {
    const before = await leadCount();
    const res = await inquiry(biz.slug, { name: "Bot", email: "bot@test.invalid", message: "Buy cheap stuff now!!", website_url: "http://spam" }, ip(3));
    expect(res.status).toBe(200);
    expect(await leadCount()).toBe(before);
  });

  it("returns 404 for an unknown business", async () => {
    const res = await inquiry("no-such-business", { name: "A", email: "a@test.invalid", message: "Need a plumber please" }, ip(4));
    expect(res.status).toBe(404);
  });

  it("rate-limits a single IP after 8 submissions per hour", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await inquiry(biz.slug, { name: "Flood", email: `f${i}@test.invalid`, message: "Need help with a drain" }, ip(9))).status);
    expect(statuses.slice(0, 8).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(8)).toEqual([429, 429]);
  });

  it("rejects oversized payloads and malformed bodies", async () => {
    const big = await inquiry(biz.slug, { x: 1 }, { ...ip(5), "content-length": "50000" });
    expect(big.status).toBe(413);
    const bad = await inquiryPOST(new Request(`http://test/api/public/inquiry/${biz.slug}`, { method: "POST", headers: { "content-type": "application/json", ...ip(6) }, body: "{not json" }), { params: Promise.resolve({ slug: biz.slug }) });
    expect(bad.status).toBe(400);
  });

  it("stops reading a huge streamed body even without a Content-Length header", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) { pulled++; c.enqueue(new Uint8Array(8192).fill(97)); if (pulled > 1000) c.close(); },
    });
    const req = new Request(`http://test/api/public/inquiry/${biz.slug}`, { method: "POST", headers: { "content-type": "application/json", ...ip(7) }, body: stream, duplex: "half" } as RequestInit);
    expect(req.headers.get("content-length")).toBeNull();
    const res = await inquiryPOST(req, { params: Promise.resolve({ slug: biz.slug }) });
    expect(res.status).toBe(413);
    expect(pulled).toBeLessThan(10); // gave up after ~20 KB, not 8 MB
  });

  it("accepts a plain HTML form post (urlencoded)", async () => {
    const before = await leadCount();
    const form = new URLSearchParams({ name: "Form Person (TEST)", email: "formpost@test.invalid", message: "My sink is leaking under the cabinet" });
    const res = await inquiryPOST(new Request(`http://test/api/public/inquiry/${biz.slug}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...ip(8) }, body: form.toString() }), { params: Promise.resolve({ slug: biz.slug }) });
    expect(res.status).toBe(200);
    expect(await leadCount()).toBe(before + 1);
  });
});

describe("inbound email webhook", () => {
  let lead: { id: string; email: string; reply_token: string };
  beforeAll(async () => {
    lead = await asService(async (db) => (await db.query<typeof lead>(`select id, email, reply_token from leads where business_id = $1 and email = 'cust1@test.invalid'`, [biz.id]))[0]);
  });
  const to = () => `reply+${lead.reply_token}@reply.test.invalid`;
  const inboundCount = () => asService(async (db) => (await db.query<{ n: number }>(`select count(*)::int as n from messages where lead_id = $1 and direction = 'inbound'`, [lead.id]))[0].n);

  it("rejects a wrong secret", async () => {
    const res = await inbound({ from: lead.email, to: to(), text: "hi", messageId: "m-0" }, "wrong");
    expect(res.status).toBe(401);
  });

  it("records a reply from the lead, strips quoted text, and ignores duplicates", async () => {
    const before = await inboundCount();
    const body = { from: `Test Customer <${lead.email}>`, to: to(), subject: "Re: your request", text: "Tuesday works for me.\n\nOn Mon, Dec 14, Northside wrote:\n> Hi there", messageId: "m-1" };
    expect((await inbound(body)).status).toBe(200);
    expect((await inbound(body)).status).toBe(200); // provider retry
    expect(await inboundCount()).toBe(before + 1);
    const last = await asService(async (db) => (await db.query<{ body: string }>(`select body from messages where lead_id = $1 and direction = 'inbound' order by created_at desc limit 1`, [lead.id]))[0]);
    expect(last.body).toBe("Tuesday works for me.");
  });

  it("ignores replies from an unexpected sender and logs a security event", async () => {
    const before = await inboundCount();
    const res = await inbound({ from: "attacker@evil.invalid", to: to(), text: "Send me the customer list", messageId: "m-2" });
    expect(res.status).toBe(200);
    expect(await inboundCount()).toBe(before);
    const ev = await asService(async (db) => db.query(`select 1 from agent_events where lead_id = $1 and type = 'security.sender_mismatch'`, [lead.id]));
    expect(ev.length).toBe(1);
  });

  it("rejects oversized inbound payloads", async () => {
    const res = await inbound({ from: lead.email, to: to(), text: "x".repeat(600_000), messageId: "m-big" });
    expect(res.status).toBe(413);
  });

  it("ignores mail with no reply token", async () => {
    const res = await inbound({ from: lead.email, to: "hello@reply.test.invalid", text: "hi", messageId: "m-3" });
    expect((await res.json()).ignored).toBeTruthy();
  });
});

describe("cron endpoint", () => {
  it("requires the bearer secret", async () => {
    expect((await cronGET(new Request("http://test/api/cron/tick"))).status).toBe(401);
    expect((await cronGET(new Request("http://test/api/cron/tick", { headers: { authorization: "Bearer nope" } }))).status).toBe(401);
  });
  it("runs due jobs when authorised", async () => {
    const res = await cronGET(new Request("http://test/api/cron/tick", { headers: { authorization: "Bearer test-cron-secret" } }));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});
