import type { MetadataRoute } from "next";
import { getSettings, getSitemapData } from "@/lib/data/public";

/**
 * XML sitemap of PUBLISHED, indexable content only (anon client + RLS). Admin, auth, preview, tracking,
 * basket, compare and search URLs are never listed. English and Urdu alternates are declared.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const [{ site }, d] = await Promise.all([getSettings(), getSitemapData()]);
  if (!site.search_engine_visible) return [];

  const entry = (path: string, lastModified?: string | null, priority = 0.6): MetadataRoute.Sitemap[number] => ({
    url: `${base}${path}`,
    lastModified: lastModified ? new Date(lastModified) : undefined,
    priority,
    alternates: { languages: { en: `${base}${path}`, ur: `${base}/ur${path === "/" ? "" : path}` } },
  });

  return [
    entry("/", null, 1),
    entry("/products", null, 0.9),
    entry("/categories", null, 0.8),
    entry("/brands", null, 0.5),
    entry("/spare-parts", null, 0.7),
    entry("/services", null, 0.8),
    entry("/repair", null, 0.7),
    entry("/find-a-spare-part", null, 0.6),
    entry("/contact", null, 0.6),
    ...d.categories.map((c) => entry(`/categories/${c.path}`, c.updated_at, 0.7)),
    ...d.products.map((p) => entry(`/products/${p.slug}`, p.updated_at, 0.8)),
    ...d.brands.map((b) => entry(`/brands/${b.slug}`, b.updated_at, 0.4)),
    ...d.services.map((s) => entry(`/services/${s.slug}`, s.updated_at, 0.7)),
    ...d.posts.map((p) => entry(`/blog/${p.slug}`, p.updated_at, 0.5)),
    ...d.pages.filter((p) => !p.is_home).map((p) => entry(`/${p.slug}`, p.published_at, 0.5)),
  ];
}
