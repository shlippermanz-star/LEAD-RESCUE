import Link from "next/link";
import { OctagonX, Pause, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { roleIn } from "@/lib/team/invitations";
import { asUser } from "@/lib/db/client";
import type { AgentEvent, Job } from "@/lib/types";
import { Badge, Card, CardHeader, PageHeader, cn } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { EventIcon } from "@/components/event-icon";
import { retryJobAction, runAgentNowAction, setAgentStateAction } from "../actions";
import { dateTime, timeAgo } from "@/lib/format";

const AUDIT_LABEL: Record<string, string> = {
  "appointment.confirmed": "Confirmed an appointment",
  "appointment.created": "Added an appointment",
  "billing.checkout_completed": "Subscription started",
  "business.updated": "Updated business profile",
  "agent.settings_updated": "Changed agent settings",
  "agent.autosend_authorized": "Authorised automatic sending",
  "agent.pause": "Paused the agent",
  "agent.resume": "Resumed the agent",
  "agent.stop": "Emergency stop",
  "agent.unstop": "Lifted emergency stop",
  "appointment.cancelled": "Cancelled an appointment",
  "appointment.completed": "Marked an appointment completed",
  "lead.created": "Added a lead",
  "lead.deleted": "Deleted a lead",
  "lead.opted_out": "Customer opted out",
  "lead.status_changed": "Changed a lead's status",
  "message.approved": "Approved a draft",
  "message.manual": "Sent a manual reply",
  "message.rejected": "Discarded a draft",
};

export const metadata = { title: "Agent activity" };

const FILTERS = [
  ["", "All"],
  ["action_required", "Needs you"],
  ["warning", "Warnings"],
  ["error", "Errors"],
  ["success", "Completed"],
] as const;

const JOB_LABEL: Record<string, string> = { process_new_lead: "Analyse new lead", process_reply: "Handle customer reply", send_followup: "Follow-up", send_message: "Send email" };

export default async function Activity({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { user, business, settings } = await requireWorkspace();
  const role = await roleIn(user.id, business.id);
  const isAdmin = role === "owner" || role === "admin";
  const sp = await searchParams;
  const status = FILTERS.some(([k]) => k === sp.status) ? sp.status ?? "" : "";
  const { events, jobs, stats, audit } = await asUser(user.id, async (db) => ({
    events: await db.query<AgentEvent & { lead_name: string | null }>(
      `select e.*, l.name as lead_name from agent_events e left join leads l on l.id = e.lead_id where e.business_id = $1 ${status ? "and e.status = $2" : ""} order by e.created_at desc limit 100`,
      status ? [business.id, status] : [business.id],
    ),
    jobs: await db.query<Job & { lead_name: string | null }>(
      `select j.*, l.name as lead_name from jobs j left join leads l on l.id = j.lead_id where j.business_id = $1
       order by case j.status when 'running' then 0 when 'failed' then 1 when 'queued' then 2 else 3 end, coalesce(j.finished_at, j.run_at) desc limit 25`,
      [business.id],
    ),
    stats: (await db.query<Record<string, number>>(
      `select count(*) filter (where status='queued')::int queued, count(*) filter (where status='running')::int running,
              count(*) filter (where status='failed')::int failed, count(*) filter (where status='succeeded' and finished_at > now() - interval '24 hours')::int done24
       from jobs where business_id = $1`,
      [business.id],
    ))[0],
    audit: await db.query<{ id: string; action: string; actor_type: string; created_at: Date }>(`select id, action, actor_type, created_at from audit_logs where business_id = $1 order by created_at desc limit 12`, [business.id]),
  }));
  const state = settings.emergency_stop ? "stopped" : settings.agent_paused ? "paused" : "running";

  return (
    <>
      <PageHeader title="Agent activity" description="Everything the agent detects, decides and does, with full execution history." />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card className={cn(state === "stopped" && "border-bad/40")}>
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className={cn("flex size-10 items-center justify-center rounded-lg", state === "running" ? "bg-ok/10 text-ok" : state === "paused" ? "bg-warn/10 text-warn" : "bg-bad/10 text-bad")}>
                  {state === "running" ? <Play className="size-5" /> : state === "paused" ? <Pause className="size-5" /> : <OctagonX className="size-5" />}
                </span>
                <div>
                  <p className="text-[14px] font-medium">{state === "running" ? "Agent is running" : state === "paused" ? "Agent is paused" : "Emergency stop active"}</p>
                  <p className="text-[12px] text-muted">
                    {state === "running"
                      ? settings.auto_send_enabled ? "Auto-send is authorised for clean drafts." : "Approval-first: drafts wait for you before sending."
                      : state === "paused" ? "Background tasks are on hold. Nothing new will be processed." : "No outbound message can be sent, even if approved."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                {state === "running" && <ActionForm action={setAgentStateAction} showMessage={false}><input type="hidden" name="op" value="pause" /><Submit size="sm"><Pause className="size-3.5" /> Pause</Submit></ActionForm>}
                {state === "paused" && <ActionForm action={setAgentStateAction} showMessage={false}><input type="hidden" name="op" value="resume" /><Submit size="sm"><Play className="size-3.5" /> Resume</Submit></ActionForm>}
                {state !== "stopped" ? (
                  <ActionForm action={setAgentStateAction} showMessage={false}><input type="hidden" name="op" value="stop" /><Submit size="sm" variant="danger"><OctagonX className="size-3.5" /> Emergency stop</Submit></ActionForm>
                ) : (
                  isAdmin
                    ? <ActionForm action={setAgentStateAction} showMessage={false}><input type="hidden" name="op" value="unstop" /><Submit size="sm">Lift emergency stop</Submit></ActionForm>
                    : <span className="text-[12px] text-muted">Only the owner or an admin can lift the stop.</span>
                )}
                <ActionForm action={runAgentNowAction} className="contents"><Submit size="sm" variant="ghost" disabled={state !== "running"} pendingText="Running…"><RefreshCw className="size-3.5" /> Run now</Submit></ActionForm>
              </div>
            </div>
            <div className="grid grid-cols-4 divide-x divide-line border-t border-line text-center">
              {[["Queued", stats.queued], ["Running", stats.running], ["Done (24h)", stats.done24], ["Failed", stats.failed]].map(([l, v]) => (
                <div key={l as string} className="py-2.5">
                  <div className={cn("tabular text-[17px] font-semibold", l === "Failed" && Number(v) > 0 && "text-bad")}>{v}</div>
                  <div className="text-[11px] text-faint">{l}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Activity feed"
              action={
                <div className="flex gap-1">
                  {FILTERS.map(([k, l]) => (
                    <Link key={k} href={k ? `/app/activity?status=${k}` : "/app/activity"} className={cn("rounded px-2 py-1 text-[11px]", status === k ? "bg-raised text-fg" : "text-muted hover:text-fg")}>{l}</Link>
                  ))}
                </div>
              }
            />
            <ol className="divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3 px-4 py-2.5">
                  <EventIcon type={e.type} status={e.status} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-snug">{e.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                      <span title={dateTime(e.created_at, business.timezone)}>{timeAgo(e.created_at)}</span>
                      <span className="font-mono">{e.type}</span>
                      {e.lead_id && e.lead_name && <Link href={`/app/leads/${e.lead_id}`} className="text-muted hover:text-fg">{e.lead_name} →</Link>}
                      {typeof e.detail?.aiMode === "string" && <span>AI: {String(e.detail.aiMode)}</span>}
                    </p>
                  </div>
                  {e.status === "action_required" && <Badge tone="accent">Needs you</Badge>}
                  {e.status === "error" && <Badge tone="bad">Error</Badge>}
                </li>
              ))}
              {events.length === 0 && <li className="px-4 py-10 text-center text-[13px] text-muted">No events.</li>}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Background tasks" description="Scheduled jobs with retries and duplicate protection" />
            <ul className="divide-y divide-line">
              {jobs.map((j) => (
                <li key={j.id} className="px-4 py-2.5 text-[12px]">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{JOB_LABEL[j.type] ?? j.type}</span>
                    <Badge tone={j.status === "failed" ? "bad" : j.status === "succeeded" ? "ok" : j.status === "running" ? "info" : j.status === "cancelled" ? "neutral" : "warn"} className="ml-auto">{j.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-faint">
                    {j.lead_name ?? "—"} · {j.status === "queued" ? `runs ${timeAgo(j.run_at)}` : j.finished_at ? timeAgo(j.finished_at) : timeAgo(j.created_at)} · attempt {j.attempts}/{j.max_attempts}
                  </div>
                  {j.last_error && j.status !== "succeeded" && <p className="mt-1 truncate text-[11px] text-bad/90" title={j.last_error}>{j.last_error}</p>}
                  {j.status === "failed" && (
                    <ActionForm action={retryJobAction} showMessage={false} className="mt-1.5"><input type="hidden" name="jobId" value={j.id} /><Submit size="sm">Retry</Submit></ActionForm>
                  )}
                </li>
              ))}
              {jobs.length === 0 && <li className="px-4 py-6 text-center text-[12px] text-muted">No tasks yet.</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-ok" /> Audit log</span>} description="Who did what, for accountability" />
            <ul className="divide-y divide-line">
              {audit.map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-4 py-2 text-[12px]">
                  <span className="text-fg/85">{Object.hasOwn(AUDIT_LABEL, a.action) ? AUDIT_LABEL[a.action] : a.action}</span>
                  <span className="ml-auto whitespace-nowrap text-[11px] text-faint">{a.actor_type === "user" ? "You" : a.actor_type === "agent" ? "Agent" : "System"} · {timeAgo(a.created_at)}</span>
                </li>
              ))}
              {audit.length === 0 && <li className="px-4 py-6 text-center text-[12px] text-muted">No owner actions yet. Approvals, edits, status changes and settings changes are recorded here.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
