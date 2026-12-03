import Link from "next/link";
import type { Metadata } from "next";
import { getHomePage, getServices, getSettings } from "@/lib/data/public";
import { seoAlternates } from "@/lib/seo/alternates";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { RenderSections } from "@/components/cms/render";
import { buttonClass, Container } from "@/components/ui";
import { localBusinessJsonLd } from "@/lib/seo/jsonld";

/**
 * Homepage. Renders the owner's published homepage from the page builder. Until one is published it shows a
 * fallback composed ONLY from real data (sections hide themselves when their data is empty).
 */
export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  return { alternates: seoAlternates(lang, "/") };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const [page, settings, services] = await Promise.all([getHomePage(), getSettings(), getServices()]);
  const jsonLd = localBusinessJsonLd(settings, services, lang);
  const ld = jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} /> : null;

  if (page) return <>{ld}<RenderSections sections={page.sections} lang={lang} /></>;

  const t = getDictionary(lang);
  const { business } = settings;
  return (
    <>
      {ld}
      <section className="bg-navy text-[var(--brand-on-navy)]">
        <Container className="py-16 sm:py-24">
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">{pick(lang, business.name, business.name_ur)}</h1>
          {(business.tagline || business.description) && (
            <p className="mt-4 max-w-2xl text-lg opacity-90">{pick(lang, business.tagline, business.tagline_ur) || pick(lang, business.description, business.description_ur)}</p>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={href(lang, "/products")} className={buttonClass("accent", "lg")}>{t.nav.products}</Link>
            <Link href={href(lang, "/repair")} className={buttonClass("outline", "lg", "border-white/40 bg-white/10 text-white hover:bg-white/20")}>{t.repair.title}</Link>
          </div>
        </Container>
      </section>
      <RenderSections lang={lang} sections={[
        { id: "f-cats", type: "category_grid", config: { source: "top_level", limit: 8 }, is_visible: true },
        { id: "f-feat", type: "featured_products", config: { limit: 8 }, is_visible: true },
        { id: "f-new", type: "new_arrivals", config: { limit: 8, background: "surface" }, is_visible: true },
        { id: "f-svc", type: "service_cards", config: { source: "all", limit: 6 }, is_visible: true },
        { id: "f-repair", type: "repair_cta", config: {}, is_visible: true },
        { id: "f-store", type: "store_info", config: {}, is_visible: true },
      ]} />
    </>
  );
}
