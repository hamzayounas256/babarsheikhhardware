import { en } from "./en";
import { ur } from "./ur";

export const locales = ["en", "ur"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export type Dictionary = typeof en;
const dictionaries: Record<Locale, Dictionary> = { en, ur };

export function isLocale(v: string | undefined | null): v is Locale {
  return v === "en" || v === "ur";
}

export function getDictionary(lang: string): Dictionary {
  return dictionaries[isLocale(lang) ? lang : defaultLocale];
}

export function dir(lang: string): "ltr" | "rtl" {
  return lang === "ur" ? "rtl" : "ltr";
}

/**
 * Public URL for a path in a locale. English is unprefixed (/products), Urdu is /ur/products.
 * The proxy rewrites unprefixed paths to /en internally.
 */
export function href(lang: string, path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (lang === "ur") return p === "/" ? "/ur" : `/ur${p}`;
  return p;
}

/** Pick the Urdu value when browsing in Urdu and it exists, otherwise the English one (fallback). */
export function pick(lang: string, en: string | null | undefined, ur: string | null | undefined): string {
  if (lang === "ur" && ur && ur.trim()) return ur;
  return en ?? "";
}
