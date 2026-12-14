import "server-only";
import crypto from "node:crypto";
import { asService } from "../db/client";
import { sendViaResend } from "../email/provider";
import { rateLimit } from "../rate-limit";
import { hashPassword } from "./password";
import { sessionSecret } from "./session";
import { supabaseAuthEnabled, supabaseServer } from "./supabase";

/**
 * Password reset.
 * - Supabase mode: Supabase emails the link; /auth/confirm turns it into a session; the user picks a new password.
 * - Local mode: we sign a token "<userId>.<expiry>.<mac>". The MAC covers the CURRENT password hash,
 *   so a link stops working as soon as the password changes (single use). Links last 1 hour.
 * The response never reveals whether an account exists.
 */
const TTL_SECONDS = 3600;
export const RESET_SENT_MESSAGE = "If an account exists for that email, we've sent a link to reset your password. It works for 1 hour.";

function mac(userId: string, expiry: number, pwHash: string): string {
  return crypto.createHmac("sha256", Buffer.from(sessionSecret())).update(`reset:${userId}:${expiry}:${pwHash}`).digest("base64url");
}

export function makeResetToken(userId: string, pwHash: string, now = Date.now()): string {
  const expiry = Math.floor(now / 1000) + TTL_SECONDS;
  return `${userId}.${expiry}.${mac(userId, expiry, pwHash)}`;
}

/** Returns the user id if the token is genuine, unexpired and the password hasn't changed since. */
export async function verifyResetToken(token: string, now = Date.now()): Promise<string | null> {
  const m = /^([0-9a-f-]{36})\.(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!m) return null;
  const [, userId, exp, got] = m;
  if (Number(exp) * 1000 < now) return null;
  const row = (await asService((db) => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [userId])))[0];
  if (!row) return null;
  const want = Buffer.from(mac(userId, Number(exp), row.encrypted_password));
  const g = Buffer.from(got);
  return want.length === g.length && crypto.timingSafeEqual(want, g) ? userId : null;
}

function appUrl(): string | null {
  return process.env.APP_URL?.replace(/\/$/, "") ?? null;
}

export async function requestPasswordReset(rawEmail: string, ip: string): Promise<{ ok: boolean; message: string }> {
  const email = rawEmail.trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "Enter a valid email address." };
  const allowed = (await rateLimit(`reset-ip:${ip}`, 5, 3600)) && (await rateLimit(`reset-acct:${email}`, 3, 3600));
  if (!allowed) return { ok: false, message: "Too many reset requests. Try again in an hour." };

  if (supabaseAuthEnabled()) {
    const base = appUrl();
    const sb = await supabaseServer();
    await sb.auth.resetPasswordForEmail(email, base ? { redirectTo: `${base}/auth/confirm?next=/reset-password` } : undefined);
    return { ok: true, message: RESET_SENT_MESSAGE };
  }

  const user = (await asService((db) => db.query<{ id: string; encrypted_password: string }>(`select id, encrypted_password from auth.users where email = $1`, [email])))[0];
  if (!user) return { ok: true, message: RESET_SENT_MESSAGE };
  const path = `/reset-password?token=${encodeURIComponent(makeResetToken(user.id, user.encrypted_password))}`;
  const base = appUrl();
  const canEmail = process.env.EMAIL_MODE === "live" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM && base;
  if (canEmail) {
    await sendViaResend({
      to: email,
      fromName: "LeadRescue",
      replyTo: process.env.EMAIL_FROM!,
      subject: "Reset your LeadRescue password",
      text: `Someone (hopefully you) asked to reset your LeadRescue password.\n\nReset it here (works for 1 hour, once):\n${base}${path}\n\nIf you didn't ask for this, you can ignore this email. Your password won't change.`,
    });
  } else if (process.env.NODE_ENV !== "production") {
    // Local development only: there is no email provider, so print the link for the developer.
    console.info(`[dev] Password reset link for ${email}: ${base ?? "http://localhost:3000"}${path}`);
  } else {
    console.warn("Password reset requested but email sending is not configured (EMAIL_MODE=live, RESEND_API_KEY, EMAIL_FROM, APP_URL).");
  }
  return { ok: true, message: RESET_SENT_MESSAGE };
}

/** Local mode: set a new password with a valid token. Returns the user id + email to sign them in. */
export async function resetPasswordWithToken(token: string, newPassword: string): Promise<{ id: string; email: string } | null> {
  const userId = await verifyResetToken(token);
  if (!userId) return null;
  const hash = await hashPassword(newPassword);
  const r = await asService((db) => db.query<{ id: string; email: string }>(`update auth.users set encrypted_password = $2 where id = $1 returning id, email`, [userId, hash]));
  return r[0] ?? null;
}
