import Link from "next/link";
import { AlertTriangle, ArrowRight, ArrowUpRight, CalendarCheck, CircleDollarSign, Clock, Gauge, Inbox, Sparkles, Timer, Users, Zap } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { getMetrics } from "@/lib/data/analytics";
import type { AgentEvent, Lead } from "@/lib/types";
import { STATUS_LABEL, LEAD_STATUSES } from "@/lib/types";
import { Avatar, ButtonLink, Card, CardHeader, EmptyState, StatusBadge, UrgencyBadge, STATUS_COLOR, cn } from "@/components/ui";
import { HBars, LeadsTrend } from "@/components/charts";
import { EventIcon } from "@/components/event-icon";
import { ActionForm, Submit } from "@/components/action-form";
import { runAgentNowAction } from "./actions";
import { duration, money, sourceLabel, timeAgo } from "@/lib/format";
import { zonedParts } from "@/lib/agent/scheduling";

export const metadata = { title: "Overview" };

const RANGES = [7, 30, 90] as const;

function Kpi({ label, value, sub, icon: Icon, tone, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: React.ComponentType<{ className?: string }>; tone: string; href?: string }) {
  const body = (
    <Card className="hairline-top group h-full p-4 transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between">
        <span className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-faint">{label}</span>
        <span className={cn("flex size-7 items-center justify-center rounded-md border border-ink/[0.07] bg-ink/[0.02] text-faint transition-colors group-hover:text-muted", tone)}><Icon className="size-3.5" /></span>
      </div>
      <div className="tabular mt-3 text-[30px] font-medium leading-none tracking-[-0.03em] text-fg">{value}</div>
      {sub && <div className="mt-2 text-[12px] text-muted">{sub}</div>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function GettingStarted({ slug, hasPricing, hasAddress }: { slug: string; hasPricing: boolean; hasAddress: boolean }) {
  const emailLive = process.env.EMAIL_MODE === "live" && Boolean(process.env.RESEND_API_KEY);
  const steps: { done: boolean; title: string; text: string; href: string; cta: string; external?: boolean }[] = [
    { done: true, title: "Create your workspace", text: "Your business profile is what the agent is allowed to say.", href: "/app/settings", cta: "Review" },
    { done: hasPricing, title: "Add the prices you're happy to quote", text: "Optional. Without them the agent never mentions prices.", href: "/app/settings", cta: "Add pricing" },
    { done: hasAddress, title: "Add your mailing address", text: "Canada's anti-spam law requires it in every email footer. A P.O. box is fine.", href: "/app/settings", cta: "Add address" },
    { done: false, title: "Send yourself a test inquiry", text: "Open your public form, submit a request, and watch the agent draft a reply.", href: `/f/${slug}`, cta: "Open form", external: true },
    { done: false, title: "Put the form on your website", text: "Copy the link or the embed code into your site, Google profile or ads.", href: "/app/settings?tab=integrations", cta: "Get code" },
    { done: emailLive, title: "Connect email sending", text: "Until then every message is recorded as simulated, never sent.", href: "/app/settings?tab=integrations", cta: "Status" },
  ];
  const done = steps.filter((x) => x.done).length;
  return (
    <Card className="hairline-top mb-4 overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-4 pt-4">
        <div>
          <p className="text-[14px] font-medium">Get LeadRescue working for you</p>
          <p className="mt-0.5 text-[12px] text-muted">{done} of {steps.length} done · about 10 minutes</p>
        </div>
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-ink/[0.06]"><div className="h-full rounded-full bg-accent" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      </div>
      <ol className="mt-3 divide-y divide-line/70 border-t border-line/70">
        {steps.map((st, i) => (
          <li key={st.title} className="flex items-center gap-3 px-4 py-3">
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium", st.done ? "border-ok/30 bg-ok/10 text-ok" : "border-line text-muted")}>{st.done ? "✓" : i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className={cn("text-[13px]", st.done ? "text-muted line-through decoration-faint" : "text-fg")}>{st.title}</p>
              <p className="text-[12px] text-faint">{st.text}</p>
            </div>
            {!st.done && (st.external
              ? <a href={st.href} target="_blank" rel="noreferrer" className="text-[12px] text-muted hover:text-fg">{st.cta} ↗</a>
              : <Link href={st.href} className="text-[12px] text-muted hover:text-fg">{st.cta} →</Link>)}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Delta({ now, prev, suffix = "vs last week" }: { now: number; prev: number; suffix?: string }) {
  const d = now - prev;
  if (!prev && !now) return <span className="text-faint">No activity yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1", d > 0 ? "text-ok" : d < 0 ? "text-bad" : "text-muted")}>
      {d > 0 ? "↑" : d < 0 ? "↓" : "→"} {Math.abs(d)} <span className="text-faint">{suffix}</span>
    </span>
  );
}

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { user, business } = await requireWorkspace();
  const sp = await searchParams;
  const range = RANGES.find((r) => String(r) === sp.range) ?? 30;
  const { m, attention, events, extra } = await asUser(user.id, async (db) => ({
    m: await getMetrics(db, business.id, range),
    attention: await db.query<Lead>(
      `select * from leads where business_id = $1 and status not in ('won','lost') and (needs_human or next_action <> '')
       order by needs_human desc, priority_score desc, created_at desc limit 6`,
      [business.id],
    ),
    events: await db.query<AgentEvent & { lead_name: string | null }>(
      `select e.*, l.name as lead_name from agent_events e left join leads l on l.id = e.lead_id where e.business_id = $1 order by e.created_at desc limit 7`,
      [business.id],
    ),
    extra: (
      await db.query<{ hot: number; today_appts: number; held: number; due_followups: number; next_followup: Date | null; untouched: number }>(
        `select
           (select count(*)::int from leads where business_id = $1 and status not in ('won','lost') and priority_score >= 80) as hot,
           (select count(*)::int from appointments where business_id = $1 and status in ('held','confirmed') and starts_at >= date_trunc('day', now() at time zone $2) at time zone $2 and starts_at < (date_trunc('day', now() at time zone $2) + interval '1 day') at time zone $2) as today_appts,
           (select count(*)::int from appointments where business_id = $1 and status = 'held') as held,
           (select count(*)::int from jobs where business_id = $1 and status = 'queued' and type = 'send_followup' and run_at < now() + interval '24 hours') as due_followups,
           (select min(run_at) from jobs where business_id = $1 and status = 'queued' and type = 'send_followup') as next_followup,
           (select count(*)::int from leads where business_id = $1 and status = 'new' and first_response_at is null and created_at < now() - interval '15 minutes') as untouched`,
        [business.id, business.timezone],
      )
    )[0],
  }));
  const hour = zonedParts(new Date(), business.timezone).hour;
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const maxStage = Math.max(1, ...LEAD_STATUSES.map((s) => m.byStatus[s] ?? 0));

  const briefing = [
    m.pendingApprovals > 0 && { icon: Inbox, tone: "bg-warn", text: `${m.pendingApprovals} drafted message${m.pendingApprovals === 1 ? "" : "s"} waiting for your approval`, href: "/app/inbox", cta: "Review" },
    m.needsHuman > 0 && { icon: AlertTriangle, tone: "bg-bad", text: `${m.needsHuman} lead${m.needsHuman === 1 ? "" : "s"} flagged for a human (emergencies, complaints or suspicious messages)`, href: "/app/leads?flag=human", cta: "Open" },
    extra.held > 0 && { icon: CalendarCheck, tone: "bg-accent", text: `${extra.held} appointment${extra.held === 1 ? "" : "s"} held by the agent and waiting for your confirmation`, href: "/app/calendar", cta: "Confirm" },
    extra.untouched > 0 && { icon: Timer, tone: "bg-warn", text: `${extra.untouched} new lead${extra.untouched === 1 ? " has" : "s have"} had no response for 15+ minutes`, href: "/app/leads?status=new", cta: "View" },
    extra.due_followups > 0 && { icon: Clock, tone: "bg-info", text: `${extra.due_followups} follow-up${extra.due_followups === 1 ? "" : "s"} scheduled in the next 24 hours`, href: "/app/activity", cta: "Details" },
  ].filter(Boolean) as { icon: typeof Inbox; tone: string; text: string; href: string; cta: string }[];

  return (
    <>
      <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.16em] text-faint">{business.name}</p>
          <h1 className="font-display text-[38px] leading-[1.05] text-fg">
            {greeting}<span className="text-faint">.</span>
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            <Link href="/app/leads?sort=priority" className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-fg/85 transition-colors hover:border-line-strong hover:text-fg"><span className="size-1.5 rounded-full bg-accent" aria-hidden /> {extra.hot} hot lead{extra.hot === 1 ? "" : "s"}</Link>
            <Link href="/app/calendar" className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-fg/85 transition-colors hover:border-line-strong hover:text-fg"><CalendarCheck className="size-3.5 text-faint" aria-hidden /> {extra.today_appts} appointment{extra.today_appts === 1 ? "" : "s"} today</Link>
            {extra.next_followup && <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-muted"><Clock className="size-3.5 text-faint" aria-hidden /> Next follow-up {timeAgo(extra.next_followup)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ActionForm action={runAgentNowAction} showMessage={false}><Submit variant="secondary" pendingText="Running…"><Zap className="size-3.5" /> Run agent now</Submit></ActionForm>
          <ButtonLink href="/app/leads/new" variant="primary">Add lead</ButtonLink>
        </div>
      </div>

      {!business.is_demo && m.totalLeads === 0 && <GettingStarted slug={business.slug} hasPricing={Boolean(business.pricing_notes?.trim())} hasAddress={Boolean(business.mailing_address?.trim())} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
        <Kpi label="Total leads" value={m.totalLeads} sub={<Delta now={m.newThisWeek} prev={m.newPrevWeek} />} icon={Users} tone="" href="/app/leads" />
        <Kpi label="First response" value={duration(m.avgResponseMinutes)} sub="Average, inquiry → first reply" icon={Gauge} tone="" />
        <Kpi label="Booked" value={m.appointmentsBooked} sub="Confirmed or completed visits" icon={CalendarCheck} tone="" href="/app/calendar" />
        <Kpi label="Conversion" value={`${(m.conversionRate * 100).toFixed(1)}%`} sub={`${m.won} won of ${m.totalLeads} leads`} icon={ArrowUpRight} tone="" />
        <Kpi label="Confirmed revenue" value={money(m.confirmedRevenueCents)} sub={<span className="text-accent">{money(m.recoveredRevenueCents)} from recovered leads</span>} icon={CircleDollarSign} tone="border-accent/25 text-accent" />
      </div>
      <div className="mt-3 grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-surface/50 sm:grid-cols-5 sm:divide-x">
        {[
          ["Contacted", m.contacted, "leads answered"],
          ["Awaiting reply", m.awaiting, "customers to hear back"],
          ["Follow-ups sent", m.followupsCompleted, "by the agent"],
          ["Leads recovered", m.recovered, "replied after a follow-up"],
          ["Est. pipeline", money(m.estimatedPipelineCents), "estimate · open × avg job"],
        ].map(([l, v, s]) => (
          <div key={l as string} className="px-4 py-3" title={l === "Est. pipeline" ? "Estimate only: open qualified/booked leads × your average job value. Not confirmed revenue." : undefined}>
            <div className="text-[11px] text-faint">{l}</div>
            <div className={cn("tabular mt-0.5 text-[17px] font-semibold", l === "Est. pipeline" && "text-muted")}>{v}</div>
            <div className="text-[11px] text-faint">{s}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Card className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-1.5"><Sparkles className="size-3.5 text-accent" aria-hidden /> Agent briefing</span>} description="What needs you right now, ranked by impact" />
          {briefing.length ? (
            <ul className="divide-y divide-line/70">
              {briefing.map((b) => (
                <li key={b.text}>
                  <Link href={b.href} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-fg/85/[0.02]">
                    <span className={cn("size-1.5 shrink-0 rounded-full", b.tone)} aria-hidden /><b.icon className="size-4 shrink-0 text-faint" aria-hidden />
                    <span className="flex-1 text-[13px] text-fg/90">{b.text}</span>
                    <span className="flex items-center gap-1 text-[12px] text-muted group-hover:text-fg">{b.cta} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Sparkles className="size-5" />} title="Nothing needs you right now" description="The agent is handling replies and follow-ups. New items appear here the moment they need a decision." />
          )}
          <div className="border-t border-line/70 px-4 py-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[13px] font-medium">Pipeline</p>
              <Link href="/app/pipeline" className="text-[12px] text-muted hover:text-fg">Open board →</Link>
            </div>
            <div className="space-y-1.5">
              {LEAD_STATUSES.map((s) => {
                const n = m.byStatus[s] ?? 0;
                return (
                  <Link key={s} href={`/app/leads?status=${s}`} className="group grid grid-cols-[130px_1fr_32px] items-center gap-3 text-[12px]">
                    <span className="flex items-center gap-2 text-muted group-hover:text-fg"><span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}</span>
                    <span className="h-6 overflow-hidden rounded-md bg-ink/[0.03]">
                      <span className="block h-full rounded-md transition-all group-hover:brightness-125" style={{ width: `${Math.max(n ? 3 : 0, (n / maxStage) * 100)}%`, background: s === "appointment_booked" || s === "won" ? "linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 38%, transparent), color-mix(in srgb, var(--color-accent) 16%, transparent))" : "linear-gradient(90deg, color-mix(in srgb, var(--color-ink) 13%, transparent), color-mix(in srgb, var(--color-ink) 6%, transparent))", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--color-ink) 6%, transparent)" }} />
                    </span>
                    <span className="tabular text-right font-medium">{n}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </Card>
        <Card className="flex flex-col">
          <CardHeader
            title={<span className="flex items-center gap-2">Agent activity <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted"><span className="live-dot size-1 rounded-full bg-ok text-ok" /> Live</span></span>}
            description="Every decision the agent makes, as it happens"
            action={<Link href="/app/activity" className="text-xs text-muted hover:text-fg">View all →</Link>}
          />
          <ul className="flex-1 divide-y divide-line/60">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={e.lead_id ? `/app/leads/${e.lead_id}` : "/app/activity"} className="flex gap-3 px-4 py-2.5 transition-colors hover:bg-fg/85/[0.02]">
                  <EventIcon type={e.type} status={e.status} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] leading-snug text-fg/90">{e.title}</p>
                    <p className="mt-0.5 text-[11px] text-faint">{e.lead_name ? `${e.lead_name} · ` : ""}{timeAgo(e.created_at)}</p>
                  </div>
                </Link>
              </li>
            ))}
            {events.length === 0 && <li className="py-10 text-center text-xs text-muted">No activity yet.</li>}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Lead volume"
          description={`New leads and wins by day of inquiry, last ${range} days`}
          action={
            <div className="flex rounded-lg border border-line bg-bg p-0.5">
              {RANGES.map((r) => (
                <Link key={r} href={`/app?range=${r}`} scroll={false} className={cn("rounded-md px-2.5 py-1 text-[12px]", r === range ? "bg-raised text-fg shadow-[inset_0_1px_0_0_var(--hl)]" : "text-muted hover:text-fg")}>{r}d</Link>
              ))}
            </div>
          }
        />
        <div className="p-4">{m.totalLeads ? <LeadsTrend data={m.daily} /> : <EmptyState title="No leads yet" description="Share your inquiry form link from Settings → Integrations to start capturing leads." />}</div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Needs attention" description="Leads waiting on you or on the agent's next step" action={<Link href="/app/leads" className="text-xs text-muted hover:text-fg">All leads →</Link>} />
          {attention.length === 0 ? (
            <EmptyState icon={<Sparkles className="size-5" />} title="You're all caught up" description="The agent will surface leads here when they need you." />
          ) : (
            <ul className="divide-y divide-line/60">
              {attention.map((l) => (
                <li key={l.id}>
                  <Link href={`/app/leads/${l.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-fg/85/[0.02]">
                    <Avatar name={l.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium">{l.name}</span>
                        <UrgencyBadge urgency={l.urgency} />
                        {l.needs_human && <span className="inline-flex items-center gap-1 text-[11px] text-bad"><AlertTriangle className="size-3" /> Human needed</span>}
                      </div>
                      <div className="truncate text-xs text-muted">{l.needs_human ? l.human_reason : l.next_action || l.ai_summary}</div>
                    </div>
                    <StatusBadge status={l.status} />
                    <span className="hidden w-16 text-right text-[11px] text-faint sm:block">{timeAgo(l.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Lead sources" description="Where your inquiries come from" />
          <div className="p-4"><HBars data={m.bySource.map((s) => ({ label: sourceLabel(s.source), value: s.count }))} /></div>
          <p className="border-t border-line/70 px-4 py-3 text-[11px] leading-relaxed text-faint">
            Every number on this page is calculated from your real lead, message and appointment records. Revenue marked <b className="text-muted">confirmed</b> comes only from job values you entered when marking a lead won; the pipeline figure is an <b className="text-muted">estimate</b> using your average job value ({money(business.avg_job_value_cents)}).
          </p>
        </Card>
      </div>
    </>
  );
}
