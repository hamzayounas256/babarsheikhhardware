import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getGalleries } from "@/lib/data/public";
import { getDictionary, pick } from "@/lib/i18n/config";
import { Container, EmptyState, MediaImage } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/gallery">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "gallery", "/gallery");
}

export default async function GalleryPage({ params }: PageProps<"/[lang]/gallery">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const galleries = (await getGalleries()).filter((g) => g.items.length);
  return (
    <>
      <PageHeader lang={lang} title={t.nav.gallery} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.gallery }]} />
      <Container className="space-y-12 py-8">
        {!galleries.length && <EmptyState title={t.nav.gallery} />}
        {galleries.map((g) => (
          <section key={g.id}>
            <h2 className="mb-2 text-2xl font-extrabold text-navy">{pick(lang, g.title, g.title_ur)}</h2>
            {g.description && <p className="mb-4 text-muted">{g.description}</p>}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {g.items.map((it, i) => (
                <figure key={i} className="overflow-hidden rounded-card border border-border bg-surface">
                  <div className="relative aspect-square"><MediaImage media={it.media} sizes="(max-width:768px) 50vw, 25vw" /></div>
                  {(it.caption || it.caption_ur) && <figcaption className="p-2 text-sm text-muted">{pick(lang, it.caption, it.caption_ur)}</figcaption>}
                </figure>
              ))}
            </div>
          </section>
        ))}
      </Container>
    </>
  );
}
