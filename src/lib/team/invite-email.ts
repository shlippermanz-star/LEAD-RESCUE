import { recipientAllowed, sendViaResend } from "../email/provider";

export type InviteEmailResult = { sent: true } | { sent: false; reason: string };

/**
 * Emails a team invitation link. Only sends for real when email is fully configured
 * (EMAIL_MODE=live, RESEND_API_KEY, EMAIL_FROM, APP_URL) and the address passes EMAIL_ALLOWLIST.
 * Otherwise it reports honestly that nothing was sent, and the owner copies the link instead.
 */
export async function sendInvitationEmail(input: { to: string; token: string; businessName: string; role: string; isDemo: boolean }): Promise<InviteEmailResult> {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  if (input.isDemo) return { sent: false, reason: "demo" };
  if (process.env.EMAIL_MODE !== "live" || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !base) return { sent: false, reason: "not_configured" };
  if (!recipientAllowed(input.to)) return { sent: false, reason: "allowlist" };
  const business = input.businessName.replace(/[\r\n]+/g, " ").trim().slice(0, 120) || "your team";
  const link = `${base}/invite/${encodeURIComponent(input.token)}`;
  try {
    await sendViaResend({
      idempotencyKey: `invite:${input.token}`,
      to: input.to,
      fromName: "LeadRescue",
      replyTo: process.env.EMAIL_FROM,
      subject: `You're invited to join ${business} on LeadRescue`,
      text:
        `You've been invited to join ${business} on LeadRescue as ${input.role === "admin" ? "an admin" : "a team member"}.\n\n` +
        `Accept the invitation here (sign in or create an account with this email address):\n${link}\n\n` +
        `The link expires in 7 days and works once. If you weren't expecting this, you can ignore this email.`,
    });
    return { sent: true };
  } catch (e) {
    console.error("[invite.email_failed]", e instanceof Error ? e.message : e);
    return { sent: false, reason: "send_failed" };
  }
}
