import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { supabaseAuthEnabled } from "@/lib/auth/supabase";
import { resetPasswordAction } from "../auth-actions";

export const metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const sp = await searchParams;
  const token = (sp.token ?? "").slice(0, 200);
  const usable = supabaseAuthEnabled() || token.length > 0;
  return (
    <AuthShell title="Choose a new password" subtitle="At least 10 characters. You'll be signed in afterwards." footer={<Link href="/forgot-password" className="text-fg hover:underline">Need a new link?</Link>}>
      {usable ? (
        <ActionForm action={resetPasswordAction} className="space-y-3">
          <input type="hidden" name="token" value={token} />
          <Field label="New password"><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
          <Field label="Confirm new password"><Input name="confirm" type="password" autoComplete="new-password" minLength={10} required /></Field>
          <Submit variant="primary" className="w-full" pendingText="Saving…">Save new password</Submit>
        </ActionForm>
      ) : (
        <p className="text-[13px] text-muted">This link is missing its reset code. Request a new link and use the newest email.</p>
      )}
    </AuthShell>
  );
}
