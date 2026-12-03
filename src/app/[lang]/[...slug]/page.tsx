import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getForm, getPage, getStaticSlugs } from "@/lib/data/public";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, pick } from "@/lib/i18n/config";
import { Alert, Container } from "@/components/ui";
import { RenderSections } from "@/components/cms/render";
import { PageHeader } from "@/components/storefront/page-header";
import { CustomForm } from "@/components/forms/public-forms";

const toSlug = (parts: string[]) => parts.map((p) => decodeURIComponent(p)).join("/").toLowerCase();

export async function generateMetadata({ params }: PageProps<"/[lang]/[...slug]">): Promise<Metadata> {
  const { slug, lang } = await params;
  const page = await getPage(toSlug(slug));
  if (!page) return {};
  return {
    title: lang === "ur" ? (page.title_ur ?? page.title) : (page.seo?.title ?? page.title),
    description: lang === "ur" ? (page.description_ur ?? page.seo?.description) : page.seo?.description,
    robots: page.seo?.noindex ? { index: false } : undefined,
    alternates: seoAlternates(lang, `/${page.slug}`),
  };
}

/**
 * Owner-created CMS pages (About, policies, custom landing pages). A page whose slug starts with
 * "forms/" also renders the custom form with the same key, e.g. /forms/bulk-order -> form "bulk-order".
 */
async function CmsPage({ lang, slug }: { lang: string; slug: string }) {
  const page = await getPage(slug);
  if (!page) return notFoundOrRedirect(lang, `/${slug}`);
  const t = getDictionary(lang);
  const form = slug.startsWith("forms/") ? await getForm(slug.slice(6)) : null;
  const title = pick(lang, page.title, page.title_ur);
  const hasHero = page.sections[0]?.type === "hero_banner" || page.sections[0]?.type === "hero_slider";
  return (
    <>
      {!hasHero && <PageHeader lang={lang} title={title} crumbs={[{ label: t.nav.home, path: "/" }, { label: title }]} />}
      {page.isLegal && !page.legalApproved && (
        <Container className="pt-6"><Alert tone="warning">{t.common.pendingReview}</Alert></Container>
      )}
      <RenderSections sections={page.sections} lang={lang} />
      {form && (
        <Container className="max-w-2xl py-10">
          <CustomForm lang={lang} formKey={form.key} fields={form.fields} successMessage={form.success_message} />
        </Container>
      )}
    </>
  );
}

export async function generateStaticParams() {
  return (await getStaticSlugs("pages")).map((s) => ({ slug: s.split("/") }));
}

/** Resolved before streaming: unknown addresses get a real 404 (or the owner's redirect). */
export default async function Page({ params }: PageProps<"/[lang]/[...slug]">) {
  const { lang, slug } = await params;
  return <CmsPage lang={lang} slug={toSlug(slug)} />;
}
