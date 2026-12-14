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

/**
 * Reads a request body as text but stops at `maxBytes`, even when the client sends no
 * Content-Length (chunked uploads). Returns null if the body is too large.
 */
export async function readBodyLimited(req: Request, maxBytes: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
