import Link from "next/link";
import { FlaskConical, OctagonAlert } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { Sidebar } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, business, settings } = await requireWorkspace();
  const [counts] = await asUser(user.id, (db) =>
    db.query<{ approvals: number; human: number }>(
      `select (select count(*)::int from messages where business_id = $1 and status = 'pending_approval') as approvals,
              (select count(*)::int from leads where business_id = $1 and needs_human and status not in ('won','lost')) as human`,
      [business.id],
    ),
  );
  const agentState = settings.emergency_stop ? "stopped" : settings.agent_paused ? "paused" : "running";
  return (
    <div className="min-h-dvh">
      <Sidebar business={business.name} counts={counts} isDemo={business.is_demo} agentState={agentState} />
      <div className="lg:pl-60">
        {business.is_demo && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-violet/20 bg-violet/[0.06] px-4 py-2 text-[12px] text-violet lg:px-8">
            <FlaskConical className="size-3.5" />
            <span className="font-medium">Demo workspace.</span>
            <span className="text-violet/80">All data here is fictional and AI actions are simulated. No real emails are ever sent.</span>
            <Link href="/app/demo" className="ml-auto font-medium underline-offset-2 hover:underline">Try the live agent demo →</Link>
          </div>
        )}
        {settings.emergency_stop && (
          <div className="flex items-center gap-2 border-b border-bad/30 bg-bad/10 px-4 py-2 text-[12px] text-bad lg:px-8">
            <OctagonAlert className="size-3.5" />
            <span className="font-medium">Emergency stop is active.</span> No automated or approved messages will be sent.
            <Link href="/app/activity" className="ml-auto font-medium hover:underline">Manage →</Link>
          </div>
        )}
        <main className="mx-auto max-w-[1280px] px-4 py-6 lg:px-8 lg:py-8 animate-fade-in">{children}</main>
      </div>
    </div>
  );
}
