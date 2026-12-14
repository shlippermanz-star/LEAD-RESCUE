import Link from "next/link";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="grid-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-accent">404</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="mt-2 max-w-sm text-[13px] text-muted">The link may be old, or the lead may have been deleted.</p>
      <div className="mt-6 flex gap-2">
        <Link href="/app" className="inline-flex h-9 items-center rounded-lg bg-fg px-4 text-[13px] font-medium text-bg">Go to dashboard</Link>
        <Link href="/" className="inline-flex h-9 items-center rounded-lg border border-line px-4 text-[13px] text-muted hover:text-fg">Home</Link>
      </div>
    </div>
  );
}
