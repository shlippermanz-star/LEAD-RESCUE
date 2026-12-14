import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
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
    const embeddable = securityHeaders.filter((h) => h.key !== "X-Frame-Options").concat({ key: "Content-Security-Policy", value: "frame-ancestors *" });
    return [
      { source: "/((?!f/).*)", headers: securityHeaders },
      { source: "/f/:path*", headers: embeddable },
    ];
  },
};

export default nextConfig;
