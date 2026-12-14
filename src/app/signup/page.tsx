import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { signupAction } from "../auth-actions";

export const metadata = { title: "Create account" };

export default function Signup() {
  return (
    <AuthShell title="Start your free trial" subtitle="14 days free. No credit card required." footer={<>Already have an account? <Link href="/login" className="text-fg hover:underline">Log in</Link></>}>
      <ActionForm action={signupAction} className="space-y-3">
        <Field label="Work email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password" hint="At least 10 characters."><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <Submit variant="primary" className="w-full" pendingText="Creating account…">Create account</Submit>
        <p className="text-[11px] leading-snug text-faint">LeadRescue never emails your customers until you approve it. Automatic sending is off by default.</p>
      </ActionForm>
    </AuthShell>
  );
}
