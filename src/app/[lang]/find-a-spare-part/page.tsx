import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/config";
import { Alert, Container } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { SparePartForm } from "@/components/forms/public-forms";

export async function generateMetadata({ params }: PageProps<"/[lang]/find-a-spare-part">): Promise<Metadata> {
  const { lang } = await params;
  const t = getDictionary(lang);
  return { title: t.spare.title, description: t.spare.intro, alternates: seoAlternates(lang, "/find-a-spare-part") };
}

export default async function FindPartPage({ params }: PageProps<"/[lang]/find-a-spare-part">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.spare.title} intro={t.spare.intro}
        crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.spareParts, path: "/spare-parts" }, { label: t.spare.title }]} />
      <Container className="max-w-3xl py-8">
        <Alert tone="info" className="mb-6">{t.product.safety}</Alert>
        <SparePartForm lang={lang} />
      </Container>
    </>
  );
}
