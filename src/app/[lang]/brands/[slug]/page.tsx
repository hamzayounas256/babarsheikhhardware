import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getBrand, getStaticSlugs } from "@/lib/data/public";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, pick } from "@/lib/i18n/config";
import { stripHtml } from "@/lib/security/sanitize";
import { Container, MediaImage } from "@/components/ui";
import { CatalogListing } from "@/components/storefront/listing";
import { ListingSkeleton, PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/brands/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const b = await getBrand(slug);
  if (!b) return {};
  return { title: pick(lang, b.name, b.name_ur), description: stripHtml(pick(lang, b.description, b.description_ur), 160) || undefined, alternates: seoAlternates(lang, `/brands/${b.slug}`) };
}

export async function generateStaticParams() {
  return (await getStaticSlugs("brands")).map((slug) => ({ slug }));
}

export default async function BrandPage({ params, searchParams }: PageProps<"/[lang]/brands/[slug]">) {
  const { lang, slug } = await params;
  const b = await getBrand(slug);
  if (!b) return notFoundOrRedirect(lang, `/brands/${slug}`);
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={pick(lang, b.name, b.name_ur)} intro={pick(lang, b.description, b.description_ur)}
        crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.brands, path: "/brands" }, { label: pick(lang, b.name, b.name_ur) }]}>
        {b.logo && <div className="relative mt-4 h-16 w-40"><MediaImage media={b.logo} alt={b.name} className="object-contain" sizes="160px" /></div>}
      </PageHeader>
      <Container className="py-8">
        <Suspense fallback={<ListingSkeleton />}>
          {searchParams.then((sp) => <CatalogListing lang={lang} searchParams={sp} basePath={`/brands/${b.slug}`} fixed={{ brandIds: [b.id] }} hideBrandFilter />)}
        </Suspense>
      </Container>
    </>
  );
}
