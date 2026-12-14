"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { AlertTriangle, GripVertical } from "lucide-react";
import { LEAD_STATUSES, STATUS_LABEL, type LeadStatus, type Urgency } from "@/lib/types";
import { Avatar, Button, Input, PriorityMeter, STATUS_COLOR, UrgencyBadge, cn } from "./ui";
import { updateLeadStatusAction } from "@/app/app/actions";

export type BoardLead = {
  id: string; name: string; status: LeadStatus; summary: string; priority: number; urgency: Urgency;
  needsHuman: boolean; est: number; won: number | null; age: string;
};

const money = (c: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(c / 100);

export function PipelineBoard({ leads }: { leads: BoardLead[] }) {
  const [items, move] = useOptimistic(leads, (cur, m: { id: string; status: LeadStatus }) => cur.map((l) => (l.id === m.id ? { ...l, status: m.status } : l)));
  const [, start] = useTransition();
  const [over, setOver] = useState<LeadStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askWon, setAskWon] = useState<BoardLead | null>(null);

  function commit(lead: BoardLead, status: LeadStatus, wonValue?: string) {
    setError(null);
    start(async () => {
      move({ id: lead.id, status });
      const f = new FormData();
      f.set("leadId", lead.id);
      f.set("status", status);
      if (wonValue) f.set("wonValue", wonValue);
      const r = await updateLeadStatusAction(undefined, f);
      if (r && r.ok === false) setError(r.error ?? "Could not move the lead.");
    });
  }

  function onDrop(status: LeadStatus, e: React.DragEvent) {
    e.preventDefault();
    setOver(null);
    const lead = items.find((l) => l.id === e.dataTransfer.getData("text/lead-id"));
    if (!lead || lead.status === status) return;
    if (status === "won") setAskWon(lead);
    else commit(lead, status);
  }

  return (
    <>
      {error && <p role="alert" className="mb-3 text-[12px] text-bad">{error}</p>}
      <div className="flex min-w-max gap-3">
        {LEAD_STATUSES.map((s) => {
          const col = items.filter((l) => l.status === s);
          const value = col.reduce((a, l) => a + (s === "won" ? l.won ?? 0 : l.est), 0);
          return (
            <section
              key={s}
              aria-label={`${STATUS_LABEL[s]} column`}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(s); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => onDrop(s, e)}
              className={cn("flex w-[264px] shrink-0 flex-col rounded-xl border bg-surface/60 transition-colors", over === s ? "border-accent/50 bg-accent/[0.04]" : "border-line")}
            >
              <header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
                <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />
                <h2 className="text-[13px] font-medium">{STATUS_LABEL[s]}</h2>
                <span className="tabular text-[12px] text-faint">{col.length}</span>
                <span className="tabular ml-auto text-[11px] text-faint" title={s === "won" ? "Confirmed value" : "Estimated value"}>{value ? `${money(value)}${s === "won" ? "" : " est."}` : ""}</span>
              </header>
              <div className="flex max-h-[calc(100dvh-240px)] min-h-24 flex-col gap-2 overflow-y-auto p-2">
                {col.map((l) => (
                  <div
                    key={l.id}
                    draggable
                    onDragStart={(e) => { e.dataTransfer.setData("text/lead-id", l.id); e.dataTransfer.effectAllowed = "move"; }}
                    className="group relative cursor-grab rounded-lg border border-line bg-bg p-2.5 transition-[border-color,transform] hover:border-line-strong active:cursor-grabbing"
                  >
                    <GripVertical className="absolute right-1.5 top-2.5 size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                    <Link href={`/app/leads/${l.id}`} draggable={false} className="block">
                      <div className="flex items-center gap-2 pr-4">
                        <Avatar name={l.name} className="size-5 text-[9px]" />
                        <span className="truncate text-[13px] font-medium">{l.name}</span>
                        {l.needsHuman && <AlertTriangle className="ml-auto size-3.5 shrink-0 text-bad" aria-label="Needs a human" />}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-muted">{l.summary}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <PriorityMeter score={l.priority} />
                        <UrgencyBadge urgency={l.urgency} />
                        <span className="ml-auto text-[11px] text-faint">{l.age}</span>
                      </div>
                    </Link>
                  </div>
                ))}
                {col.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-faint">Drop leads here</p>}
              </div>
            </section>
          );
        })}
      </div>
      {askWon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm" onClick={() => setAskWon(null)}>
          <form
            role="dialog"
            aria-label="Mark as won"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("value") ?? ""); commit(askWon, "won", v); setAskWon(null); }}
            className="w-full max-w-sm rounded-2xl border border-line-strong bg-raised p-5 shadow-2xl"
          >
            <p className="text-[15px] font-medium">Mark {askWon.name} as won</p>
            <p className="mt-1 text-[12px] text-muted">Enter the job value so your confirmed revenue is accurate. You can leave it blank.</p>
            <label className="mt-4 block text-xs text-muted">Job value ($)<Input name="value" type="number" min={0} step="1" autoFocus className="mt-1.5" placeholder="e.g. 650" /></label>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAskWon(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Mark won</Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
