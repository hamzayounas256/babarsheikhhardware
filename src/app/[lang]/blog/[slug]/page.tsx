import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getBlogPost, getSettings, getStaticSlugs } from "@/lib/data/public";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, pick } from "@/lib/i18n/config";
import { mediaUrl } from "@/lib/media";
import { sanitizeHtml, stripHtml } from "@/lib/security/sanitize";
import { formatDate } from "@/lib/utils/format";
import { Container, MediaImage } from "@/components/ui";
import { Breadcrumbs } from "@/components/storefront/catalog";

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const p = await getBlogPost(slug);
  if (!p) return {};
  const description = stripHtml(pick(lang, p.excerpt, p.excerpt_ur) || pick(lang, p.body, p.body_ur), 160);
  return {
    title: pick(lang, p.title, p.title_ur), description: description || undefined, alternates: seoAlternates(lang, `/blog/${p.slug}`),
    openGraph: { type: "article", publishedTime: p.published_at ?? undefined, images: p.cover ? [{ url: mediaUrl(p.cover.storage_path)! }] : undefined },
  };
}

async function Post({ lang, slug }: { lang: string; slug: string }) {
  const [p, { business }] = await Promise.all([getBlogPost(slug), getSettings()]);
  if (!p) return notFoundOrRedirect(lang, `/blog/${slug}`);
  const t = getDictionary(lang);
  const title = pick(lang, p.title, p.title_ur);
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Article", headline: title, datePublished: p.published_at, dateModified: p.updated_at,
    ...(p.cover ? { image: mediaUrl(p.cover.storage_path) } : {}), inLanguage: lang, publisher: { "@type": "Organization", name: lang === "ur" && business.name_ur ? business.name_ur : business.name },
  };
  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Container className="max-w-3xl py-8">
        <Breadcrumbs lang={lang} items={[{ label: t.nav.home, path: "/" }, { label: t.nav.blog, path: "/blog" }, { label: title }]} />
        <h1 className="text-3xl font-extrabold text-navy sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted"><time dateTime={p.published_at ?? undefined}>{formatDate(p.published_at, lang)}</time></p>
        {p.cover && <div className="relative mt-6 aspect-[16/9] overflow-hidden rounded-card"><MediaImage media={p.cover} priority sizes="(max-width:768px) 100vw, 768px" /></div>}
        <div className="prose-content mt-8" dangerouslySetInnerHTML={{ __html: sanitizeHtml(pick(lang, p.body, p.body_ur)) }} />
      </Container>
    </article>
  );
}

export async function generateStaticParams() {
  return (await getStaticSlugs("blog")).map((slug) => ({ slug }));
}

export default async function BlogPostPage({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { lang, slug } = await params;
  return <Post lang={lang} slug={slug} />;
}
