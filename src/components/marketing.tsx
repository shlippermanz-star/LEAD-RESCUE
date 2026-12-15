import Link from "next/link";
import { Logo } from "./nav";
import { startDemoAction } from "@/app/auth-actions";
import { Button } from "./ui";
import { ThemeToggle } from "./theme-toggle";

export function MarketingNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link href="/" className="flex items-center gap-2">
          <Logo />
          <span className="font-display text-[20px] leading-none">LeadRescue</span>
        </Link>
        <nav className="hidden items-center gap-5 text-[13px] text-muted md:flex">
          <Link href="/#how" className="hover:text-fg">How it works</Link>
          <Link href="/#safety" className="hover:text-fg">Safety</Link>
          <Link href="/pricing" className="hover:text-fg">Pricing</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className="px-2 text-[13px] text-muted hover:text-fg">Log in</Link>
          <form action={startDemoAction}>
            <Button variant="primary" size="md">Try the demo</Button>
          </form>
        </div>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-faint sm:flex-row sm:items-center">
        <div className="flex items-center gap-2"><Logo className="size-4" /> LeadRescue</div>
        <p className="sm:ml-auto">Built for plumbers, HVAC, roofers, landscapers and cleaners. © {new Date().getFullYear()}</p>
      </div>
    </footer>
  );
}
