import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { LEAD_STATUSES, STATUS_LABEL, type Lead } from "@/lib/types";
import { Avatar, PageHeader, PriorityMeter, STATUS_COLOR, UrgencyBadge } from "@/components/ui";
import { money, timeAgo } from "@/lib/format";

export const metadata = { title: "Pipeline" };

export default async function Pipeline() {
  const { user, business } = await requireWorkspace();
  const leads = await asUser(user.id, (db) =>
    db.query<Lead>(`select * from leads where business_id = $1 and (status not in ('won','lost') or updated_at > now() - interval '30 days') order by priority_score desc, created_at desc`, [business.id]),
  );
  return (
    <>
      <PageHeader title="Pipeline" description="Open opportunities by stage. Won and lost columns show the last 30 days." />
      <div className="-mx-4 overflow-x-auto px-4 pb-4 lg:-mx-8 lg:px-8">
        <div className="flex min-w-max gap-3">
          {LEAD_STATUSES.map((s) => {
            const col = leads.filter((l) => l.status === s);
            const value = col.reduce((a, l) => a + (s === "won" ? l.won_value_cents ?? 0 : l.estimated_value_cents), 0);
            return (
              <section key={s} className="flex w-[264px] shrink-0 flex-col rounded-lg border border-line bg-surface/60">
                <header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
                  <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />
                  <h2 className="text-[13px] font-medium">{STATUS_LABEL[s]}</h2>
                  <span className="tabular text-[12px] text-faint">{col.length}</span>
                  <span className="tabular ml-auto text-[11px] text-faint" title={s === "won" ? "Confirmed value" : "Estimated value"}>{value ? `${money(value)}${s === "won" ? "" : " est."}` : ""}</span>
                </header>
                <div className="flex max-h-[calc(100dvh-240px)] flex-col gap-2 overflow-y-auto p-2">
                  {col.map((l) => (
                    <Link key={l.id} href={`/app/leads/${l.id}`} className="group rounded-md border border-line bg-bg p-2.5 transition-colors hover:border-line-strong">
                      <div className="flex items-center gap-2">
                        <Avatar name={l.name} className="size-5 text-[9px]" />
                        <span className="truncate text-[13px] font-medium">{l.name}</span>
                        {l.needs_human && <AlertTriangle className="ml-auto size-3.5 shrink-0 text-bad" />}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-muted">{l.ai_summary || l.inquiry}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <PriorityMeter score={l.priority_score} />
                        <UrgencyBadge urgency={l.urgency} />
                        <span className="ml-auto text-[11px] text-faint">{timeAgo(l.created_at)}</span>
                      </div>
                    </Link>
                  ))}
                  {col.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-faint">Empty</p>}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
