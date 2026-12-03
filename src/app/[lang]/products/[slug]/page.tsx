import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getProduct, getProductCards, getSettings, getStaticSlugs } from "@/lib/data/public";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { mediaUrl } from "@/lib/media";
import { productJsonLd } from "@/lib/seo/jsonld";
import { stripHtml, sanitizeHtml } from "@/lib/security/sanitize";
import { toWhatsAppNumber } from "@/lib/utils/links";
import { Alert, Container } from "@/components/ui";
import { Breadcrumbs, ProductGrid } from "@/components/storefront/catalog";
import { CompareToggle, ProductPurchase } from "@/components/storefront/product-client";

export async function generateMetadata({ params }: PageProps<"/[lang]/products/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const p = await getProduct(slug);
  if (!p) return {};
  const name = pick(lang, p.name, p.name_ur);
  const description = stripHtml(pick(lang, p.shortDescription, p.shortDescription_ur) || pick(lang, p.description, p.description_ur), 160);
  const image = p.gallery[0] ? mediaUrl(p.gallery[0].storage_path) : null;
  return {
    title: name,
    description: description || undefined,
    alternates: seoAlternates(lang, `/products/${p.slug}`),
    openGraph: { title: name, description: description || undefined, images: image ? [{ url: image }] : undefined, type: "website" },
  };
}

