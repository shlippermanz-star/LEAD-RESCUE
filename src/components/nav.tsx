"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Activity, CalendarDays, Inbox, KanbanSquare, LayoutDashboard, LifeBuoy, Menu, Settings, Users, X, CreditCard, FlaskConical } from "lucide-react";
import { cn } from "./ui";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/app/leads", label: "Leads", icon: Users },
  { href: "/app/pipeline", label: "Pipeline", icon: KanbanSquare },
  { href: "/app/inbox", label: "Approvals", icon: Inbox, countKey: "approvals" as const },
  { href: "/app/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/app/activity", label: "Agent activity", icon: Activity, countKey: "human" as const },
];
const NAV2 = [
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/app/billing", label: "Plan & billing", icon: CreditCard },
];

export function Sidebar({ business, counts, isDemo, agentState }: { business: string; counts: { approvals: number; human: number }; isDemo: boolean; agentState: "running" | "paused" | "stopped" }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const item = (n: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean; countKey?: "approvals" | "human" }) => {
    const active = n.exact ? path === n.href : path.startsWith(n.href);
    const count = n.countKey ? counts[n.countKey] : 0;
    return (
      <Link
        key={n.href}
        href={n.href}
        onClick={() => setOpen(false)}
        className={cn(
          "group flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors",
          active ? "bg-raised text-fg" : "text-muted hover:bg-raised/60 hover:text-fg",
        )}
      >
        <n.icon className={cn("size-4", active ? "text-fg" : "text-faint group-hover:text-muted")} />
        <span className="flex-1">{n.label}</span>
        {count > 0 && <span className={cn("tabular rounded px-1.5 text-[11px] font-medium", n.countKey === "human" ? "bg-bad/15 text-bad" : "bg-warn/15 text-warn")}>{count}</span>}
      </Link>
    );
  };
  const dot = agentState === "running" ? "bg-ok animate-pulse-dot" : agentState === "paused" ? "bg-warn" : "bg-bad";
  const content = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2 px-4">
        <Logo />
        <span className="text-[14px] font-semibold tracking-tight">LeadRescue</span>
      </div>
      <div className="mx-3 mb-3 rounded-md border border-line bg-raised/50 px-2.5 py-2">
        <div className="truncate text-[12px] font-medium text-fg">{business}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
          <span className={cn("size-1.5 rounded-full", dot)} />
          Agent {agentState === "stopped" ? "emergency-stopped" : agentState}
          {isDemo && <span className="ml-auto rounded bg-violet/15 px-1 text-[10px] font-semibold tracking-wide text-violet">DEMO</span>}
        </div>
      </div>
      <nav className="flex flex-col gap-0.5 px-2">{NAV.map(item)}</nav>
      {isDemo && (
        <div className="mt-4 px-2">
          {item({ href: "/app/demo", label: "Live agent demo", icon: FlaskConical })}
        </div>
      )}
      <div className="mt-auto flex flex-col gap-0.5 px-2 pb-3">
        {NAV2.map(item)}
        <a href="mailto:support@leadrescue.invalid" className="flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] text-muted hover:bg-raised/60 hover:text-fg">
          <LifeBuoy className="size-4 text-faint" />
          Help
        </a>
      </div>
    </div>
  );
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-bg lg:block">{content}</aside>
      <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur lg:hidden">
        <button aria-label="Open menu" onClick={() => setOpen(true)} className="rounded p-1.5 text-muted hover:bg-raised">
          <Menu className="size-5" />
        </button>
        <Logo />
        <span className="text-sm font-semibold">LeadRescue</span>
        {isDemo && <span className="ml-auto rounded bg-violet/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet">DEMO</span>}
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60 animate-fade-in" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-bg animate-rise">
            <button aria-label="Close menu" onClick={() => setOpen(false)} className="absolute right-2 top-3 rounded p-1.5 text-muted hover:bg-raised">
              <X className="size-4" />
            </button>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#ff6b3d" />
      <path d="M7 12.5l3.2 3.2L17 8.8" stroke="#0a0b0d" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
