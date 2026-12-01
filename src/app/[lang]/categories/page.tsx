import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getCategoryTree } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { Container, EmptyState, MediaImage } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/categories">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "categories", "/categories");
}

export default async function CategoriesPage({ params }: PageProps<"/[lang]/categories">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const tree = await getCategoryTree();
  return (
    <>
      <PageHeader lang={lang} title={t.nav.categories} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.categories }]} />
      <Container className="py-8">
        {tree.length === 0 ? <EmptyState title={t.catalog.noProducts} text={t.catalog.noProductsHelp} /> : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tree.map((c) => (
              <section key={c.id} className="overflow-hidden rounded-card border border-border bg-surface shadow-card">
                <Link href={href(lang, `/categories/${c.path}`)} className="group flex items-center gap-4 p-4">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-card bg-surface-muted"><MediaImage media={c.image} alt="" sizes="80px" fallbackLabel={c.name} /></div>
                  <h2 className="text-lg font-extrabold text-navy group-hover:underline">{pick(lang, c.name, c.name_ur)}</h2>
                </Link>
                {c.children.length > 0 && (
                  <ul className="flex flex-wrap gap-2 border-t border-border p-4">
                    {c.children.map((s) => (
                      <li key={s.id}><Link href={href(lang, `/categories/${s.path}`)} className="inline-block rounded-full border border-border px-3 py-1 text-sm hover:border-navy hover:text-navy">{pick(lang, s.name, s.name_ur)}</Link></li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </Container>
    </>
  );
}
