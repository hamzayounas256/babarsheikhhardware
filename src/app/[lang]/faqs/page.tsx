import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getFaqs } from "@/lib/data/public";
import { getDictionary } from "@/lib/i18n/config";
import { Container, EmptyState } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { FaqList } from "@/components/cms/render";

export async function generateMetadata({ params }: PageProps<"/[lang]/faqs">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "faqs", "/faqs");
}

export default async function FaqsPage({ params }: PageProps<"/[lang]/faqs">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const faqs = await getFaqs("general", undefined, 200);
  return (
    <>
      <PageHeader lang={lang} title={t.nav.faqs} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.faqs }]} />
      <Container className="max-w-3xl py-8">{faqs.length ? <FaqList items={faqs} lang={lang} /> : <EmptyState title={t.nav.faqs} />}</Container>
    </>
  );
}
