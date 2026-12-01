import type { Metadata } from "next";
import { getDictionary, href } from "@/lib/i18n/config";

/**
 * Self-referencing canonical + hreflang alternates for a public path.
 * Each language version is canonical to ITSELF (so Google indexes both English and Urdu pages) and
 * declares the other language; English is the x-default.
 */
export function seoAlternates(lang: string, path: string) {
  const p = path.startsWith("/") ? path : `/${path}`;
  return {
    canonical: href(lang, p),
    languages: { en: href("en", p), ur: href("ur", p), "x-default": href("en", p) },
  };
}

/** Metadata for a fixed storefront page: localized SEO title/description + canonical/hreflang. */
export function pageMeta(lang: string, key: string, path: string): Metadata {
  const [title, description] = getDictionary(lang).seo[key] ?? [];
  return { title, description, alternates: seoAlternates(lang, path) };
}
