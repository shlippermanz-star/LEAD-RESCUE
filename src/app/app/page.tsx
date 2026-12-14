import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Clock, Inbox, Sparkles } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { getMetrics } from "@/lib/data/analytics";
import type { AgentEvent, Lead } from "@/lib/types";
import { STATUS_LABEL, LEAD_STATUSES } from "@/lib/types";
import { Avatar, ButtonLink, Card, CardHeader, EmptyState, PageHeader, StatusBadge, UrgencyBadge, cn } from "@/components/ui";
import { HBars, LeadsTrend } from "@/components/charts";
import { EventIcon } from "@/components/event-icon";
import { duration, money, sourceLabel, timeAgo } from "@/lib/format";

export const metadata = { title: "Overview" };

function Stat({ label, value, sub, hint, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; hint?: string; tone?: "accent" | "ok" }) {
  return (
    <div className="bg-surface px-4 py-3.5" title={hint}>
      <div className="text-[12px] text-muted">{label}</div>
      <div className={cn("tabular mt-1 text-[22px] font-semibold tracking-tight", tone === "ok" ? "text-ok" : tone === "accent" ? "text-accent" : "text-fg")}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-faint">{sub}</div>}
    </div>
  );
}

export default async function Overview() {
  const { user, business } = await requireWorkspace();
  const { m, attention, events } = await asUser(user.id, async (db) => ({
    m: await getMetrics(db, business.id),
    attention: await db.query<Lead>(
      `select * from leads where business_id = $1 and status not in ('won','lost') and (needs_human or next_action <> '')
       order by needs_human desc, priority_score desc, created_at desc limit 6`,
      [business.id],
    ),
    events: await db.query<AgentEvent & { lead_name: string | null }>(
      `select e.*, l.name as lead_name from agent_events e left join leads l on l.id = e.lead_id where e.business_id = $1 order by e.created_at desc limit 8`,
      [business.id],
    ),
  }));
  const weekDelta = m.newThisWeek - m.newPrevWeek;
  return (
    <>
      <PageHeader
        title={`Good ${new Date().getHours() < 12 ? "morning" : "afternoon"}`}
        description={`Here's how ${business.name} is converting inquiries into customers.`}
        actions={
          <>
            {m.pendingApprovals > 0 && (
              <ButtonLink href="/app/inbox" variant="secondary">
                <Inbox className="size-3.5" /> {m.pendingApprovals} awaiting approval
              </ButtonLink>
            )}
            <ButtonLink href="/app/leads/new" variant="primary">Add lead</ButtonLink>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-5">
        <Stat label="Total leads" value={m.totalLeads} sub={`${m.newThisWeek} new this week ${weekDelta === 0 ? "" : `(${weekDelta > 0 ? "+" : ""}${weekDelta} vs last)`}`} />
        <Stat label="Avg. first response" value={duration(m.avgResponseMinutes)} sub="Inquiry → first reply" tone="accent" />
        <Stat label="Contacted" value={m.contacted} sub={`${m.awaiting} awaiting reply`} />
        <Stat label="Appointments booked" value={m.appointmentsBooked} sub="Confirmed or completed" />
        <Stat label="Conversion rate" value={`${(m.conversionRate * 100).toFixed(1)}%`} sub={`${m.won} won of ${m.totalLeads}`} />
        <Stat label="Follow-ups sent" value={m.followupsCompleted} sub="By the agent" />
        <Stat label="Leads recovered" value={m.recovered} sub="Replied after a follow-up" tone="accent" />
        <Stat label="Confirmed revenue" value={money(m.confirmedRevenueCents)} sub="Won jobs, values you entered" tone="ok" />
        <Stat label="Recovered revenue" value={money(m.recoveredRevenueCents)} sub="Confirmed, from recovered leads" tone="ok" />
        <Stat
          label="Estimated pipeline"
          value={<span className="text-muted">{money(m.estimatedPipelineCents)}</span>}
          sub="Estimate: open qualified leads × avg job value"
          hint="This is an estimate, not confirmed revenue. It multiplies open qualified/booked leads by your configured average job value."
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Lead volume" description="New leads and wins by day of inquiry, last 30 days" />
          <div className="p-4">
            {m.totalLeads ? <LeadsTrend data={m.daily} /> : <EmptyState title="No leads yet" description="Share your inquiry form link from Settings to start capturing leads." />}
          </div>
        </Card>
        <Card>
          <CardHeader title="Pipeline" description="Leads by current status" action={<Link href="/app/pipeline" className="text-xs text-muted hover:text-fg">Open →</Link>} />
          <div className="p-4">
            <HBars data={LEAD_STATUSES.map((s) => ({ label: STATUS_LABEL[s], value: m.byStatus[s] ?? 0 }))} />
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Needs attention" description="Leads waiting on you or on the agent's next step" action={<Link href="/app/leads" className="text-xs text-muted hover:text-fg">All leads →</Link>} />
          {attention.length === 0 ? (
            <EmptyState icon={<Sparkles className="size-5" />} title="You're all caught up" description="The agent will surface leads here when they need you." />
          ) : (
            <ul className="divide-y divide-line">
              {attention.map((l) => (
                <li key={l.id}>
                  <Link href={`/app/leads/${l.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-raised/50">
                    <Avatar name={l.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium">{l.name}</span>
                        <UrgencyBadge urgency={l.urgency} />
                        {l.needs_human && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-bad">
                            <AlertTriangle className="size-3" /> Human needed
                          </span>
                        )}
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
          <CardHeader title="Agent activity" description="Live log of what the agent is doing" action={<Link href="/app/activity" className="text-xs text-muted hover:text-fg">View all →</Link>} />
          <ul className="px-4 py-2">
            {events.map((e) => (
              <li key={e.id} className="flex gap-2.5 py-2">
                <EventIcon type={e.type} status={e.status} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] leading-snug text-fg/90">{e.title}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-faint">
                    <Clock className="size-3" /> {timeAgo(e.created_at)}
                  </p>
                </div>
              </li>
            ))}
            {events.length === 0 && <li className="py-6 text-center text-xs text-muted">No activity yet.</li>}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Lead sources" description="Where your inquiries come from" />
        <div className="grid gap-6 p-4 md:grid-cols-2">
          <HBars data={m.bySource.map((s) => ({ label: sourceLabel(s.source), value: s.count }))} />
          <div className="text-[13px] leading-relaxed text-muted">
            <p className="flex items-center gap-1.5 font-medium text-fg"><ArrowUpRight className="size-4 text-accent" />How these numbers are calculated</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              <li><b className="text-fg/80">Confirmed revenue</b> is the sum of job values you entered when marking leads as won.</li>
              <li><b className="text-fg/80">Estimated pipeline</b> multiplies open qualified or booked leads by your average job value ({money(business.avg_job_value_cents)}), set in Settings. It is an estimate.</li>
              <li><b className="text-fg/80">Recovered</b> leads replied only after at least one automated follow-up.</li>
              <li><b className="text-fg/80">Average first response</b> is the time from inquiry to the first message sent{business.is_demo ? " (simulated in demo)" : ""}.</li>
            </ul>
          </div>
        </div>
      </Card>
    </>
  );
}
