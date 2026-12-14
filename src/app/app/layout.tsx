import Link from "next/link";
import { FlaskConical, OctagonAlert } from "lucide-react";
import { listWorkspaces, requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { Sidebar } from "@/components/nav";
import { Topbar } from "@/components/topbar";
import { LiveRefresh } from "@/components/live-refresh";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, business, settings } = await requireWorkspace();
  const { counts, notifications } = await asUser(user.id, async (db) => ({
    counts: (
      await db.query<{ approvals: number; human: number; queued: number; next_run: string | null }>(
        `select (select count(*)::int from messages where business_id = $1 and status = 'pending_approval') as approvals,
                (select count(*)::int from leads where business_id = $1 and needs_human and status not in ('won','lost')) as human,
                (select count(*)::int from jobs where business_id = $1 and status = 'queued') as queued,
                (select min(run_at)::text from jobs where business_id = $1 and status = 'queued') as next_run`,
        [business.id],
      )
    )[0],
    notifications: (
      await db.query<{ id: string; title: string; lead_id: string | null; created_at: Date }>(
        `select e.id, e.title, e.lead_id, e.created_at from agent_events e
         where e.business_id = $1 and e.status = 'action_required' and e.created_at > now() - interval '7 days'
           and (e.lead_id is null or exists (select 1 from leads l where l.id = e.lead_id and l.status not in ('won','lost')))
         order by e.created_at desc limit 8`,
        [business.id],
      )
    ).map((n) => ({ ...n, created_at: new Date(n.created_at).toISOString() })),
  }));
  const workspaces = (await listWorkspaces(user.id)).map((w) => ({ id: w.id, name: w.name, role: w.role }));
  const agentState = settings.emergency_stop ? "stopped" : settings.agent_paused ? "paused" : "running";
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-fg focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-bg">Skip to content</a>
      <Sidebar business={business.name} counts={counts} isDemo={business.is_demo} agentState={agentState} queued={counts.queued} nextRun={counts.next_run} />
      <div className="lg:pl-60">
        <Topbar email={user.email} agentState={agentState} notifications={notifications} isDemo={business.is_demo} queued={counts.queued} workspaces={workspaces} currentWorkspace={business.id} />
        {business.is_demo && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-white/[0.015] px-4 py-2 text-[12px] text-muted lg:px-8">
            <FlaskConical className="size-3.5 text-violet" aria-hidden />
            <span className="font-medium text-fg/90">Demo workspace.</span>
            <span>All data here is fictional and AI actions are simulated. No real emails are ever sent.</span>
            <Link href="/app/demo" className="ml-auto font-medium text-fg/90 underline-offset-4 hover:underline">Try the live agent demo →</Link>
          </div>
        )}
        {settings.emergency_stop && (
          <div className="flex items-center gap-2 border-b border-bad/30 bg-bad/10 px-4 py-2 text-[12px] text-bad lg:px-8">
            <OctagonAlert className="size-3.5" />
            <span className="font-medium">Emergency stop is active.</span> No automated or approved messages will be sent.
            <Link href="/app/activity" className="ml-auto font-medium hover:underline">Manage →</Link>
          </div>
        )}
        <main id="main" tabIndex={-1} className="outline-none mx-auto max-w-[1320px] px-4 py-6 lg:px-8 lg:py-8 animate-fade-in">{children}</main>
        <LiveRefresh seconds={20} />
      </div>
    </div>
  );
}
