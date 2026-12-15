import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const isHttps = (process.env.APP_URL ?? "").startsWith("https://");

/**
 * Content Security Policy (Next.js "without nonces" setup, so pages can stay static/cached).
 * Blocks scripts, frames, plugins and form posts to other sites; Stripe Checkout is the only outside form target.
 */
function csp(frameAncestors: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    `frame-ancestors ${frameAncestors}`,
    ...(isHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp("'none'") },
  ...(isHttps ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Revisiting a page within 30 s is instant (client cache). Every save calls revalidatePath,
    // which clears this cache, and pages auto-refresh every 20 s, so data never goes stale.
    staleTimes: { dynamic: 30 },
  },
  // PGlite (embedded local Postgres) ships WASM + data files; keep it out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/**", "./src/lib/db/local-auth-stub.sql"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // The public inquiry form (/f/...) may be embedded in a customer's own website; everything else may not be framed.
    const embeddable = securityHeaders
      .filter((h) => h.key !== "X-Frame-Options" && h.key !== "Content-Security-Policy")
      .concat({ key: "Content-Security-Policy", value: csp("*") });
    return [
      { source: "/((?!f/).*)", headers: securityHeaders },
      { source: "/f/:path*", headers: embeddable },
    ];
  },
};

export default nextConfig;
