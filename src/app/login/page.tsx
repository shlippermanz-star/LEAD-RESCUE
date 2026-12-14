import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { loginAction, startDemoAction } from "../auth-actions";

export const metadata = { title: "Log in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const sp = await searchParams;
  const next = /^\/invite\/[a-f0-9]{64}$/.test(sp.next ?? "") ? sp.next! : null;
  return (
    <AuthShell title="Welcome back" subtitle="Log in to your LeadRescue workspace." footer={<>New here? <Link href={next ? `/signup?next=${encodeURIComponent(next)}${sp.email ? `&email=${encodeURIComponent(sp.email)}` : ""}` : "/signup"} className="text-fg hover:underline">Create an account</Link></>}>
      <ActionForm action={loginAction} className="space-y-3">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required defaultValue={sp.email?.slice(0, 200)} /></Field>
        <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <div className="-mt-1 text-right"><Link href="/forgot-password" className="text-[12px] text-muted hover:text-fg">Forgot password?</Link></div>
        <Submit variant="primary" className="w-full" pendingText="Logging in…">Log in</Submit>
      </ActionForm>
      <form action={startDemoAction} className="mt-3">
        <button className="w-full text-center text-xs text-muted hover:text-fg">or explore the demo workspace →</button>
      </form>
    </AuthShell>
  );
}
