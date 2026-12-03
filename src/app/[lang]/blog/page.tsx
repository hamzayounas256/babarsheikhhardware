import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getBlogPosts } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { formatDate } from "@/lib/utils/format";
import { Badge, Container, EmptyState, MediaImage } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/blog">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "blog", "/blog");
}

export default async function BlogPage({ params }: PageProps<"/[lang]/blog">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const posts = await getBlogPosts("all", 60);
  return (
    <>
      <PageHeader lang={lang} title={t.nav.blog} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.blog }]} />
      <Container className="py-8">
        {!posts.length ? <EmptyState title={t.nav.blog} /> : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <article key={p.id} className="group relative overflow-hidden rounded-card border border-border bg-surface shadow-card">
                <div className="relative aspect-[16/9] bg-surface-muted"><MediaImage media={p.cover} alt="" sizes="(max-width:768px) 100vw, 33vw" /></div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    {p.kind === "buying_guide" && <Badge tone="accent">{t.common.buyingGuide}</Badge>}
                    <time dateTime={p.published_at ?? undefined}>{formatDate(p.published_at, lang)}</time>
                  </div>
                  <h2 className="mt-2 text-lg font-bold"><Link href={href(lang, `/blog/${p.slug}`)} className="after:absolute after:inset-0 group-hover:text-navy">{pick(lang, p.title, p.title_ur)}</Link></h2>
                  {p.excerpt && <p className="mt-2 line-clamp-3 text-sm text-muted">{pick(lang, p.excerpt, p.excerpt_ur)}</p>}
                </div>
              </article>
            ))}
          </div>
        )}
      </Container>
    </>
  );
}
