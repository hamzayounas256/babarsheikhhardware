import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { getPage } from "@/lib/data/public";
import { getDictionary } from "@/lib/i18n/config";
import { Container } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { ContactInfo, RenderSections, StoreInfo } from "@/components/cms/render";
import { ContactForm } from "@/components/forms/public-forms";

export async function generateMetadata({ params }: PageProps<"/[lang]/contact">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "contact", "/contact");
}

/** If the owner publishes a CMS page with slug "contact-us", its sections appear above the contact details. */
export default async function ContactPage({ params }: PageProps<"/[lang]/contact">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const extra = await getPage("contact-us");
  return (
    <>
      <PageHeader lang={lang} title={t.contact.title} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.contact.title }]} />
      {extra && <RenderSections sections={extra.sections} lang={lang} />}
      <ContactInfo c={{ title: "" }} lang={lang} />
      <StoreInfo c={{ title: "" }} lang={lang} />
      <Container className="max-w-2xl py-10">
        <h2 className="mb-4 text-2xl font-extrabold text-navy">{t.contact.sendMessage}</h2>
        <ContactForm lang={lang} />
      </Container>
    </>
  );
}
