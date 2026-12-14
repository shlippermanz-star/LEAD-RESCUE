import crypto from "node:crypto";

export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Client IP for rate limiting. On Vercel, x-vercel-forwarded-for / x-forwarded-for are set by the
 * platform and client-supplied values are overwritten (no spoofing). If you host elsewhere, make sure
 * your reverse proxy also overwrites X-Forwarded-For, or per-IP limits can be bypassed.
 */
export function requestIp(req: Request): string {
  return ipFromHeaders(req.headers);
}

/** Same rule as requestIp, for server actions (which get headers(), not a Request). */
export function ipFromHeaders(h: Pick<Headers, "get">): string {
  const raw = h.get("x-vercel-forwarded-for") ?? h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown";
  return raw.split(",")[0].trim().slice(0, 64) || "unknown";
}