async function Product({ lang, slug }: { lang: string; slug: string }) {
  const [p, { business }, allCats] = await Promise.all([getProduct(slug), getSettings(), getCategories()]);
  if (!p) return notFoundOrRedirect(lang, `/products/${slug}`);
  const t = getDictionary(lang);
  const name = pick(lang, p.name, p.name_ur);
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const pageUrl = `${base}${href(lang, `/products/${p.slug}`)}`;
  const related = await getProductCards(p.relatedIds);
  const description = sanitizeHtml(pick(lang, p.description, p.description_ur));
  const crumbs = [
    { label: t.nav.home, path: "/" }, { label: t.catalog.allProducts, path: "/products" },
    ...(p.primaryCategory ? p.primaryCategory.path.split("/").map((_, i, parts) => {
      const path = parts.slice(0, i + 1).join("/");
      const cat = allCats.find((c) => c.path === path) ?? p.categories.find((c: { path: string }) => c.path === path);
      return { label: cat ? pick(lang, cat.name, cat.name_ur) : parts[i], path: `/categories/${path}` };
    }) : []),
    { label: name },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd(p, pageUrl, lang)).replace(/</g, "\\u003c") }} />
      <Container className="py-6">
        <Breadcrumbs items={crumbs} lang={lang} />
        <div className="mb-6">
          {p.brand && <Link href={href(lang, `/brands/${p.brand.slug}`)} className="text-sm font-bold uppercase tracking-wide text-orange-strong hover:underline">{pick(lang, p.brand.name, p.brand.name_ur)}</Link>}
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy sm:text-[2.6rem] sm:leading-tight">{name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
            {p.model && <span>{t.product.model}: <span className="font-mono text-foreground">{p.model}</span></span>}
            {p.partNumber && <span>{t.product.partNumber}: <span className="font-mono text-foreground">{p.partNumber}</span></span>}
            <CompareToggle id={p.id} labels={{ add: t.product.compare, added: t.product.compared }} />
          </div>
          {(p.shortDescription || p.shortDescription_ur) && <p className="mt-3 max-w-3xl text-lg text-muted">{pick(lang, p.shortDescription, p.shortDescription_ur)}</p>}
        </div>

        <ProductPurchase
          product={{ id: p.id, slug: p.slug, name, priceMode: p.priceMode }}
          variants={p.variants} axes={p.axes} gallery={p.gallery} lang={lang} artHint={`${p.primaryCategory?.path ?? ""}/${p.name}`}
          whatsappNumber={toWhatsAppNumber(business.whatsapp)} basketHref={href(lang, "/basket")} pageUrl={pageUrl}
          labels={{
            addToBasket: t.product.addToBasket, added: t.product.added, quantity: t.product.quantity, decrease: t.product.decrease,
            increase: t.product.increase, priceOnRequest: t.product.priceOnRequest, whatsapp: t.product.whatsapp, sku: t.product.sku,
            unavailableCombo: t.product.unavailableCombo, share: t.product.share, copied: t.product.copied,
            selectOption: t.product.selectOption, viewBasket: t.nav.basket, availability: t.availability,
          }}
        />

        {p.safety && <Alert tone="warning" className="mt-8">{t.product.safety}</Alert>}

        <div className="mt-10 grid gap-8 lg:grid-cols-3">
          <div className="space-y-8 lg:col-span-2">
            {description && (
              <section><h2 className="mb-3 text-xl font-extrabold text-navy">{t.product.description}</h2><div className="prose-content" dangerouslySetInnerHTML={{ __html: description }} /></section>
            )}
            {p.videos.length > 0 && (
              <section><h2 className="mb-3 text-xl font-extrabold text-navy">{t.product.video}</h2>
                <ul className="space-y-2">{p.videos.map((v) => <li key={v}><a href={v} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-strong underline">{v}</a></li>)}</ul>
              </section>
            )}
            {(p.compatibility.length > 0 || p.compatibilityNotes) && (
              <section>
                <h2 className="mb-3 text-xl font-extrabold text-navy">{t.product.compatibility}</h2>
                {p.compatibility.length > 0 && (
                  <>
                    <p className="mb-2 text-sm text-muted">{t.product.compatibleWith}:</p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {p.compatibility.map((c: { brand: string | null; type: string; model: string; name: string | null; notes: string | null }, i: number) => (
                        <li key={i} className="rounded-card border border-border bg-surface p-3 text-sm"><strong>{[c.brand, c.type].filter(Boolean).join(" ")}</strong> — <span className="font-mono">{c.model}</span>{c.notes && <p className="text-muted">{c.notes}</p>}</li>
                      ))}
                    </ul>
                  </>
                )}
                {p.compatibilityNotes && <p className="mt-3 whitespace-pre-line text-muted">{p.compatibilityNotes}</p>}
              </section>
            )}
          </div>
          <aside className="space-y-6">
            {p.specifications.length > 0 && (
              <section className="rounded-card border border-border bg-surface p-5">
                <h2 className="mb-3 text-lg font-extrabold text-navy">{t.product.specifications}</h2>
                <dl className="divide-y divide-border text-sm">
                  {p.specifications.map((s: { label: string; label_ur: string | null; value: string; value_ur: string | null }, i: number) => (
                    <div key={i} className="grid grid-cols-2 gap-3 py-2"><dt className="text-muted">{pick(lang, s.label, s.label_ur)}</dt><dd className="font-semibold">{pick(lang, s.value, s.value_ur)}</dd></div>
                  ))}
                </dl>
              </section>
            )}
            {(p.warranty || p.warranty_ur) && (
              <section className="rounded-card border border-border bg-surface p-5"><h2 className="mb-2 text-lg font-extrabold text-navy">{t.product.warranty}</h2><p className="whitespace-pre-line text-sm">{pick(lang, p.warranty, p.warranty_ur)}</p></section>
            )}
            {p.documents.length > 0 && (
              <section className="rounded-card border border-border bg-surface p-5">
                <h2 className="mb-2 text-lg font-extrabold text-navy">{t.product.documents}</h2>
                <ul className="space-y-2 text-sm">{p.documents.map((d) => <li key={d.id}><a href={mediaUrl(d.storage_path)!} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-strong underline">{d.caption || d.alt_text || "PDF"}</a></li>)}</ul>
              </section>
            )}
          </aside>
        </div>

        {related.length > 0 && (
          <section className="mt-14">
            <h2 className="mb-5 text-2xl font-extrabold text-navy">{t.product.related}</h2>
            <ProductGrid items={related.slice(0, 8)} lang={lang} />
          </section>
        )}
      </Container>
    </>
  );
}

export async function generateStaticParams() {
  return (await getStaticSlugs("products")).map((slug) => ({ slug }));
}

/** Params are resolved before streaming so a missing product returns a real HTTP 404 (or 301 redirect). */
export default async function ProductPage({ params }: PageProps<"/[lang]/products/[slug]">) {
  const { lang, slug } = await params;
  return <Product lang={lang} slug={slug} />;
}
