import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: ["/", "/pricing"], disallow: ["/app", "/api", "/onboarding", "/invite", "/f/", "/auth"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
