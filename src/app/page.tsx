import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BellRing, CalendarCheck, Check, Clock, Inbox, MailCheck, ShieldCheck, Sparkles, Timer, UserCheck } from "lucide-react";
import { MarketingFooter, MarketingNav } from "@/components/marketing";
import { Button, ButtonLink } from "@/components/ui";
import { startDemoAction } from "./auth-actions";
import { PLANS } from "@/lib/billing/plans";
import { Suspense } from "react";
import { DemoNotice } from "@/components/demo-notice";

function MockConversation() {
  return (
    <div className="relative rounded-xl border border-line bg-surface shadow-2xl shadow-black/10 dark:shadow-black/50">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="size-2 rounded-full bg-ok animate-pulse-dot" />
        <span className="text-xs text-muted">Agent handling new lead</span>
        <span className="ml-auto rounded bg-bad/15 px-1.5 text-[10px] font-medium text-bad">Emergency · priority 96</span>
      </div>
      <div className="space-y-3 p-4 text-[13px]">
        <div className="rounded-lg border border-line bg-bg p-3">
          <div className="mb-1 text-[11px] text-faint">Marcus B. · 11:42 PM · Google Ads</div>
          No heat since last night, furnace clicks but won&apos;t light. We have a newborn at home.
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {["Service: Furnace repair", "Urgency: emergency", "Owner notified", "Safety tips included"].map((t) => (
            <span key={t} className="rounded border border-line bg-raised px-1.5 py-0.5 text-muted">{t}</span>
          ))}
        </div>
        <div className="rounded-lg border border-accent/25 bg-accent/[0.06] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] text-accent"><Sparkles className="size-3" /> Drafted in 4 seconds · awaiting your approval</div>
          Hi Marcus, I&apos;m sorry you&apos;re dealing with this, especially with a newborn. I&apos;ve flagged your request as urgent for our on-call team and someone will phone you as soon as possible…
        </div>
        <div className="flex gap-2">
          <span className="inline-flex h-7 items-center rounded-md bg-fg px-2.5 text-xs font-medium text-bg">Approve & send</span>
          <span className="inline-flex h-7 items-center rounded-md border border-line px-2.5 text-xs text-muted">Edit</span>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  { icon: Inbox, title: "Every inquiry captured", text: "Website forms, ads and email land in one pipeline. Nothing sits unread in a shared inbox." },
  { icon: Sparkles, title: "Answered in minutes", text: "The agent reads the request, works out the service and urgency, and drafts a reply in your voice using only facts you've approved." },
  { icon: Timer, title: "Followed up until they answer", text: "Polite, spaced follow-ups go out on your schedule, stop the moment a customer replies, and never continue after an opt-out." },
  { icon: CalendarCheck, title: "Booked into your calendar", text: "Ready customers get real open slots from your hours. You confirm with one click before anything is final." },
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <MarketingNav />
      <Suspense fallback={null}><DemoNotice /></Suspense>
      <section className="grid-bg relative overflow-hidden border-b border-line">
        <div aria-hidden className="pointer-events-none absolute -top-40 right-[-10%] h-[520px] w-[720px] rounded-full bg-accent/[0.06] blur-[140px]" />
        <div aria-hidden className="pointer-events-none absolute bottom-[-30%] left-[-10%] h-[420px] w-[620px] rounded-full bg-ink/[0.025] blur-[140px]" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] text-muted">
              <span className="size-1.5 rounded-full bg-accent" /> For home service businesses
            </span>
            <h1 className="font-display mt-6 text-[46px] leading-[1.02] text-fg md:text-[72px]">
              The sales assistant that never lets a lead{" "}
              <em className="text-champagne pr-1 italic">go cold.</em>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
              LeadRescue makes sure every potential customer gets a response, every opportunity gets followed up, and no valuable lead gets forgotten. Like adding a sales employee who works 24/7.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3" id="demo">
              <form action={startDemoAction}>
                <Button variant="primary" size="lg">Explore the live demo <ArrowRight className="size-4" /></Button>
              </form>
              <ButtonLink href="/signup" variant="outline" size="lg">Start free trial</ButtonLink>
            </div>
            <p className="mt-3 text-xs text-faint">The demo uses fictional data and never sends real emails. No sign-up needed.</p>
          </div>
          <div className="relative animate-rise [animation-delay:120ms]">
            <div aria-hidden className="absolute -inset-6 rounded-3xl bg-gradient-to-br from-accent/[0.12] via-transparent to-ink/[0.03] blur-2xl" />
            <MockConversation />
            <div className="absolute -bottom-16 left-8 hidden items-center gap-2.5 rounded-xl border border-line bg-surface/95 px-3.5 py-2.5 shadow-xl shadow-black/10 dark:shadow-black/40 backdrop-blur md:flex">
              <span className="flex size-7 items-center justify-center rounded-lg border border-accent/25 bg-accent/[0.06] text-accent"><CalendarCheck className="size-3.5" /></span>
              <div className="text-[12px] leading-tight"><div className="font-medium">Slot held: Tue 10:00 AM</div><div className="text-faint">Waiting for your confirmation</div></div>
            </div>
            <div className="absolute -top-16 right-2 hidden items-center gap-2.5 rounded-xl border border-line bg-surface/95 px-3.5 py-2.5 shadow-xl shadow-black/10 dark:shadow-black/40 backdrop-blur md:flex">
              <span className="flex size-7 items-center justify-center rounded-lg border border-ink/[0.08] bg-ink/[0.03] text-fg/80"><MailCheck className="size-3.5" /></span>
              <div className="text-[12px] leading-tight"><div className="font-medium">Follow-up #2 → reply</div><div className="text-faint">Lead recovered</div></div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-line">
        <div className="mx-auto grid max-w-6xl gap-px bg-line md:grid-cols-3">
          {[
            ["Most homeowners contact several contractors", "The first business to respond properly usually gets the call back. LeadRescue answers in minutes, day or night."],
            ["Most lost leads were never followed up", "Busy crews forget. The agent follows up on schedule, and stops the instant a customer replies."],
            ["Your team stays in control", "Approval-first by default. Nothing goes out without your OK until you explicitly authorise automatic sending."],
          ].map(([t, d]) => (
            <div key={t} className="bg-bg px-6 py-8">
              <p className="text-[15px] font-medium text-fg">{t}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-5 pt-20">
        <div aria-hidden className="pointer-events-none absolute inset-x-20 top-24 h-72 rounded-full bg-accent/[0.08] blur-[100px]" />
        <div className="relative overflow-hidden rounded-2xl border border-line-strong bg-surface p-1.5 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.25)] dark:shadow-[0_40px_120px_-30px_rgba(0,0,0,0.8)]">
          <div className="flex items-center gap-1.5 px-3 py-2">
            <span className="size-2.5 rounded-full bg-ink/10" /><span className="size-2.5 rounded-full bg-ink/10" /><span className="size-2.5 rounded-full bg-ink/10" />
            <span className="ml-3 text-[11px] text-faint">app.leadrescue · Overview</span>
          </div>
          <Image src="/product-dashboard.webp" alt="LeadRescue overview: KPIs, agent briefing, pipeline and live agent activity (demo workspace with fictional data)" width={1440} height={900} className="w-full rounded-xl" priority={false} />
        </div>
        <p className="mt-3 text-center text-[11px] text-faint">Screenshot of the demo workspace. All names and numbers are fictional.</p>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-5 py-20">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">How it works</p>
        <h2 className="font-display mt-2 max-w-2xl text-[34px] leading-[1.1] md:text-[40px]">From inquiry to booked job, without the chasing.</h2>
        <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="bg-surface p-5">
              <div className="flex items-center gap-2 text-faint">
                <s.icon className="size-4 text-fg" />
                <span className="tabular text-[11px]">0{i + 1}</span>
              </div>
              <p className="mt-4 text-[14px] font-medium">{s.title}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="safety" className="border-y border-line bg-surface/50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-2">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Built to be trusted</p>
            <h2 className="font-display mt-2 text-[34px] leading-[1.1] md:text-[40px]">An assistant that knows what it&apos;s not allowed to say.</h2>
            <p className="mt-4 text-[14px] leading-relaxed text-muted">
              Every draft is checked by a compliance layer before it can be sent. If the AI mentions a price you haven&apos;t published, promises a time it hasn&apos;t checked, or offers a discount, the message is held for you to review.
            </p>
          </div>
          <ul className="grid gap-3 text-[13px] sm:grid-cols-2">
            {[
              [ShieldCheck, "Never invents prices, guarantees or availability"],
              [UserCheck, "Approval-first; autopilot only when you authorise it"],
              [BellRing, "Emergencies escalated to you immediately"],
              [MailCheck, "Opt-outs honoured instantly and permanently"],
              [Clock, "Emergency stop halts every outbound action"],
              [Check, "Ignores manipulation attempts hidden in customer emails"],
            ].map(([Icon, t]) => {
              const I = Icon as typeof ShieldCheck;
              return (
                <li key={t as string} className="flex items-start gap-2.5 rounded-lg border border-line bg-bg p-3.5">
                  <I className="mt-0.5 size-4 shrink-0 text-ok" />
                  <span className="text-fg/90">{t as string}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Pricing</p>
            <h2 className="font-display mt-2 text-[34px] leading-[1.1] md:text-[40px]">One recovered job can cover months of LeadRescue.</h2>
          </div>
          <Link href="/pricing" className="text-[13px] text-muted hover:text-fg">Compare plans →</Link>
        </div>
        <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.id} className="bg-surface p-6">
              <p className="text-[13px] font-medium">{p.name}</p>
              <p className="mt-2"><span className="tabular text-3xl font-semibold">${p.priceMonthly}</span><span className="text-[13px] text-muted"> / month</span></p>
              <p className="mt-2 text-[13px] text-muted">{p.blurb}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-5 py-20 text-center">
          <h2 className="font-display max-w-xl text-[34px] leading-[1.1] md:text-[40px]">See it work on a real-looking business in under a minute.</h2>
          <form action={startDemoAction} className="mt-6">
            <Button variant="primary" size="lg">Open the demo workspace <ArrowRight className="size-4" /></Button>
          </form>
        </div>
      </section>
      <MarketingFooter />
    </div>
  );
}
