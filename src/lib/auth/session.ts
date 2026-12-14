import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "lr_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

let cachedSecret: Uint8Array | null = null;

/** SESSION_SECRET is required in production. Locally we generate one and keep it in .data/. */
export function sessionSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  let s = process.env.SESSION_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) throw new Error("SESSION_SECRET must be set in production");
    const file = path.join(process.cwd(), ".data", "session-secret");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
    s = fs.readFileSync(file, "utf8").trim();
  }
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  cachedSecret = new TextEncoder().encode(s);
  return cachedSecret;
}

export interface SessionClaims {
  sub: string;
  email: string;
  demo?: boolean;
  /** Fingerprint of the password hash at sign-in: changing the password signs out every session. */
  pv?: string;
}

/** Short, non-reversible fingerprint of a password hash (never the hash itself) for the session cookie. */
export function passwordVersion(encryptedPassword: string): string {
  return crypto.createHash("sha256").update(`pv:${encryptedPassword}`).digest("base64url").slice(0, 16);
}

export async function signSession(c: SessionClaims): Promise<string> {
  return new SignJWT({ email: c.email, demo: Boolean(c.demo), pv: c.pv ?? "" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(c.sub)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .setIssuer("leadrescue")
    .sign(sessionSecret());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), { issuer: "leadrescue", algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    return { sub: payload.sub, email: String(payload.email ?? ""), demo: Boolean(payload.demo), pv: String(payload.pv ?? "") };
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE,
};
