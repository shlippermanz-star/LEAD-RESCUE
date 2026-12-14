import Link from "next/link";
import { AlertTriangle, Download, Search, ShieldAlert, Users } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { LEAD_STATUSES, STATUS_LABEL, type Lead } from "@/lib/types";
import { Avatar, ButtonLink, Card, EmptyState, Input, PageHeader, PriorityMeter, Select, StatusBadge, UrgencyBadge, Button, cn } from "@/components/ui";
import { sourceLabel, timeAgo, dateTime } from "@/lib/format";

export const metadata = { title: "Leads" };

const SORTS = {
  newest: "created_at desc",
  oldest: "created_at asc",
  priority: "priority_score desc, created_at desc",
  next_action: "next_action_at asc nulls last",
  name: "name asc",
} as const;

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, business } = await requireWorkspace();
  const q = (sp.q ?? "").trim().slice(0, 100);
  const status = LEAD_STATUSES.includes(sp.status as never) ? sp.status : "";
  const source = (sp.source ?? "").slice(0, 40);
  const urgency = ["low", "normal", "high", "emergency"].includes(sp.urgency ?? "") ? sp.urgency : "";
  const sort = (sp.sort && Object.hasOwn(SORTS, sp.sort) ? sp.sort : "newest") as keyof typeof SORTS; // hasOwn: "constructor" etc. must not pass
  const flagged = sp.flag === "human";

  const { leads, sources, counts } = await asUser(user.id, async (db) => {
    const where = ["business_id = $1"];
    const params: unknown[] = [business.id];
    if (q) {
      params.push(`%${q.replace(/[%_]/g, "\\$&")}%`);
      where.push(`(name ilike $${params.length} or email ilike $${params.length} or phone ilike $${params.length} or inquiry ilike $${params.length} or service_requested ilike $${params.length})`);
    }
    if (status) { params.push(status); where.push(`status = $${params.length}`); }
    if (source) { params.push(source); where.push(`source = $${params.length}`); }
    if (urgency) { params.push(urgency); where.push(`urgency = $${params.length}`); }
    if (flagged) where.push(`needs_human and status not in ('won','lost')`);
    return {
      leads: await db.query<Lead>(`select * from leads where ${where.join(" and ")} order by ${SORTS[sort]} limit 300`, params),
      sources: (await db.query<{ source: string }>(`select distinct source from leads where business_id = $1 order by 1`, [business.id])).map((r) => r.source),
      counts: Object.fromEntries((await db.query<{ status: string; n: number }>(`select status, count(*)::int n from leads where business_id = $1 group by status`, [business.id])).map((r) => [r.status, r.n])),
    };
  });
  const total = Object.values(counts).reduce((a: number, b) => a + Number(b), 0);
  const tab = (s: string, label: string, n: number) => {
    const p = new URLSearchParams({ ...(q && { q }), ...(s && { status: s }), ...(sort !== "newest" && { sort }) });
    return (
      <Link key={s || "all"} href={`/app/leads${p.size ? `?${p}` : ""}`} className={cn("flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12px] transition-colors", status === s && !flagged ? "bg-raised text-fg" : "text-muted hover:text-fg")}>
        {label} <span className="tabular text-faint">{n}</span>
      </Link>
    );
  };

  return (
    <>
      <PageHeader title="Leads" description="Every inquiry, with the agent's analysis and next step." actions={<div className="flex gap-2"><a href="/api/leads/export" download className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-raised px-3 text-[13px] text-muted transition-colors hover:text-fg"><Download className="size-3.5" /> Export CSV</a><ButtonLink href="/app/leads/new" variant="primary">Add lead</ButtonLink></div>} />
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
        {tab("", "All", total)}
        {LEAD_STATUSES.map((s) => tab(s, STATUS_LABEL[s], counts[s] ?? 0))}
      </div>
      <form className="mb-3 flex flex-wrap items-center gap-2" role="search">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-faint" />
          <Input name="q" defaultValue={q} placeholder="Search name, email, phone, inquiry…" className="pl-8" />
        </div>
        {status && <input type="hidden" name="status" value={status} />}
        <Select name="source" defaultValue={source} className="w-auto" aria-label="Source">
          <option value="">All sources</option>
          {sources.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
        </Select>
        <Select name="urgency" defaultValue={urgency} className="w-auto" aria-label="Urgency">
          <option value="">Any urgency</option>
          <option value="emergency">Emergency</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
        </Select>
        <Select name="sort" defaultValue={sort} className="w-auto" aria-label="Sort">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="priority">Highest priority</option><option value="next_action">Next action due</option><option value="name">Name A–Z</option>
        </Select>
        <label className="flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted"><input type="checkbox" name="flag" value="human" defaultChecked={flagged} className="accent-[#ff6b3d]" /> Needs human</label>
        <Button type="submit">Apply</Button>
      </form>

      <Card className="overflow-hidden">
        {leads.length === 0 ? (
          <EmptyState icon={<Users className="size-5" />} title={total ? "No leads match these filters" : "No leads yet"} description={total ? "Try clearing the search or filters." : `Share your inquiry form (${business.slug}) or add a lead manually.`} />
        ) : (
          <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[860px] text-left text-[13px]">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Service</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Priority</th>
                  <th className="px-3 py-2.5 font-medium">Source</th>
                  <th className="px-3 py-2.5 font-medium">Next action</th>
                  <th className="px-4 py-2.5 text-right font-medium">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {leads.map((l) => (
                  <tr key={l.id} className="group relative transition-colors hover:bg-raised/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/app/leads/${l.id}`} className="flex items-center gap-2.5 after:absolute after:inset-0">
                        <Avatar name={l.name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span className="truncate">{l.name}</span>
                            {l.needs_human && <AlertTriangle className="size-3.5 text-bad" aria-label="Needs human" />}
                            {l.injection_flag && <ShieldAlert className="size-3.5 text-warn" aria-label="Suspicious content" />}
                          </div>
                          <div className="max-w-64 truncate text-xs text-faint">{l.ai_summary || l.inquiry}</div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-muted"><div className="flex flex-wrap items-center gap-1.5 [&>span:first-child]:whitespace-nowrap">{l.service_requested || "—"} <UrgencyBadge urgency={l.urgency} /></div></td>
                    <td className="px-3 py-2.5"><StatusBadge status={l.status} /></td>
                    <td className="px-3 py-2.5"><PriorityMeter score={l.priority_score} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted">{sourceLabel(l.source)}</td>
                    <td className="max-w-52 px-3 py-2.5 text-xs text-muted">
                      <div className="truncate">{l.opted_out ? "Opted out — no contact" : l.next_action || "—"}</div>
                      {l.next_action_at && <div className="text-[11px] text-faint">{dateTime(l.next_action_at, business.timezone)}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-faint" title={dateTime(l.created_at, business.timezone)}>{timeAgo(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line md:hidden">
            {leads.map((l) => (
              <li key={l.id}>
                <Link href={`/app/leads/${l.id}`} className="flex gap-3 px-4 py-3 active:bg-raised/40">
                  <Avatar name={l.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium">{l.name}</span>
                      {l.needs_human && <AlertTriangle className="size-3.5 shrink-0 text-bad" aria-label="Needs human" />}
                      {l.injection_flag && <ShieldAlert className="size-3.5 shrink-0 text-warn" aria-label="Suspicious content" />}
                      <span className="ml-auto shrink-0 text-[11px] text-faint">{timeAgo(l.created_at)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{l.ai_summary || l.inquiry}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={l.status} />
                      <UrgencyBadge urgency={l.urgency} />
                      <span className="text-[11px] text-faint">{l.service_requested}</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          </>
        )}
      </Card>
      <p className="mt-2 text-[11px] text-faint">Showing {leads.length} lead{leads.length === 1 ? "" : "s"}.</p>
    </>
  );
}
