import { NextResponse } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { planById } from "@/lib/billing/plans";
import { stripe } from "@/lib/billing/stripe";
import { asService } from "@/lib/db/client";
import { roleIn } from "@/lib/team/invitations";

export async function POST(req: Request) {
  const { user, business } = await requireWorkspace();
  const s = stripe();
  const origin = process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  if (!s) return NextResponse.redirect(`${origin}/app/billing?status=unconfigured`, 303);
  if (business.is_demo) return NextResponse.redirect(`${origin}/app/billing`, 303);
  const role = await roleIn(user.id, business.id);
  if (role !== "owner" && role !== "admin") return NextResponse.redirect(`${origin}/app/billing?status=forbidden`, 303);
  const form = await req.formData().catch(() => null);
  const plan = planById(String(form?.get("plan") ?? ""));
  const price = plan && process.env[plan.priceEnv];
  if (!plan || !price) return NextResponse.redirect(`${origin}/app/billing?status=unconfigured`, 303);
  const existing = await asService(async (db) => (await db.query<{ stripe_customer_id: string | null }>(`select stripe_customer_id from subscriptions where business_id = $1`, [business.id]))[0]);
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    customer: existing?.stripe_customer_id || undefined,
    customer_email: existing?.stripe_customer_id ? undefined : user.email,
    client_reference_id: business.id,
    metadata: { business_id: business.id, plan: plan.id },
    subscription_data: { metadata: { business_id: business.id, plan: plan.id }, trial_period_days: 14 },
    success_url: `${origin}/app/billing?status=success`,
    cancel_url: `${origin}/app/billing?status=cancelled`,
  });
  return NextResponse.redirect(session.url!, 303);
}
