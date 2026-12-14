import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { loginAction, startDemoAction } from "../auth-actions";

export const metadata = { title: "Log in" };

export default function Login() {
  return (
    <AuthShell title="Welcome back" subtitle="Log in to your LeadRescue workspace." footer={<>New here? <Link href="/signup" className="text-fg hover:underline">Create an account</Link></>}>
      <ActionForm action={loginAction} className="space-y-3">
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <Submit variant="primary" className="w-full" pendingText="Logging in…">Log in</Submit>
      </ActionForm>
      <form action={startDemoAction} className="mt-3">
        <button className="w-full text-center text-xs text-muted hover:text-fg">or explore the demo workspace →</button>
      </form>
    </AuthShell>
  );
}
