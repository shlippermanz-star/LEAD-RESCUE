import crypto from "node:crypto";
import { sessionSecret } from "../auth/session";
import type { Business } from "../types";

/**
 * Signed, non-expiring unsubscribe tokens: "<leadId>.<hmac>". The HMAC (keyed with SESSION_SECRET)
 * means nobody can unsubscribe someone else by guessing ids. CASL requires the link to work for 60+ days,
 * so tokens never expire.
 */
function sign(leadId: string): string {
  return crypto.createHmac("sha256", Buffer.from(sessionSecret())).update(`unsubscribe:${leadId}`).digest("base64url").slice(0, 32);
}

export function unsubscribeToken(leadId: string): string {
  return `${leadId}.${sign(leadId)}`;
}

/** Returns the lead id if the token is genuine, else null (constant-time comparison). */
export function verifyUnsubscribeToken(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{32})$/.exec(token ?? "");
  if (!m) return null;
  const expected = Buffer.from(sign(m[1]));
  const got = Buffer.from(m[2]);
  return expected.length === got.length && crypto.timingSafeEqual(expected, got) ? m[1] : null;
}

/** Public unsubscribe URL, or null when APP_URL isn't configured (then only "reply STOP" is offered). */
export function unsubscribeUrl(leadId: string): string | null {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  return base ? `${base}/u/${unsubscribeToken(leadId)}` : null;
}

/**
 * Footer added to every customer email at send time (never written by the AI):
 * who is sending, how to reach them, and how to stop emails.
 */
export function emailFooter(business: Pick<Business, "name" | "phone" | "email" | "mailing_address">, url: string | null): string {
  const contact = [business.phone, business.email].map((s) => (s ?? "").trim()).filter(Boolean).join(" · ");
  const lines = [
    "--",
    business.name.trim(),
    ...(business.mailing_address?.trim() ? [business.mailing_address.trim()] : []),
    ...(contact ? [contact] : []),
    url ? `Don't want more emails about this request? Unsubscribe: ${url} (or reply STOP)` : "Don't want more emails about this request? Reply STOP.",
  ];
  return lines.join("\n");
}
