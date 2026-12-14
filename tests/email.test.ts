import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asService } from "@/lib/db/client";
import { approveMessage, deliverMessage, ingestLead, jobHandlers, tick } from "@/lib/agent/engine";
import { deliveryDecision, fromHeader } from "@/lib/email/provider";
import type { Message } from "@/lib/types";
import { createBusiness, createUser, freshDb } from "./helpers";

/**
 * "Live" email path with the provider MOCKED: fetch is stubbed, so nothing ever leaves this machine.
 * Recipients use the reserved .invalid domain as a second safety net.
 */
let bizId = "";
let userId = "";
const calls: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
let failNext = false;
let failAlways = false;

beforeAll(async () => {
  await freshDb();
  userId = await createUser("owner-email@test.invalid");
  bizId = (await createBusiness(userId, { name: 'Smith "Best" Plumbing' })).id;
  vi.stubEnv("EMAIL_MODE", "live");
  vi.stubEnv("RESEND_API_KEY", "re_test_dummy");
  vi.stubEnv("EMAIL_FROM", "Ignored Name <hello@mail.test.invalid>");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    await new Promise((r) => setTimeout(r, 30)); // simulate network latency so races overlap
    if (failAlways) return new Response("provider down", { status: 503 });
    if (failNext) { failNext = false; return new Response("provider down", { status: 503 }); }
    calls.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return Response.json({ id: `re_${calls.length}` });
  });
});
afterAll(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function approvedDraft(): Promise<Message> {
  const l = await ingestLead({ businessId: bizId, name: "Pat Lee (TEST)", email: `${Math.random().toString(36).slice(2)}@customer.test.invalid`, inquiry: "My basement drain is backing up, can someone take a look?", source: "website" });
  await tick({ businessId: bizId });
  const m = await asService(async (db) => (await db.query<Message>(`select * from messages where lead_id = $1 and status = 'pending_approval'`, [l.id]))[0]);
  await approveMessage(m.id, userId, {});
  return m;
}

describe("email delivery safety", () => {
  it("builds a safe From header whatever EMAIL_FROM looks like", () => {
    expect(fromHeader('Smith "Best" <Plumbing>', "Other <a@b.invalid>")).toBe('"Smith Best Plumbing" <a@b.invalid>');
    expect(fromHeader("Northside", "a@b.invalid")).toBe('"Northside" <a@b.invalid>');
  });

  it("never sends live for demo data or when not allow-listed", () => {
    expect(deliveryDecision({ is_demo: true }, { is_demo: false, email: "x@y.invalid" }).live).toBe(false);
    vi.stubEnv("EMAIL_ALLOWLIST", "owner@mine.invalid");
    expect(deliveryDecision({ is_demo: false }, { is_demo: false, email: "x@y.invalid" }).live).toBe(false);
    expect(deliveryDecision({ is_demo: false }, { is_demo: false, email: "owner@mine.invalid" }).live).toBe(true);
    vi.stubEnv("EMAIL_ALLOWLIST", "");
  });

  it("sends exactly once even when three workers deliver the same message at the same time", async () => {
    const m = await approvedDraft();
    const before = calls.length;
    await Promise.all([deliverMessage(m.id), deliverMessage(m.id), deliverMessage(m.id)]);
    await tick({ businessId: bizId }); // the queued safety-net job must not resend either
    expect(calls.length - before).toBe(1);
    const sent = calls[calls.length - 1];
    expect(sent.headers["Idempotency-Key"]).toBe(`lr-msg-${m.id}`);
    expect(sent.body.from).toBe('"Smith Best Plumbing" <hello@mail.test.invalid>');
    const after = await asService(async (db) => (await db.query<Message>(`select * from messages where id = $1`, [m.id]))[0]);
    expect(after.status).toBe("sent");
    expect(after.provider_message_id).toMatch(/^re_/);
  });

  it("a provider failure leaves the message retryable, and the retry sends it once", async () => {
    const m = await approvedDraft();
    failNext = true;
    await expect(deliverMessage(m.id)).rejects.toThrow(/Resend error 503/);
    const mid = await asService(async (db) => (await db.query<Message & { meta: Record<string, unknown> }>(`select * from messages where id = $1`, [m.id]))[0]);
    expect(mid.status).toBe("approved");
    expect(mid.meta.sending_at).toBeUndefined();
    const before = calls.length;
    await deliverMessage(m.id);
    expect(calls.length - before).toBe(1);
  });

  it("adds sender identification + unsubscribe (CASL) and one-click headers to every live email", async () => {
    vi.stubEnv("APP_URL", "https://app.test.invalid");
    await asService((db) => db.query(`update businesses set mailing_address = '1 Test Way, Toronto, ON' where id = $1`, [bizId]));
    const m = await approvedDraft();
    const before = calls.length;
    await deliverMessage(m.id);
    expect(calls.length - before).toBe(1);
    const sent = calls[calls.length - 1].body as { text: string; headers?: Record<string, string> };
    expect(sent.text).toContain("1 Test Way, Toronto, ON");
    expect(sent.text).toContain("Smith \"Best\" Plumbing");
    expect(sent.text).toMatch(/Unsubscribe: https:\/\/app\.test\.invalid\/u\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{32} \(or reply STOP\)/);
    expect(sent.headers?.["List-Unsubscribe"]).toMatch(/^<https:\/\/app\.test\.invalid\/u\/.+>$/);
    expect(sent.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    // The stored message (what the owner approved) is unchanged; the footer is added only at send.
    const stored = await asService(async (db) => (await db.query<Message>(`select body from messages where id = $1`, [m.id]))[0]);
    expect(stored.body).not.toContain("Unsubscribe:");
    vi.stubEnv("APP_URL", "");
  });

  it("after the final failed attempt the message is flagged 'send failed'; a later successful retry clears it", async () => {
    const m = await approvedDraft();
    failAlways = true;
    const job = { id: "x", business_id: bizId, lead_id: null, type: "send_message", payload: { messageId: m.id }, attempts: 5, max_attempts: 5 } as never;
    await expect(jobHandlers.send_message!(job)).rejects.toThrow(/Resend error 503/);
    const flagged = await asService(async (db) => (await db.query<Message>(`select * from messages where id = $1`, [m.id]))[0]);
    expect(flagged.status).toBe("approved");
    expect(flagged.meta.send_failed).toMatch(/503/);
    failAlways = false;
    await deliverMessage(m.id);
    const ok = await asService(async (db) => (await db.query<Message>(`select * from messages where id = $1`, [m.id]))[0]);
    expect(ok.status).toBe("sent");
    expect(ok.meta.send_failed).toBeUndefined();
  });
});
