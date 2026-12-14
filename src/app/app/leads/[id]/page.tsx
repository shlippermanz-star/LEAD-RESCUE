import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, CalendarClock, FlaskConical, Lock, Mail, Pencil, Phone, ShieldAlert, Trash2 } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { roleIn } from "@/lib/team/invitations";
import { asService, asUser } from "@/lib/db/client";
import type { AgentEvent, Appointment, Lead, LeadNote, Message } from "@/lib/types";
import { LEAD_STATUSES, STATUS_LABEL } from "@/lib/types";
import { Avatar, Badge, Card, CardHeader, Input, MessageStatusBadge, PriorityMeter, Select, StatusBadge, Textarea, UrgencyBadge, Button } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { ApprovalCard } from "@/components/approval-card";
import { EventIcon } from "@/components/event-icon";
import { addLeadNoteAction, confirmAppointmentAction, deleteLeadAction, deleteLeadNoteAction, updateLeadDetailsAction, demoReplyAction, resolveHumanAction, sendManualMessageAction, updateAppointmentAction, updateLeadStatusAction } from "../../actions";
import { DEMO_REPLIES } from "@/lib/demo/seed";
import { dateTime, money, sourceLabel, timeAgo } from "@/lib/format";

export const metadata = { title: "Lead" };

