import { Check } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { PLANS } from "@/lib/billing/plans";
import { Badge, Card, CardHeader, PageHeader, cn } from "@/components/ui";
import { Button } from "@/components/ui";

export const metadata = { title: "Plan & billing" };

export default async function Billing({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { user, business } = await requireWorkspace();
  const sp = await searchParams;
  const [sub] = await asUser(user.id, (db) => db.query<{ plan: string; status: string; current_period_end: Date | null }>(`select plan, status, current_period_end from subscriptions where business_id = $1`, [business.id]));
  const [usage] = await asUser(user.id, (db) => db.query<{ n: number }>(`select count(*)::int n from leads where business_id = $1 and created_at > date_trunc('month', now())`, [business.id]));
  const stripeOn = Boolean(process.env.STRIPE_SECRET_KEY);
  const current = PLANS.find((p) => p.id === sub?.plan);
  return (
    <>
      <PageHeader title="Plan & billing" description="Manage your LeadRescue subscription." />
      {sp.status === "success" && <p className="mb-4 rounded-md border border-ok/30 bg-ok/10 px-3 py-2 text-[13px] text-ok">Checkout complete. Your plan updates as soon as Stripe confirms the payment.</p>}
      {sp.status === "cancelled" && <p className="mb-4 rounded-md border border-line bg-raised px-3 py-2 text-[13px] text-muted">Checkout cancelled. No charge was made.</p>}
      {sp.status === "forbidden" && <p className="mb-4 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[13px] text-warn">Only the workspace owner or an admin can change the plan.</p>}
      {sp.status === "unconfigured" && <p className="mb-4 rounded-md border border-line bg-raised px-3 py-2 text-[13px] text-muted">Online checkout is not set up yet (Stripe keys are missing). See docs/SETUP.md.</p>}
      <Card className="mb-6">
        <CardHeader title="Current plan" />
        <div className="flex flex-wrap items-center gap-6 p-4 text-[13px]">
          <div><div className="text-muted">Plan</div><div className="mt-0.5 text-[15px] font-medium capitalize">{current?.name ?? sub?.plan ?? "Trial"} <Badge className="ml-1">{sub?.status ?? "trialing"}</Badge></div></div>
          <div><div className="text-muted">Leads this month</div><div className="tabular mt-0.5 text-[15px] font-medium">{usage.n}{current ? ` / ${current.leadLimit}` : ""}</div></div>
          {sub?.current_period_end && <div><div className="text-muted">Renews</div><div className="mt-0.5 text-[15px] font-medium">{new Date(sub.current_period_end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div></div>}
        </div>
      </Card>
      {!stripeOn && <p className="mb-4 text-[12px] text-muted">Billing is not connected yet (no STRIPE_SECRET_KEY). Plan buttons are disabled. See SETUP.md to enable Stripe test mode.</p>}
      {business.is_demo && <p className="mb-4 text-[12px] text-violet">Demo workspace: checkout is disabled.</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <div key={p.id} className={cn("flex flex-col rounded-lg border bg-surface p-5", sub?.plan === p.id ? "border-accent/50" : "border-line")}>
            <div className="flex items-center gap-2"><span className="text-[14px] font-medium">{p.name}</span>{sub?.plan === p.id && <Badge tone="accent">Current</Badge>}</div>
            <p className="mt-2"><span className="tabular text-3xl font-semibold">${p.priceMonthly}</span><span className="text-[13px] text-muted"> / mo</span></p>
            <ul className="mt-4 flex-1 space-y-1.5 text-[12px]">
              {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> {f}</li>)}
            </ul>
            <form action="/api/billing/checkout" method="post" className="mt-5">
              <input type="hidden" name="plan" value={p.id} />
              <Button className="w-full" variant={p.id === "professional" ? "primary" : "secondary"} disabled={!stripeOn || business.is_demo || sub?.plan === p.id}>
                {sub?.plan === p.id ? "Current plan" : `Choose ${p.name}`}
              </Button>
            </form>
          </div>
        ))}
      </div>
    </>
  );
}
