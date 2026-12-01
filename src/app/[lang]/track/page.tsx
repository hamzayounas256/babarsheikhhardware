import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/config";
import { Container } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { TrackForm } from "@/components/forms/public-forms";

export async function generateMetadata({ params }: PageProps<"/[lang]/track">): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(lang).repair.trackTitle, robots: { index: false } };
}

export default async function TrackPage({ params }: PageProps<"/[lang]/track">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.repair.trackTitle} intro={t.repair.trackIntro} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.repair.trackTitle }]} />
      <Container className="max-w-3xl py-8"><TrackForm lang={lang} /></Container>
    </>
  );
}
