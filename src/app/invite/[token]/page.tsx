import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { ButtonLink } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { lookupInvitation } from "@/lib/team/invitations";
import { acceptInviteAction } from "./actions";

export const metadata = { title: "Team invitation", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await lookupInvitation(token);
  const user = await getCurrentUser();
  if (!inv || inv.status !== "valid") {
    const why = !inv ? "This invitation link isn't valid." : inv.status === "expired" ? "This invitation has expired. Ask the owner to send a new one." : inv.status === "used" ? "This invitation was already used." : "This invitation was cancelled.";
    return (
      <AuthShell title="Invitation unavailable" subtitle={why}>
        <ButtonLink href="/login" className="w-full">Go to log in</ButtonLink>
      </AuthShell>
    );
  }
  const next = `/invite/${token}`;
  const q = `next=${encodeURIComponent(next)}&email=${encodeURIComponent(inv.email)}`;
  return (
    <AuthShell title={`Join ${inv.business_name}`} subtitle={`You've been invited as ${inv.role === "admin" ? "an admin" : "a team member"} on LeadRescue.`}>
      {user && !user.demo ? (
        user.email.toLowerCase() === inv.email.toLowerCase() ? (
          <ActionForm action={acceptInviteAction} className="space-y-3">
            <input type="hidden" name="token" value={token} />
            <p className="text-[13px] text-muted">Signed in as <span className="text-fg">{user.email}</span>.</p>
            <Submit variant="primary" className="w-full" pendingText="Joining…">Accept invitation</Submit>
          </ActionForm>
        ) : (
          <p className="text-[13px] leading-relaxed text-muted">
            This invitation is for <span className="text-fg">{inv.email}</span>, but you&apos;re signed in as {user.email}. Log out, then log in or sign up with the invited email.
          </p>
        )
      ) : (
        <div className="space-y-2">
          <p className="mb-3 text-[13px] text-muted">This invitation is for <span className="text-fg">{inv.email}</span>.</p>
          <ButtonLink href={`/signup?${q}`} variant="primary" className="w-full">Create an account</ButtonLink>
          <p className="text-center text-[12px] text-muted">Already have one? <Link href={`/login?${q}`} className="text-fg hover:underline">Log in</Link></p>
        </div>
      )}
    </AuthShell>
  );
}
