import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCategoryByPath, getStaticSlugs } from "@/lib/data/public";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { stripHtml } from "@/lib/security/sanitize";
import { Container, MediaImage } from "@/components/ui";
import { Breadcrumbs } from "@/components/storefront/catalog";
import { CatalogListing } from "@/components/storefront/listing";
import { ListingSkeleton } from "@/components/storefront/page-header";

const toPath = (parts: string[]) => parts.map((p) => decodeURIComponent(p)).join("/").toLowerCase();

export async function generateMetadata({ params }: PageProps<"/[lang]/categories/[...path]">): Promise<Metadata> {
  const { lang, path } = await params;
  const found = await getCategoryByPath(toPath(path));
  if (!found) return {};
  const c = found.category;
  return {
    title: lang === "ur" ? `${pick(lang, c.name, c.name_ur)} — لاہور` : `${c.name} in Lahore`,
    description: stripHtml(pick(lang, c.description, c.description_ur), 160) || undefined,
    alternates: seoAlternates(lang, `/categories/${c.path}`),
  };
}

export async function generateStaticParams() {
  return (await getStaticSlugs("categories")).map((p) => ({ path: p.split("/") }));
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/[lang]/categories/[...path]">) {
  const { lang, path: parts } = await params;
  const path = toPath(parts);
  const found = await getCategoryByPath(path);
  if (!found) return notFoundOrRedirect(lang, `/categories/${path}`);
  const { category: c, breadcrumbs, children } = found;
  const t = getDictionary(lang);
  return (
    <>
      <div className="relative isolate border-b border-border bg-surface">
        {c.banner && <div className="absolute inset-0 -z-10 opacity-20"><MediaImage media={c.banner} alt="" sizes="100vw" priority /></div>}
        <Container className="py-8">
          <Breadcrumbs lang={lang} items={[{ label: t.nav.home, path: "/" }, { label: t.nav.categories, path: "/categories" },
            ...breadcrumbs.map((b) => ({ label: pick(lang, b.name, b.name_ur), path: `/categories/${b.path}` }))]} />
          <h1 className="text-3xl font-extrabold text-navy sm:text-4xl">{pick(lang, c.name, c.name_ur)}</h1>
          {(c.description || c.description_ur) && <p className="mt-2 max-w-3xl whitespace-pre-line text-muted">{pick(lang, c.description, c.description_ur)}</p>}
          {children.length > 0 && (
            <nav aria-label={t.catalog.subcategories} className="mt-5">
              <ul className="flex flex-wrap gap-2">
                {children.map((s) => (
                  <li key={s.id}><Link href={href(lang, `/categories/${s.path}`)} className="inline-flex min-h-10 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold hover:border-navy hover:text-navy">{pick(lang, s.name, s.name_ur)}</Link></li>
                ))}
              </ul>
            </nav>
          )}
        </Container>
      </div>
      <Container className="py-8">
        <Suspense fallback={<ListingSkeleton />}>
          {searchParams.then((sp) => <CatalogListing lang={lang} searchParams={sp} basePath={`/categories/${c.path}`} fixed={{ categoryPath: c.path }} categoryId={c.id} />)}
        </Suspense>
      </Container>
    </>
  );
}
