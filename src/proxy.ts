import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Optimistic auth check + Supabase session refresh. Real authorisation happens
 * server-side (requireWorkspace) and in the database (RLS).
 */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const hasLocal = req.cookies.has("lr_session");
  let hasSupabase = false;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await sb.auth.getUser();
    hasSupabase = Boolean(data.user);
  }
  if (!hasLocal && !hasSupabase && (req.nextUrl.pathname.startsWith("/app") || req.nextUrl.pathname.startsWith("/onboarding"))) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return res;
}

export const config = {
  matcher: ["/app/:path*", "/onboarding"],
};
