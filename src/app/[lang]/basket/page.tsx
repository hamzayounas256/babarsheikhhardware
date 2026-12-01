import type { Metadata } from "next";
import { getSettings } from "@/lib/data/public";
import { getDictionary } from "@/lib/i18n/config";
import { toWhatsAppNumber } from "@/lib/utils/links";
import { Container } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { BasketView } from "@/components/forms/public-forms";

export async function generateMetadata({ params }: PageProps<"/[lang]/basket">): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(lang).basket.title, robots: { index: false } };
}

export default async function BasketPage({ params }: PageProps<"/[lang]/basket">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const { business } = await getSettings();
  return (
    <>
      <PageHeader lang={lang} title={t.basket.title} intro={t.basket.emptyHelp} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.basket.title }]} />
      <Container className="py-8"><BasketView lang={lang} whatsappNumber={toWhatsAppNumber(business.whatsapp)} /></Container>
    </>
  );
}
