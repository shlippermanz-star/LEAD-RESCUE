import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import type { Lead } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { PipelineBoard } from "@/components/pipeline-board";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "Pipeline" };

export default async function Pipeline() {
  const { user, business } = await requireWorkspace();
  const leads = await asUser(user.id, (db) =>
    db.query<Lead>(`select * from leads where business_id = $1 and (status not in ('won','lost') or updated_at > now() - interval '30 days') order by priority_score desc, created_at desc`, [business.id]),
  );
  return (
    <>
      <PageHeader title="Pipeline" description="Drag a lead to change its stage. Won and lost columns show the last 30 days." />
      <div className="-mx-4 overflow-x-auto px-4 pb-4 lg:-mx-8 lg:px-8">
        <PipelineBoard
          leads={leads.map((l) => ({
            id: l.id, name: l.name, status: l.status, summary: l.ai_summary || l.inquiry, priority: l.priority_score, urgency: l.urgency,
            needsHuman: l.needs_human, est: l.estimated_value_cents, won: l.won_value_cents, age: timeAgo(l.created_at),
          }))}
        />
      </div>
    </>
  );
}
