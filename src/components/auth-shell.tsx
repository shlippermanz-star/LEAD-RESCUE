import Link from "next/link";
import { Logo } from "./nav";
import { ThemeToggle } from "./theme-toggle";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid-bg relative flex min-h-dvh items-center justify-center px-4 py-12">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-sm animate-rise">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2">
          <Logo className="size-6" />
          <span className="font-display text-[20px] leading-none">LeadRescue</span>
        </Link>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-2xl shadow-black/10">
          <h1 className="font-display text-[28px] leading-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-[13px] text-muted">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-[13px] text-muted">{footer}</div>}
      </div>
    </div>
  );
}
