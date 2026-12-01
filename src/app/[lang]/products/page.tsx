import type { Metadata } from "next";
import { Suspense } from "react";
import { getDictionary } from "@/lib/i18n/config";
import { Container } from "@/components/ui";
import { CatalogListing } from "@/components/storefront/listing";
import { ListingSkeleton, PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/products">): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(lang).catalog.allProducts, alternates: { canonical: lang === "ur" ? "/ur/products" : "/products" } };
}

export default async function ProductsPage({ params, searchParams }: PageProps<"/[lang]/products">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.catalog.allProducts} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.catalog.allProducts }]} />
      <Container className="py-8">
        <Suspense fallback={<ListingSkeleton />}>
          {searchParams.then((sp) => <CatalogListing lang={lang} searchParams={sp} basePath="/products" />)}
        </Suspense>
      </Container>
    </>
  );
}
