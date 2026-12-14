import Link from "next/link";
import { AlertTriangle, Inbox as InboxIcon, ShieldAlert } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import type { Message } from "@/lib/types";
import { Avatar, Card, EmptyState, PageHeader, StatusBadge, UrgencyBadge } from "@/components/ui";
import { ApprovalCard } from "@/components/approval-card";
import { timeAgo } from "@/lib/format";
import type { LeadStatus, Urgency } from "@/lib/types";

export const metadata = { title: "Approvals" };

export default async function Inbox() {
  const { user, business, settings } = await requireWorkspace();
  const items = await asUser(user.id, (db) =>
    db.query<Message & { lead_name: string; lead_status: LeadStatus; urgency: Urgency; inquiry: string; injection_flag: boolean; needs_human: boolean; human_reason: string | null; last_inbound: string | null }>(
      `select m.*, l.name as lead_name, l.status as lead_status, l.urgency, l.inquiry, l.injection_flag, l.needs_human, l.human_reason,
         (select body from messages i where i.lead_id = l.id and i.direction = 'inbound' order by created_at desc limit 1) as last_inbound
       from messages m join leads l on l.id = m.lead_id
       where m.business_id = $1 and m.status = 'pending_approval'
       order by case l.urgency when 'emergency' then 0 when 'high' then 1 else 2 end, m.created_at asc`,
      [business.id],
    ),
  );
  return (
    <>
      <PageHeader
        title="Approvals"
        description={
          settings.auto_send_enabled
            ? "Automatic sending is on. Only drafts that were flagged, or that your settings require approval for, appear here."
            : "Approval-first mode: nothing is sent to a customer until you approve it here."
        }
      />
      {items.length === 0 ? (
        <Card><EmptyState icon={<InboxIcon className="size-5" />} title="Nothing to approve" description="New drafts from the agent will appear here." /></Card>
      ) : (
        <div className="space-y-5">
          {items.map((m) => (
            <div key={m.id} className="grid gap-3 lg:grid-cols-[280px_1fr]">
              <Link href={`/app/leads/${m.lead_id}`} className="block rounded-lg border border-line bg-surface p-3 transition-colors hover:border-line-strong">
                <div className="flex items-center gap-2">
                  <Avatar name={m.lead_name} />
                  <span className="truncate text-[13px] font-medium">{m.lead_name}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={m.lead_status} /><UrgencyBadge urgency={m.urgency} />
                  {m.injection_flag && <span className="inline-flex items-center gap-1 rounded-md border border-bad/30 bg-bad/10 px-1.5 py-0.5 text-[11px] text-bad"><ShieldAlert className="size-3" /> Manipulation attempt</span>}
                  {m.needs_human && !m.injection_flag && <span className="inline-flex items-center gap-1 rounded-md border border-bad/30 bg-bad/10 px-1.5 py-0.5 text-[11px] text-bad"><AlertTriangle className="size-3" /> Human needed</span>}
                </div>
                {m.needs_human && m.human_reason && <p className="mt-2 text-[11px] leading-snug text-bad/90">{m.human_reason}</p>}
                <p className="mt-2 line-clamp-4 text-[12px] leading-snug text-muted">“{m.last_inbound ?? m.inquiry}”</p>
                <p className="mt-2 text-[11px] text-faint">Drafted {timeAgo(m.created_at)}</p>
              </Link>
              <ApprovalCard id={m.id} subject={m.subject} body={m.body} flags={m.guardrail_flags} aiMode={m.ai_mode} kind={m.kind} isDemo={business.is_demo} emergencyStop={settings.emergency_stop} compact />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
