import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/billing/stripe";
import { asService } from "@/lib/db/client";
import { audit } from "@/lib/data/repo";
import { readBodyLimited } from "@/lib/security";

export async function POST(req: Request) {
  const s = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!s || !secret) return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  const raw = await readBodyLimited(req, 1_000_000);
  if (raw === null) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  await asService(async (db) => {
    const fresh = await db.query(`insert into processed_webhooks(id, source) values ($1,'stripe') on conflict do nothing returning id`, [event.id]);
    if (!fresh.length) return; // already handled (Stripe retries)
    if (event.type === "checkout.session.completed") {
      const cs = event.data.object as Stripe.Checkout.Session;
      const bid = validBusinessId(cs.metadata?.business_id);
      if (bid) {
        const r = await db.query(`update subscriptions set plan = $2, status = 'active', stripe_customer_id = $3, stripe_subscription_id = $4, updated_at = now() where business_id = $1 returning business_id`, [bid, cs.metadata?.plan ?? "starter", typeof cs.customer === "string" ? cs.customer : cs.customer?.id ?? null, typeof cs.subscription === "string" ? cs.subscription : cs.subscription?.id ?? null]);
        // The workspace may have been deleted since checkout started: acknowledge and move on.
        if (r.length) await audit(db, { business_id: bid, actor_type: "system", action: "billing.checkout_completed", meta: { plan: cs.metadata?.plan } });
      }
    }
    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object as Stripe.Subscription;
      const bid = validBusinessId(sub.metadata?.business_id);
      if (bid) {
        const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end ?? sub.items?.data?.[0]?.current_period_end;
        await db.query(`update subscriptions set status = $2, plan = coalesce($3, plan), current_period_end = $4, updated_at = now() where business_id = $1`, [
          bid,
          event.type === "customer.subscription.deleted" ? "canceled" : sub.status,
          sub.metadata?.plan ?? null,
          periodEnd ? new Date(periodEnd * 1000) : null,
        ]);
      }
    }
  });
  return NextResponse.json({ received: true });
}

/** Metadata comes from Stripe; only a well-formed UUID is used in a query (anything else is ignored, not retried forever). */
function validBusinessId(v: unknown): string | null {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
}
