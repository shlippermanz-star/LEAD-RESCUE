import { Check } from "lucide-react";
import { MarketingFooter, MarketingNav } from "@/components/marketing";
import { ButtonLink, cn } from "@/components/ui";
import { PLANS } from "@/lib/billing/plans";

export const metadata = { title: "Pricing" };

export default function Pricing() {
  return (
    <div className="min-h-dvh">
      <MarketingNav />
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="max-w-2xl">
          <h1 className="font-display text-[44px] leading-[1.05] md:text-[52px]">Simple pricing that pays for itself</h1>
          <p className="mt-3 text-[15px] text-muted">Every plan starts with a 14-day free trial. If LeadRescue recovers a single job a month, it has paid for itself several times over.</p>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => {
            const featured = p.id === "professional";
            return (
              <div key={p.id} className={cn("flex flex-col rounded-lg border bg-surface p-6", featured ? "border-accent/40 ring-1 ring-accent/20" : "border-line")}>
                <div className="flex items-center gap-2">
                  <p className="text-[14px] font-medium">{p.name}</p>
                  {featured && <span className="rounded-full border border-accent/30 px-2 py-0.5 text-[9.5px] font-medium uppercase tracking-[0.14em] text-accent">Most popular</span>}
                </div>
                <p className="mt-3"><span className="tabular text-4xl font-semibold">${p.priceMonthly}</span><span className="text-[13px] text-muted"> / month</span></p>
                <p className="mt-2 min-h-10 text-[13px] text-muted">{p.blurb}</p>
                <ul className="mt-5 flex-1 space-y-2 text-[13px]">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" /><span className="text-fg/90">{f}</span></li>
                  ))}
                </ul>
                <ButtonLink href="/signup" variant={featured ? "primary" : "secondary"} className="mt-6 w-full">Start free trial</ButtonLink>
              </div>
            );
          })}
        </div>
        <p className="mt-6 text-xs text-faint">Prices in USD. AI usage included within fair-use limits. These are launch prices and may change.</p>
      </section>
      <MarketingFooter />
    </div>
  );
}
