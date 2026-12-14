import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { forgotPasswordAction } from "../auth-actions";

export const metadata = { title: "Reset your password" };

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const expired = (await searchParams).expired === "1";
  return (
    <AuthShell title="Reset your password" subtitle="Enter your account email and we'll send you a link to choose a new password." footer={<Link href="/login" className="text-fg hover:underline">Back to log in</Link>}>
      {expired && <p role="status" className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12px] text-warn">That reset link has expired or was already used. Request a new one below.</p>}
      <ActionForm action={forgotPasswordAction} className="space-y-3">
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Submit variant="primary" className="w-full" pendingText="Sending…">Send reset link</Submit>
      </ActionForm>
    </AuthShell>
  );
}
