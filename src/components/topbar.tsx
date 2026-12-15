"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, Bell, CalendarDays, Check, CornerDownLeft, Inbox, KanbanSquare, LayoutDashboard, LogOut, Plus, Search, Settings, Users, FlaskConical } from "lucide-react";
import { cn } from "./ui";
import { logoutAction } from "@/app/auth-actions";
import { switchWorkspaceAction } from "@/app/app/actions";
import { ThemeToggle } from "./theme-toggle";

type Notif = { id: string; title: string; lead_id: string | null; created_at: string };

const COMMANDS = [
  { label: "Go to Overview", href: "/app", icon: LayoutDashboard },
  { label: "Go to Leads", href: "/app/leads", icon: Users },
  { label: "Go to Pipeline", href: "/app/pipeline", icon: KanbanSquare },
  { label: "Review approvals", href: "/app/inbox", icon: Inbox },
  { label: "Open calendar", href: "/app/calendar", icon: CalendarDays },
  { label: "Agent activity", href: "/app/activity", icon: Activity },
  { label: "Add a lead", href: "/app/leads/new", icon: Plus },
  { label: "Settings", href: "/app/settings", icon: Settings },
  { label: "Live agent demo", href: "/app/demo", icon: FlaskConical, demo: true },
];

function ago(d: string) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 60 ? `${Math.max(1, m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

type WorkspaceItem = { id: string; name: string; role: string };

export function Topbar({ email, agentState, notifications, isDemo, queued, workspaces = [], currentWorkspace }: { email: string; agentState: "running" | "paused" | "stopped"; notifications: Notif[]; isDemo: boolean; queued: number; workspaces?: WorkspaceItem[]; currentWorkspace?: string }) {
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") { setOpen(false); setBell(false); setMenu(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const pill =
    agentState === "running"
      ? { cls: "border-line bg-ink/[0.02] text-fg/85 [&>span:first-child]:bg-ok [&>span:first-child]:text-ok", label: "Agent live" }
      : agentState === "paused"
        ? { cls: "border-warn/25 bg-ink/[0.02] text-warn", label: "Agent paused" }
        : { cls: "border-bad/30 bg-bad/10 text-bad", label: "Emergency stop" };
  return (
    <>
      <div className="sticky top-0 z-20 hidden h-14 items-center gap-3 border-b border-line/70 bg-bg/70 px-8 backdrop-blur-xl lg:flex">
        <button onClick={() => setOpen(true)} className="group flex h-9 w-full max-w-md items-center gap-2.5 rounded-lg border border-line bg-surface/70 px-3 text-[13px] text-faint transition-colors hover:border-line-strong hover:text-muted">
          <Search className="size-4" />
          Search leads or jump to…
          <kbd className="ml-auto rounded border border-line bg-raised px-1.5 font-mono text-[10px] text-muted">⌘K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/app/activity" className={cn("flex h-8 items-center gap-2 rounded-full border px-3 text-[12px] font-medium", pill.cls)} title={`${queued} task(s) queued`}>
            <span className="live-dot size-1.5 rounded-full bg-current" />
            {pill.label}
          </Link>
          <ThemeToggle />
          <div className="relative">
            <button aria-label={notifications.length ? `Notifications, ${notifications.length} new` : "Notifications"} onClick={() => { setBell((b) => !b); setMenu(false); }} className="relative flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-fg">
              <Bell className="size-4" />
              {notifications.length > 0 && <span className="tabular absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-bg">{notifications.length}</span>}
            </button>
            {bell && (
              <div className="absolute right-0 top-10 w-80 overflow-hidden rounded-xl border border-line-strong bg-raised shadow-2xl shadow-black/10 dark:shadow-black/60 animate-rise">
                <div className="border-b border-line px-3 py-2 text-[12px] font-medium">Needs your attention</div>
                <ul className="max-h-80 overflow-y-auto">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <Link href={n.lead_id ? `/app/leads/${n.lead_id}` : "/app/activity"} onClick={() => setBell(false)} className="flex gap-2 px-3 py-2.5 text-[12px] hover:bg-hover">
                        <span className="mt-1 size-1.5 shrink-0 rounded-full bg-accent" />
                        <span className="flex-1 leading-snug text-fg/90">{n.title}</span>
                        <span className="text-[11px] text-faint">{ago(n.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                  {notifications.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-muted">You&apos;re all caught up.</li>}
                </ul>
              </div>
            )}
          </div>
          <div className="relative">
            <button aria-label="Account menu" onClick={() => { setMenu((m) => !m); setBell(false); }} className="flex size-8 items-center justify-center rounded-full border border-line-strong bg-gradient-to-b from-raised to-hover text-[11px] font-medium text-fg/90 transition-colors hover:border-accent/40">
              {(isDemo ? "D" : email[0] ?? "U").toUpperCase()}
            </button>
            {menu && (
              <div className="absolute right-0 top-10 w-60 overflow-hidden rounded-xl border border-line-strong bg-raised shadow-2xl shadow-black/10 dark:shadow-black/60 animate-rise">
                <div className="border-b border-line px-3 py-2.5 text-[12px]">
                  <div className="text-faint">Signed in as</div>
                  <div className="truncate font-medium">{isDemo ? "Demo visitor" : email}</div>
                </div>
                {workspaces.length > 1 && (
                  <div className="border-b border-line py-1">
                    <div className="px-3 pb-1 pt-1.5 text-[11px] uppercase tracking-wide text-faint">Teams</div>
                    {workspaces.map((w) => (
                      <form key={w.id} action={switchWorkspaceAction}>
                        <input type="hidden" name="businessId" value={w.id} />
                        <button disabled={w.id === currentWorkspace} aria-current={w.id === currentWorkspace ? "true" : undefined} aria-label={w.id === currentWorkspace ? `${w.name} (current team)` : `Switch to ${w.name}`}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-muted hover:bg-hover hover:text-fg disabled:cursor-default disabled:text-fg disabled:hover:bg-transparent">
                          <span className="min-w-0 flex-1 truncate">{w.name}</span>
                          {w.id === currentWorkspace ? <Check className="size-3.5 text-accent" aria-hidden /> : <span className="text-[11px] capitalize text-faint">{w.role}</span>}
                        </button>
                      </form>
                    ))}
                  </div>
                )}
                <Link href="/app/settings" onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-[13px] text-muted hover:bg-hover hover:text-fg"><Settings className="size-4" /> Settings</Link>
                <form action={logoutAction}>
                  <button className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-muted hover:bg-hover hover:text-fg"><LogOut className="size-4" /> {isDemo ? "Leave demo" : "Log out"}</button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
      {open && <CommandPalette onClose={() => setOpen(false)} isDemo={isDemo} />}
    </>
  );
}

function CommandPalette({ onClose, isDemo }: { onClose: () => void; isDemo: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [leadResults, setLeads] = useState<{ id: string; name: string; status: string; service_requested: string; email: string }[]>([]);
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (!q.trim()) return;
    let stale = false; // ignore responses for an older query
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`).catch(() => null);
      if (r?.ok && !stale) setLeads((await r.json()).leads);
    }, 120);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);
  const leads = q.trim() ? leadResults : [];
  const cmds = COMMANDS.filter((c) => (!c.demo || isDemo) && c.label.toLowerCase().includes(q.toLowerCase()));
  const items = [...leads.map((l) => ({ key: l.id, href: `/app/leads/${l.id}`, label: l.name, sub: `${l.service_requested || "Lead"} · ${l.status.replace("_", " ")}`, icon: Users })), ...cmds.map((c) => ({ key: c.href, href: c.href, label: c.label, sub: "", icon: c.icon }))];
  const go = useCallback((href: string) => { onClose(); router.push(href); }, [onClose, router]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[14vh] backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-line-strong bg-raised shadow-2xl shadow-black/10 dark:shadow-black/70 animate-rise" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-faint" />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              if (e.key === "Enter" && items[idx]) go(items[idx].href);
            }}
            placeholder="Search customers, or type a command…"
            className="h-12 flex-1 bg-transparent text-[14px] text-fg placeholder:text-faint focus:outline-none"
          />
          <kbd className="rounded border border-line px-1.5 font-mono text-[10px] text-faint">ESC</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-1.5">
          {leads.length > 0 && <li className="px-2.5 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-faint">Customers</li>}
          {items.map((it, i) => (
            <li key={it.key}>
              {i === leads.length && leads.length > 0 && <div className="px-2.5 pb-1 pt-3 text-[10px] font-medium uppercase tracking-wider text-faint">Actions</div>}
              <button onMouseEnter={() => setIdx(i)} onClick={() => go(it.href)} className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[13px]", i === idx ? "bg-hover text-fg" : "text-muted")}>
                <it.icon className="size-4 shrink-0 text-faint" />
                <span className="flex-1 truncate">{it.label}{it.sub && <span className="ml-2 text-[11px] capitalize text-faint">{it.sub}</span>}</span>
                {i === idx && <CornerDownLeft className="size-3.5 text-faint" />}
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="flex items-center justify-center gap-1 px-3 py-8 text-[13px] text-muted">No matches <ArrowRight className="size-3" /> try a customer name</li>}
        </ul>
      </div>
    </div>
  );
}
