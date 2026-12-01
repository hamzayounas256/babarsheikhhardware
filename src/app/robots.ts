import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/data/public";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const { site } = await getSettings();
  if (!site.search_engine_visible) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // private, transactional and infinite-combination URLs
      disallow: ["/admin", "/preview", "/login", "/forgot-password", "/reset-password", "/auth", "/api", "/basket", "/compare", "/track", "/search", "/ur/basket", "/ur/compare", "/ur/track", "/ur/search", "/*?*sort=", "/*?*page="],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
