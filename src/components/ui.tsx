import Link from "next/link";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { LeadStatus, MessageStatus, Urgency } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
const btn: Record<BtnVariant, string> = {
  primary: "bg-fg text-bg hover:bg-fg/85",
  secondary: "bg-raised text-fg border border-line hover:bg-hover hover:border-line-strong",
  outline: "border border-line-strong text-fg hover:bg-raised",
  ghost: "text-muted hover:text-fg hover:bg-raised",
  danger: "bg-bad/15 text-bad border border-bad/30 hover:bg-bad/25",
};
const btnBase =
  "inline-flex items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 whitespace-nowrap";
const btnSize = { sm: "h-7 px-2.5", md: "h-8 px-3", lg: "h-10 px-4 text-sm" };

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: keyof typeof btnSize }) {
  return <button className={cn(btnBase, btnSize[size], btn[variant], className)} {...p} />;
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...p
}: React.ComponentProps<typeof Link> & { variant?: BtnVariant; size?: keyof typeof btnSize }) {
  return <Link className={cn(btnBase, btnSize[size], btn[variant], className)} {...p} />;
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-surface/80 shadow-[inset_0_1px_0_0_var(--hl),var(--card-shadow)] backdrop-blur-sm", className)} {...p} />;
}

export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 border-b border-line/80 px-4 py-3", className)}>
      <div className="min-w-0">
        <h3 className="text-[13px] font-medium text-fg">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

const inputBase =
  "w-full rounded-md border border-line bg-bg px-2.5 text-[13px] text-fg placeholder:text-faint transition-colors focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/30";

export function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputBase, "h-8", className)} {...p} />;
}
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(inputBase, "py-2 leading-relaxed", className)} {...p} />;
}
export function Select({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(inputBase, "h-8 pr-7", className)} {...p} />;
}
export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-xs font-medium text-muted", className)} {...p} />;
}
export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  // Wrapping in <label> associates the text with the control for screen readers and click-to-focus.
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
        {children}
      </label>
      {hint && <p className="mt-1 text-[11px] leading-snug text-faint">{hint}</p>}
    </div>
  );
}

type Tone = "neutral" | "accent" | "ok" | "warn" | "bad" | "info" | "violet";
// Quiet, premium badges: a neutral chip whose meaning is carried by a small coloured dot.
// Only "bad" keeps tinted text, so genuine problems still stand out.
const tones: Record<Tone, string> = {
  neutral: "bg-ink/[0.03] text-muted border-ink/[0.08]",
  accent: "bg-accent/[0.07] text-fg/90 border-accent/20",
  ok: "bg-ink/[0.03] text-fg/85 border-ink/[0.08]",
  warn: "bg-ink/[0.03] text-fg/85 border-ink/[0.08]",
  bad: "bg-bad/[0.08] text-bad border-bad/20",
  info: "bg-ink/[0.03] text-fg/85 border-ink/[0.08]",
  violet: "bg-ink/[0.03] text-fg/85 border-ink/[0.08]",
};
const dots: Record<Tone, string> = {
  neutral: "bg-faint", accent: "bg-accent", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", info: "bg-info", violet: "bg-violet",
};
export function Badge({ tone = "neutral", className, children, dot }: { tone?: Tone; className?: string; children: React.ReactNode; dot?: boolean }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium tracking-[0.01em] whitespace-nowrap", tones[tone], className)}>
      {(dot || tone !== "neutral") && <span className={cn("size-1.5 shrink-0 rounded-full", dots[tone])} aria-hidden />}
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<LeadStatus, Tone> = {
  new: "info",
  contacted: "neutral",
  awaiting_response: "warn",
  qualified: "violet",
  appointment_booked: "accent",
  won: "ok",
  lost: "neutral",
};
export const STATUS_COLOR: Record<LeadStatus, string> = {
  new: "var(--color-info)",
  contacted: "var(--color-faint)",
  awaiting_response: "var(--color-warn)",
  qualified: "var(--color-violet)",
  appointment_booked: "var(--color-accent)",
  won: "var(--color-ok)",
  lost: "color-mix(in srgb, var(--color-faint) 60%, transparent)",
};
export function StatusBadge({ status }: { status: LeadStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  if (urgency === "normal") return null;
  const t: Record<Urgency, Tone> = { low: "neutral", normal: "neutral", high: "warn", emergency: "bad" };
  return <Badge tone={t[urgency]}>{urgency === "emergency" ? "Emergency" : urgency === "high" ? "High urgency" : "Low"}</Badge>;
}
export function MessageStatusBadge({ status, sendFailed }: { status: MessageStatus; sendFailed?: boolean }) {
  if (status === "approved" && sendFailed) return <Badge tone="bad">Sending failed · retry in Agent activity</Badge>;
  const map: Record<MessageStatus, [Tone, string]> = {
    received: ["neutral", "Received"],
    pending_approval: ["warn", "Needs approval"],
    approved: ["info", "Approved · sending"],
    sent: ["ok", "Sent"],
    simulated: ["violet", "Simulated · not sent"],
    failed: ["bad", "Failed"],
    rejected: ["neutral", "Discarded"],
    blocked: ["bad", "Blocked"],
  };
  const [tone, label] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function PriorityMeter({ score }: { score: number }) {
  const color = score >= 85 ? "bg-bad" : score >= 65 ? "bg-accent" : score >= 45 ? "bg-warn" : "bg-faint";
  return (
    <div className="flex items-center gap-2" title={`Priority ${score}/100`}>
      <div className="h-1 w-12 overflow-hidden rounded-full bg-ink/8">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${score}%` }} />
      </div>
      <span className="tabular text-xs text-muted">{score}</span>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-[32px] leading-[1.08] text-fg">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 text-faint">{icon}</div>}
      <p className="text-sm font-medium text-fg">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span
      className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-ink/[0.08] text-[10px] font-medium tracking-wide", className)}
      style={{ background: `linear-gradient(180deg, hsl(${h} 8% var(--av-a)), hsl(${h} 6% var(--av-b)))`, color: "var(--av-fg)" }}
    >
      {initials}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-raised px-1 font-mono text-[10px] text-muted">{children}</kbd>;
}
