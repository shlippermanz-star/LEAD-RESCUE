import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseAuthEnabled, supabaseServer } from "@/lib/auth/supabase";

/**
 * Supabase email links (password recovery) land here. Supports both link styles:
 * ?code=... (default PKCE template) and ?token_hash=...&type=recovery (custom template).
 * Only internal destinations are allowed as `next`.
 */
const ALLOWED_NEXT = new Set(["/reset-password", "/app"]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = ALLOWED_NEXT.has(url.searchParams.get("next") ?? "") ? url.searchParams.get("next")! : "/app";
  const fail = NextResponse.redirect(new URL("/forgot-password?expired=1", url.origin));
  if (!supabaseAuthEnabled()) return fail;
  const sb = await supabaseServer();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const { error } = code
    ? await sb.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await sb.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("missing code") };
  return error ? fail : NextResponse.redirect(new URL(next, url.origin));
}
