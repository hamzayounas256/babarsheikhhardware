import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, href } from "@/lib/i18n/config";
import { Alert, buttonClass, Container } from "@/components/ui";
import { CatalogListing } from "@/components/storefront/listing";
import { ListingSkeleton, PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/spare-parts">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "spareParts", "/spare-parts");
}

export default async function SparePartsPage({ params, searchParams }: PageProps<"/[lang]/spare-parts">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.nav.spareParts} intro={t.spare.intro} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.spareParts }]}>
        <Link href={href(lang, "/find-a-spare-part")} className={buttonClass("accent", "md", "mt-4")}>{t.nav.findPart}</Link>
      </PageHeader>
      <Container className="py-8">
        <Alert tone="warning" className="mb-6">{t.product.safety}</Alert>
        <Suspense fallback={<ListingSkeleton />}>
          {searchParams.then((sp) => <CatalogListing lang={lang} searchParams={sp} basePath="/spare-parts" fixed={{ productTypes: ["spare_part"] }} />)}
        </Suspense>
      </Container>
    </>
  );
}
