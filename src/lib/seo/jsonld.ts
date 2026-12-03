import type { PublicSettings, ProductDetail } from "@/lib/data/public";
import { mediaUrl } from "@/lib/media";
import { days } from "@/lib/settings/schema";

const ur = (lang: string | undefined, en: string | null | undefined, u: string | null | undefined) => (lang === "ur" && u && u.trim() ? u : en ?? "");
const path = (lang: string | undefined, p: string) => (lang === "ur" ? `/ur${p === "/" ? "" : p}` : p === "/" ? "" : p);
const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/**
 * LocalBusiness structured data built ONLY from owner-configured facts. Nothing is invented:
 * missing fields are omitted, and no ratings/reviews are ever emitted.
 */
export function localBusinessJsonLd({ business, logo, site: siteSettings }: PublicSettings, services: { name: string; name_ur?: string | null; slug: string; summary: string | null; summary_ur?: string | null }[] = [], lang = "en") {
  const dayMap: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
  const hours = days
    .map((d) => business.opening_hours.find((h) => h.day === d))
    .filter((h) => h && !h.closed && h.open && h.close)
    .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: dayMap[h!.day], opens: h!.open, closes: h!.close }));
  return {
    "@context": "https://schema.org",
    "@type": "HardwareStore",
    "@id": `${site()}/#business`,
    name: ur(lang, business.name, business.name_ur),
    inLanguage: lang,
    ...(lang === "ur" ? (business.description_ur ? { description: business.description_ur } : {})
      : (business.description ?? siteSettings.seo_description ? { description: business.description ?? siteSettings.seo_description } : {})),
    url: `${site()}${path(lang, "/")}`,
    image: `${site()}/api/og`,
    logo: logo ? mediaUrl(logo.storage_path) : `${site()}/04-standalone-icon.svg`,
    ...(business.phone ? { telephone: business.phone } : {}),
    ...(business.email ? { email: business.email } : {}),
    ...(business.address ? { address: { "@type": "PostalAddress", streetAddress: ur(lang, business.address, business.address_ur), addressLocality: business.city, addressRegion: "Punjab", addressCountry: "PK" } } : {}),
    areaServed: { "@type": "City", name: business.city },
    ...(services.length ? {
      hasOfferCatalog: {
        "@type": "OfferCatalog", name: lang === "ur" ? "مرمت اور تنصیب کی خدمات" : "Repair & installation services",
        itemListElement: services.map((x) => ({
          "@type": "Offer",
          itemOffered: { "@type": "Service", name: ur(lang, x.name, x.name_ur), url: `${site()}${path(lang, `/services/${x.slug}`)}`, ...(ur(lang, x.summary, x.summary_ur) ? { description: ur(lang, x.summary, x.summary_ur) } : {}) },
        })),
      },
    } : {}),
    ...(business.latitude !== undefined && business.longitude !== undefined ? { geo: { "@type": "GeoCoordinates", latitude: business.latitude, longitude: business.longitude } } : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(business.maps_url ? { hasMap: business.maps_url } : {}),
    sameAs: Object.values(business.social).filter(Boolean),
    currenciesAccepted: "PKR",
  };
}

/** Product structured data: only real prices/availability; quote-only products get no Offer price. */
export function productJsonLd(p: NonNullable<ProductDetail>, url: string, lang = "en") {
  const avail: Record<string, string> = {
    in_stock: "https://schema.org/InStock", low_stock: "https://schema.org/LimitedAvailability",
    out_of_stock: "https://schema.org/OutOfStock", made_to_order: "https://schema.org/PreOrder", discontinued: "https://schema.org/Discontinued",
  };
  const offers = p.priceMode === "fixed"
    ? p.variants.filter((v) => v.price !== null).map((v) => ({
        "@type": "Offer", sku: v.sku, price: v.price!.toFixed(2), priceCurrency: "PKR",
        availability: avail[v.availability] ?? avail.out_of_stock, url,
      }))
    : [];
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: ur(lang, p.name, p.name_ur),
    inLanguage: lang,
    sku: p.variants[0]?.sku,
    ...(p.model ? { model: p.model } : {}),
    ...(p.partNumber ? { mpn: p.partNumber } : {}),
    ...(p.brand ? { brand: { "@type": "Brand", name: ur(lang, p.brand.name, p.brand.name_ur) } } : {}),
    ...(ur(lang, p.shortDescription, p.shortDescription_ur) ? { description: ur(lang, p.shortDescription, p.shortDescription_ur) } : {}),
    image: p.gallery.map((m) => mediaUrl(m.storage_path)).filter(Boolean),
    url,
    ...(offers.length ? { offers } : {}),
  };
}

/** Service structured data for a published repair/installation service (no invented prices or ratings). */
export function serviceJsonLd(svc: { name: string; slug: string; summary: string | null; category?: { name: string } | null }, business: { name: string; city: string }, lang = "en") {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: svc.name,
    serviceType: svc.category?.name ?? svc.name,
    inLanguage: lang,
    url: `${site()}${path(lang, `/services/${svc.slug}`)}`,
    ...(svc.summary ? { description: svc.summary } : {}),
    provider: { "@type": "HardwareStore", "@id": `${site()}/#business`, name: business.name },
    areaServed: { "@type": "City", name: business.city },
  };
}
