import type { Business, Lead } from "../types";

export interface OutboundEmail {
  idempotencyKey?: string;
  to: string;
  fromName: string;
  replyTo: string;
  subject: string;
  text: string;
  /** One-click unsubscribe URL (RFC 8058): adds List-Unsubscribe + List-Unsubscribe-Post headers. */
  unsubscribeUrl?: string | null;
}

export interface SendResult {
  delivered: boolean; // true only if a real provider accepted the message
  mode: "simulated" | "live";
  providerMessageId: string | null;
  reason?: string;
}

/**
 * Decide whether an email may really leave the system.
 * Real delivery requires ALL of: EMAIL_MODE=live, RESEND_API_KEY, a verified EMAIL_FROM,
 * a non-demo business and lead, and (if EMAIL_ALLOWLIST is set) an allow-listed recipient.
 */
export function deliveryDecision(business: Pick<Business, "is_demo">, lead: Pick<Lead, "is_demo" | "email">): { live: boolean; reason: string } {
  if (business.is_demo || lead.is_demo) return { live: false, reason: "Demo data — email simulated, nothing was sent." };
  if (process.env.EMAIL_MODE !== "live") return { live: false, reason: "EMAIL_MODE is not 'live' — email simulated." };
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return { live: false, reason: "Email provider not configured — email simulated." };
  if (!lead.email) return { live: false, reason: "Lead has no email address." };
  if (!recipientAllowed(lead.email)) return { live: false, reason: "Recipient not in EMAIL_ALLOWLIST — email simulated." };
  return { live: true, reason: "" };
}

/** EMAIL_ALLOWLIST (optional, comma-separated addresses or domains) limits who can ever receive real email. */
export function recipientAllowed(email: string): boolean {
  const allow = (process.env.EMAIL_ALLOWLIST ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!allow.length) return true;
  const e = email.toLowerCase();
  return allow.some((a) => e === a || e.endsWith(a.startsWith("@") ? a : `@${a}`));
}

export function replyToAddress(lead: Pick<Lead, "reply_token">): string {
  const domain = process.env.INBOUND_EMAIL_DOMAIN;
  return domain ? `reply+${lead.reply_token}@${domain}` : process.env.EMAIL_FROM ?? "no-reply@example.com";
}

/** Builds a safe From header. EMAIL_FROM may be "addr@x.com" or "Name <addr@x.com>". */
export function fromHeader(displayName: string, emailFrom = process.env.EMAIL_FROM ?? ""): string {
  const addr = (emailFrom.match(/<([^>]+)>/)?.[1] ?? emailFrom).trim();
  const name = displayName.replace(/["\\<>\r\n]/g, "").trim().slice(0, 80);
  return name ? `"${name}" <${addr}>` : addr;
}

export async function sendViaResend(msg: OutboundEmail): Promise<SendResult> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // Same message id => Resend sends at most once, even if we retry after a timeout.
      ...(msg.idempotencyKey ? { "Idempotency-Key": msg.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: fromHeader(msg.fromName),
      to: [msg.to],
      reply_to: msg.replyTo,
      subject: msg.subject,
      text: msg.text,
      ...(msg.unsubscribeUrl
        ? { headers: { "List-Unsubscribe": `<${msg.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
        : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { id?: string };
  return { delivered: true, mode: "live", providerMessageId: data.id ?? null };
}

/** Extract the lead reply token from an address like reply+abc123@in.example.com */
export function tokenFromAddress(addr: string): string | null {
  const m = addr.toLowerCase().match(/reply\+([a-f0-9]{16,64})@/);
  return m ? m[1] : null;
}
