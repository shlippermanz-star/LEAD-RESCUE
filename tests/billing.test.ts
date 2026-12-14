import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { asService } from "@/lib/db/client";
import { POST } from "@/app/api/stripe/webhook/route";
import { createBusiness, createUser, freshDb } from "./helpers";

/** Stripe webhooks with locally signed test events (no network, no real Stripe account). */
const SECRET = "whsec_test_local_only";
let bizId = "";
const signer = new Stripe("sk_test_dummy_never_used");

function send(event: Record<string, unknown>, sig?: string) {
  const payload = JSON.stringify(event);
  const header = sig ?? signer.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return POST(new Request("http://t/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": header }, body: payload }));
}
const sub = () => asService(async (db) => (await db.query<{ plan: string; status: string; stripe_customer_id: string | null }>(`select plan, status, stripe_customer_id from subscriptions where business_id = $1`, [bizId]))[0]);

beforeAll(async () => {
  await freshDb();
  bizId = (await createBusiness(await createUser("billing@test.invalid"))).id;
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy_never_used");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
});
afterAll(() => vi.unstubAllEnvs());

describe("Stripe webhook", () => {
  it("rejects events without a valid signature", async () => {
    const res = await send({ id: "evt_bad", type: "checkout.session.completed", data: { object: {} } }, "t=1,v1=deadbeef");
    expect(res.status).toBe(400);
  });

  it("activates the plan on checkout, once, even if Stripe retries", async () => {
    const evt = { id: "evt_1", object: "event", type: "checkout.session.completed", data: { object: { object: "checkout.session", customer: "cus_123", subscription: "sub_123", metadata: { business_id: bizId, plan: "professional" } } } };
    expect((await send(evt)).status).toBe(200);
    expect(await sub()).toMatchObject({ plan: "professional", status: "active", stripe_customer_id: "cus_123" });
    await asService((db) => db.query(`update subscriptions set plan = 'starter' where business_id = $1`, [bizId]));
    expect((await send(evt)).status).toBe(200); // replay is ignored
    expect((await sub()).plan).toBe("starter");
  });

  it("marks the subscription canceled when Stripe deletes it", async () => {
    const evt = { id: "evt_2", object: "event", type: "customer.subscription.deleted", data: { object: { object: "subscription", status: "canceled", metadata: { business_id: bizId, plan: "professional" }, items: { data: [{ current_period_end: 1893456000 }] } } } };
    expect((await send(evt)).status).toBe(200);
    expect((await sub()).status).toBe("canceled");
  });
});