/** Request-time check (server component): has this appointment's start time already passed? */
function isPast(d: Date | string): boolean {
  return new Date(d).getTime() <= Date.now();
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { user, business, settings } = await requireWorkspace();
  const role = await roleIn(user.id, business.id);
  const isAdmin = role === "owner" || role === "admin";
  const data = await asUser(user.id, async (db) => {
    const lead = (await db.query<Lead>(`select * from leads where id = $1 and business_id = $2`, [id, business.id]))[0];
    if (!lead) return null;
    return {
      lead,
      messages: await db.query<Message>(`select * from messages where lead_id = $1 order by created_at asc`, [id]),
      events: await db.query<AgentEvent>(`select * from agent_events where lead_id = $1 order by created_at desc limit 40`, [id]),
      appts: await db.query<Appointment>(`select * from appointments where lead_id = $1 order by starts_at desc`, [id]),
      notes: await db.query<LeadNote>(`select * from lead_notes where lead_id = $1 order by created_at desc limit 100`, [id]),
    };
  });
  if (!data) notFound();
  const { lead, messages, events, appts, notes } = data;
  // Author names: emails live in auth.users (service role only). Restricted to members of this business.
  const authorIds = [...new Set(notes.map((n) => n.author_id).filter((a): a is string => Boolean(a) && a !== user.id))];
  const authors = new Map(authorIds.length
    ? (await asService((db) => db.query<{ id: string; email: string }>(
        `select u.id, u.email from auth.users u join memberships m on m.user_id = u.id and m.business_id = $1 where u.id = any($2::uuid[])`, [business.id, authorIds]))).map((r) => [r.id, r.email])
    : []);
  const tz = business.timezone;

  return (
    <>
      <Link href="/app/leads" className="mb-4 inline-flex items-center gap-1 text-xs text-muted hover:text-fg"><ArrowLeft className="size-3.5" /> All leads</Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
        <Avatar name={lead.name} className="size-10 text-sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-[32px] leading-[1.08]">{lead.name}</h1>
            <StatusBadge status={lead.status} />
            <UrgencyBadge urgency={lead.urgency} />
            {lead.is_demo && <Badge tone="violet">Demo data</Badge>}
            {lead.opted_out && <Badge tone="bad">Opted out</Badge>}
            {lead.recovered && <Badge tone="accent">Recovered by follow-up</Badge>}
          </div>
          <p className="mt-1 text-[13px] text-muted">{lead.service_requested || "Service not identified yet"} · {sourceLabel(lead.source)} · received {timeAgo(lead.created_at)}</p>
        </div>
      </div>

      {lead.needs_human && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-bad/30 bg-bad/[0.07] px-4 py-3">
          <AlertTriangle className="size-4 text-bad" />
          <div className="flex-1 text-[13px]"><span className="font-medium text-bad">Human attention needed.</span> <span className="text-fg/80">{lead.human_reason}</span></div>
          <ActionForm action={resolveHumanAction} showMessage={false}><input type="hidden" name="leadId" value={lead.id} /><Submit size="sm">Mark handled</Submit></ActionForm>
        </div>
      )}
      {lead.injection_flag && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/[0.06] px-4 py-2.5 text-[12px] text-warn">
          <ShieldAlert className="size-4" /> This customer&apos;s message contained instructions aimed at the AI (e.g. to change its behaviour or reveal data). The agent ignored them and every draft for this lead requires approval.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="AI summary" description="What the agent understood from the conversation" />
            <p className="px-4 py-3 text-[13px] leading-relaxed text-fg/90">{lead.ai_summary || "The agent hasn't analysed this lead yet."}</p>
          </Card>

          <Card>
            <CardHeader title="Conversation" description={`${messages.length} message${messages.length === 1 ? "" : "s"} · email`} />
            <ol className="space-y-4 p-4">
              {messages.map((m) =>
                m.status === "pending_approval" ? (
                  <li key={m.id}>
                    <ApprovalCard id={m.id} subject={m.subject} body={m.body} flags={m.guardrail_flags} aiMode={m.ai_mode} kind={m.kind} isDemo={business.is_demo} emergencyStop={settings.emergency_stop} />
                  </li>
                ) : (
                  <li key={m.id} className={m.direction === "inbound" ? "pr-8" : "pl-8"}>
                    <div className={m.direction === "inbound" ? "rounded-lg border border-line bg-bg p-3" : "rounded-lg border border-line bg-raised/60 p-3"}>
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                        <span className="font-medium text-muted">{m.direction === "inbound" ? lead.name : m.kind === "manual" ? "You" : `${business.name} (agent)`}</span>
                        <span>{dateTime(m.created_at, tz)}</span>
                        {m.direction === "outbound" && <MessageStatusBadge status={m.status} sendFailed={Boolean(m.meta?.send_failed)} />}
                        {m.kind !== "customer" && m.kind !== "manual" && m.direction === "outbound" && <span className="capitalize">{m.kind}</span>}
                      </div>
                      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg/90">{m.body}</p>
                      {m.error && m.status !== "simulated" && <p className="mt-2 text-[11px] text-bad">{m.error}</p>}
                    </div>
                  </li>
                ),
              )}
            </ol>
            {!lead.opted_out && (
              <ActionForm action={sendManualMessageAction} resetOnSuccess className="border-t border-line p-4">
                <input type="hidden" name="leadId" value={lead.id} />
                <Textarea name="body" rows={3} placeholder={`Write a reply to ${lead.name.split(" ")[0]} yourself…`} required />
                <div className="mt-2 flex items-center gap-2">
                  <Submit size="sm" disabled={settings.emergency_stop} pendingText="Sending…">Send reply</Submit>
                  <span className="text-[11px] text-faint">{business.is_demo ? "Demo: recorded, not sent." : "Sent from your configured email provider."}</span>
                </div>
              </ActionForm>
            )}
          </Card>

          <Card>
            <CardHeader title={<span className="flex items-center gap-1.5"><Lock className="size-3.5 text-faint" aria-hidden /> Team notes</span>} description="Private to your team. Never sent to the customer or shown to the AI." />
            <ActionForm action={addLeadNoteAction} resetOnSuccess className="space-y-2 border-b border-line p-4">
              <input type="hidden" name="leadId" value={lead.id} />
              <Textarea name="body" rows={2} maxLength={2000} placeholder="e.g. Gate code 4412, dog in the yard, prefers mornings" aria-label="New team note" required />
              <Submit size="sm" pendingText="Saving…">Add note</Submit>
            </ActionForm>
            {notes.length === 0 ? (
              <p className="px-4 py-3 text-[12px] text-muted">No notes yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {notes.map((n) => (
                  <li key={n.id} className="px-4 py-3">
                    <div className="mb-1 flex items-center gap-2 text-[11px] text-faint">
                      <span className="font-medium text-muted">{n.author_id === user.id ? "You" : (n.author_id && authors.get(n.author_id)) || "Former teammate"}</span>
                      <span>{dateTime(n.created_at, tz)}</span>
                      {(n.author_id === user.id || isAdmin) && (
                        <ActionForm action={deleteLeadNoteAction} showMessage={false} className="ml-auto"><input type="hidden" name="noteId" value={n.id} /><Submit size="sm" variant="ghost" aria-label={`Delete note from ${dateTime(n.created_at, tz)}`}>Delete</Submit></ActionForm>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg/90">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {business.is_demo && !lead.opted_out && (
            <Card className="border-violet/25">
              <CardHeader title={<span className="flex items-center gap-1.5 text-violet"><FlaskConical className="size-3.5" /> Simulate a customer reply</span>} description="Demo only: pretend the customer answered and watch the agent react." />
              <ActionForm action={demoReplyAction} resetOnSuccess className="space-y-2 p-4">
                <input type="hidden" name="leadId" value={lead.id} />
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_REPLIES.map((r) => (
                    <button key={r.id} name="preset" value={r.id} className="rounded border border-line bg-raised px-2 py-1 text-[12px] text-muted hover:border-violet/40 hover:text-fg">{r.label}</button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input name="body" placeholder="…or type a custom reply and press Enter" />
                  <Submit size="md" pendingText="Agent working…">Send</Submit>
                </div>
              </ActionForm>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" />
            <dl className="space-y-2.5 px-4 py-3 text-[13px]">
              <div className="flex items-center gap-2"><dt><Mail className="size-3.5 text-faint" aria-hidden /><span className="sr-only">Email</span></dt><dd className="min-w-0 truncate">{lead.email && !lead.is_demo ? <a href={`mailto:${lead.email}`} className="truncate hover:text-fg hover:underline">{lead.email}</a> : <span className="truncate">{lead.email || "—"}</span>}</dd></div>
              <div className="flex items-center gap-2"><dt><Phone className="size-3.5 text-faint" aria-hidden /><span className="sr-only">Phone</span></dt><dd>{lead.phone && !lead.is_demo ? <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="hover:text-fg hover:underline">{lead.phone}</a> : <span>{lead.phone || "—"}</span>}</dd></div>
              <div className="flex justify-between gap-2 pt-1"><dt className="text-muted">Priority</dt><dd><PriorityMeter score={lead.priority_score} /></dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted">Intent</dt><dd className="capitalize">{lead.intent.replace(/_/g, " ") || "—"}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted">Est. value</dt><dd className="tabular">{money(lead.estimated_value_cents)} <span className="text-[11px] text-faint">est.</span></dd></div>
              {lead.won_value_cents !== null && <div className="flex justify-between gap-2"><dt className="text-muted">Won value</dt><dd className="tabular text-ok">{money(lead.won_value_cents)}</dd></div>}
              <div className="flex justify-between gap-2"><dt className="text-muted">Follow-ups sent</dt><dd className="tabular">{lead.followup_count} / {settings.max_followups}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted">First response</dt><dd>{lead.first_response_at ? timeAgo(lead.first_response_at) : "—"}</dd></div>
              {lead.lost_reason && <div className="flex justify-between gap-2"><dt className="text-muted">Lost reason</dt><dd className="text-right">{lead.lost_reason}</dd></div>}
            </dl>
            <details className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-2.5 text-[12px] text-muted hover:text-fg"><Pencil className="size-3" aria-hidden /> Edit contact details</summary>
              <ActionForm action={updateLeadDetailsAction} className="space-y-2 px-4 pb-4">
                <input type="hidden" name="leadId" value={lead.id} />
                <Input name="name" defaultValue={lead.name} maxLength={120} aria-label="Customer name" required />
                <Input name="email" type="email" defaultValue={lead.email} maxLength={200} aria-label="Customer email" required />
                <Input name="phone" defaultValue={lead.phone} maxLength={40} aria-label="Customer phone" placeholder="Phone (optional)" />
                <Input name="service" defaultValue={lead.service_requested} maxLength={120} aria-label="Service requested" placeholder="Service requested" />
                <Submit size="sm" className="w-full">Save details</Submit>
              </ActionForm>
            </details>
            <div className="border-t border-line px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-faint">Next action</p>
              <p className="mt-1 text-[13px]">{lead.opted_out ? "None — customer opted out" : lead.next_action || "None scheduled"}</p>
              {lead.next_action_at && !lead.opted_out && <p className="text-[11px] text-muted">{dateTime(lead.next_action_at, tz)} ({timeAgo(lead.next_action_at)})</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Update status" />
            <ActionForm action={updateLeadStatusAction} className="space-y-2 p-4">
              <input type="hidden" name="leadId" value={lead.id} />
              <Select name="status" defaultValue={lead.status} aria-label="Status">
                {LEAD_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </Select>
              <Input name="wonValue" type="number" min={0} step="1" placeholder="Job value if won ($)" aria-label="Won value" />
              <Input name="lostReason" placeholder="Reason if lost (optional)" aria-label="Lost reason" />
              <Submit size="sm" className="w-full">Save</Submit>
            </ActionForm>
          </Card>

          <Card>
            <CardHeader title="Appointments" />
            <div className="space-y-2 p-4">
              {appts.length === 0 && <p className="text-[12px] text-muted">None yet. The agent offers real open slots when the customer wants to book.</p>}
              {appts.map((a) => (
                <div key={a.id} className="rounded-md border border-line p-2.5">
                  <div className="flex items-center gap-2 text-[13px]"><CalendarClock className="size-3.5 text-faint" /> {dateTime(a.starts_at, tz)}</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone={a.status === "held" ? "warn" : a.status === "confirmed" ? "accent" : a.status === "completed" ? "ok" : "neutral"}>{a.status === "held" ? (isPast(a.starts_at) ? "Held — time passed" : "Held — not confirmed") : a.status.charAt(0).toUpperCase() + a.status.slice(1)}</Badge>
                    {a.status === "held" && isPast(a.starts_at) && (
                      <ActionForm action={updateAppointmentAction} showMessage={false} className="ml-auto"><input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="status" value="cancelled" /><Submit size="sm">Cancel hold</Submit></ActionForm>
                    )}
                    {a.status === "held" && !isPast(a.starts_at) && (
                      <ActionForm action={confirmAppointmentAction} showMessage={false} className="ml-auto"><input type="hidden" name="appointmentId" value={a.id} /><Submit size="sm" variant="primary">Confirm</Submit></ActionForm>
                    )}
                    {a.status === "confirmed" && (
                      <ActionForm action={updateAppointmentAction} showMessage={false} className="ml-auto"><input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="status" value="completed" /><Submit size="sm">Mark done</Submit></ActionForm>
                    )}
                    {(a.status === "confirmed" || (a.status === "held" && !isPast(a.starts_at))) && (
                      <ActionForm action={updateAppointmentAction} showMessage={false}><input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="status" value="cancelled" /><Submit size="sm" variant="ghost" aria-label={`Cancel appointment on ${dateTime(a.starts_at, tz)}`}>Cancel</Submit></ActionForm>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Agent timeline" />
            <ol className="max-h-96 space-y-2.5 overflow-y-auto px-4 py-3">
              {events.map((e) => (
                <li key={e.id} className="flex gap-2.5">
                  <EventIcon type={e.type} status={e.status} />
                  <div className="min-w-0">
                    <p className="text-[12px] leading-snug">{e.title}</p>
                    <p className="text-[11px] text-faint">{dateTime(e.created_at, tz)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {isAdmin && (
            <form action={deleteLeadAction}>
              <input type="hidden" name="leadId" value={lead.id} />
              <Button variant="ghost" size="sm" className="text-faint hover:text-bad"><Trash2 className="size-3.5" /> Delete lead and its data</Button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
