import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import type { Appointment } from "@/lib/types";
import { ButtonLink, Card, CardHeader, Field, Input, PageHeader, cn } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { confirmAppointmentAction, createAppointmentAction } from "../actions";
import { zonedParts, zonedTimeToUtc } from "@/lib/agent/scheduling";

export const metadata = { title: "Calendar" };

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export default async function Calendar({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { user, business } = await requireWorkspace();
  const tz = business.timezone;
  const offset = Math.max(-52, Math.min(52, Number((await searchParams).week ?? 0) || 0));
  const today = zonedParts(new Date(), tz);
  const todayUtc = new Date(Date.UTC(today.year, today.month - 1, today.day));
  const dow = (todayUtc.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(todayUtc.getTime() + (offset * 7 - dow) * 86400_000);
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 86400_000));
  const start = zonedTimeToUtc(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate(), 0, 0, tz);
  const end = new Date(start.getTime() + 7 * 86400_000);
  const appts = await asUser(user.id, (db) =>
    db.query<Appointment & { lead_name: string | null }>(
      `select a.*, l.name as lead_name from appointments a left join leads l on l.id = a.lead_id where a.business_id = $1 and a.starts_at >= $2 and a.starts_at < $3 and a.status <> 'cancelled' order by a.starts_at`,
      [business.id, start, end],
    ),
  );
  const heldAll = await asUser(user.id, (db) =>
    db.query<Appointment & { lead_name: string | null }>(
      `select a.*, l.name as lead_name from appointments a left join leads l on l.id = a.lead_id where a.business_id = $1 and a.status = 'held' and a.ends_at > now() order by a.starts_at limit 20`,
      [business.id],
    ),
  );
  const hoursList = DAY_KEYS.map((k) => business.hours[k]).filter(Boolean) as { open: string; close: string }[];
  const minH = Math.min(8, ...hoursList.map((h) => Number(h.open.slice(0, 2))));
  const maxH = Math.max(18, ...hoursList.map((h) => Number(h.close.slice(0, 2)) + 1));
  const HOUR_PX = 44;
  const fmtRange = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const fmtTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Held slots are reserved by the agent but not final until you confirm them."
        actions={
          <div className="flex items-center gap-1">
            <ButtonLink href={`/app/calendar?week=${offset - 1}`} size="sm" aria-label="Previous week"><ChevronLeft className="size-4" /></ButtonLink>
            <ButtonLink href="/app/calendar" size="sm">Today</ButtonLink>
            <ButtonLink href={`/app/calendar?week=${offset + 1}`} size="sm" aria-label="Next week"><ChevronRight className="size-4" /></ButtonLink>
            <span className="ml-2 text-[13px] text-muted">{fmtRange.format(days[0])} – {fmtRange.format(days[6])}</span>
          </div>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_280px]">
        <Card className="overflow-x-auto">
          <div className="grid min-w-[760px] grid-cols-[52px_repeat(7,1fr)]">
            <div className="border-b border-line" />
            {days.map((d, i) => {
              const isToday = offset === 0 && i === dow;
              const closed = !business.hours[DAY_KEYS[i]];
              return (
                <div key={i} className={cn("border-b border-l border-line px-2 py-2 text-center text-[12px]", isToday ? "text-accent" : closed ? "text-faint" : "text-muted")}>
                  {DOW[i]} <span className="tabular font-medium">{d.getUTCDate()}</span>
                  {closed && <div className="text-[10px]">Closed</div>}
                </div>
              );
            })}
            <div className="relative" style={{ height: (maxH - minH) * HOUR_PX }}>
              {Array.from({ length: maxH - minH }, (_, h) => (
                <div key={h} className="absolute right-2 text-[10px] text-faint" style={{ top: Math.max(2, h * HOUR_PX - 6) }}>{`${((minH + h + 11) % 12) + 1}${minH + h < 12 ? "a" : "p"}`}</div>
              ))}
            </div>
            {days.map((d, i) => {
              const dayAppts = appts.filter((a) => {
                const p = zonedParts(new Date(a.starts_at), tz);
                return p.day === d.getUTCDate() && p.month === d.getUTCMonth() + 1;
              });
              const h = business.hours[DAY_KEYS[i]];
              return (
                <div key={i} className="relative border-l border-line" style={{ height: (maxH - minH) * HOUR_PX }}>
                  {Array.from({ length: maxH - minH }, (_, k) => <div key={k} className="absolute inset-x-0 border-t border-line/50" style={{ top: k * HOUR_PX }} />)}
                  {h && (() => {
                    const o = Number(h.open.slice(0, 2)) + Number(h.open.slice(3)) / 60;
                    const c = Number(h.close.slice(0, 2)) + Number(h.close.slice(3)) / 60;
                    return <div className="absolute inset-x-0 bg-white/[0.02]" style={{ top: (o - minH) * HOUR_PX, height: (c - o) * HOUR_PX }} />;
                  })()}
                  {offset === 0 && i === dow && (() => {
                    const n = zonedParts(new Date(), tz);
                    const t = (n.hour + n.minute / 60 - minH) * HOUR_PX;
                    if (t < 0 || t > (maxH - minH) * HOUR_PX) return null;
                    return <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t border-accent" style={{ top: t }}><span className="absolute -left-1 -top-1 size-2 rounded-full bg-accent" /></div>;
                  })()}
                  {dayAppts.map((a) => {
                    const s = zonedParts(new Date(a.starts_at), tz);
                    const top = (s.hour + s.minute / 60 - minH) * HOUR_PX;
                    const height = Math.max(22, ((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 3600_000) * HOUR_PX - 2);
                    const held = a.status === "held";
                    return (
                      <Link
                        key={a.id}
                        href={a.lead_id ? `/app/leads/${a.lead_id}` : "#"}
                        className={cn(
                          "absolute inset-x-1 overflow-hidden rounded-md border px-1.5 py-1 text-[11px] leading-tight transition-colors",
                          held ? "border-dashed border-warn/60 bg-warn/10 text-warn" : a.status === "completed" ? "border-ok/30 bg-ok/10 text-ok" : "border-accent/40 bg-accent/15 text-fg",
                        )}
                        style={{ top, height }}
                        title={a.title}
                      >
                        <div className="font-medium">{fmtTime.format(new Date(a.starts_at))}{held && " · held"}</div>
                        <div className="truncate text-fg/80">{a.lead_name ?? a.title}</div>
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Waiting for confirmation" description="Upcoming slots the agent is holding" />
            <div className="space-y-2 p-3">
              {heldAll.map((a) => (
                <div key={a.id} className="rounded-md border border-warn/30 p-2.5 text-[12px]">
                  <div className="font-medium">{a.lead_name}</div>
                  <div className="text-muted">{new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(a.starts_at))}</div>
                  <ActionForm action={confirmAppointmentAction} className="mt-2"><input type="hidden" name="appointmentId" value={a.id} /><Submit size="sm" variant="primary">Confirm booking</Submit></ActionForm>
                </div>
              ))}
              {heldAll.length === 0 && <p className="px-1 text-[12px] text-muted">Nothing waiting. When the agent holds a slot for a customer, it appears here for you to confirm.</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Add appointment" description={`Times in ${tz}`} />
            <ActionForm action={createAppointmentAction} resetOnSuccess className="space-y-2 p-3">
              <Field label="Title"><Input name="title" required placeholder="Estimate — 12 Elm St" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Date"><Input name="date" type="date" required /></Field>
                <Field label="Time"><Input name="time" type="time" required /></Field>
              </div>
              <Field label="Length (min)"><Input name="minutes" type="number" defaultValue={business.booking_prefs.slotMinutes} min={15} max={600} /></Field>
              <Submit size="sm">Add</Submit>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
