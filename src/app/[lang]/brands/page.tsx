import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getBrands } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { Container, EmptyState, MediaImage } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/brands">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "brands", "/brands");
}

export default async function BrandsPage({ params }: PageProps<"/[lang]/brands">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const brands = await getBrands();
  return (
    <>
      <PageHeader lang={lang} title={t.nav.brands} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.brands }]} />
      <Container className="py-8">
        {brands.length === 0 ? <EmptyState title={t.catalog.noProducts} /> : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {brands.map((b) => (
              <li key={b.id}>
                <Link href={href(lang, `/brands/${b.slug}`)} className="flex h-full flex-col items-center gap-3 rounded-card border border-border bg-surface p-5 text-center shadow-card hover:border-navy">
                  <div className="relative h-16 w-full">{b.logo ? <MediaImage media={b.logo} alt="" className="object-contain" sizes="200px" /> : null}</div>
                  <span className="font-bold">{pick(lang, b.name, b.name_ur)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </>
  );
}
