import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getServices } from "@/lib/data/public";
import { getDictionary, href } from "@/lib/i18n/config";
import { Alert, buttonClass, Container, EmptyState } from "@/components/ui";
import { BrandLogo } from "@/components/layout/brand-logo";
import { PageHeader } from "@/components/storefront/page-header";
import { ServiceCards } from "@/components/cms/render";

export async function generateMetadata({ params }: PageProps<"/[lang]/services">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "services", "/services");
}

export default async function ServicesPage({ params }: PageProps<"/[lang]/services">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const services = await getServices();
  return (
    <>
      <PageHeader lang={lang} title={t.nav.repairs} intro={t.repair.intro} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.repairs }]}>
        <BrandLogo logo="repair" alt="BSH Repair Services" className="mt-4 h-14 w-auto sm:h-16" />
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href={href(lang, "/repair")} className={buttonClass("accent")}>{t.repair.title}</Link>
          <Link href={href(lang, "/track")} className={buttonClass("outline")}>{t.nav.track}</Link>
        </div>
      </PageHeader>
      {services.length ? <ServiceCards c={{ title: "", limit: 50 }} lang={lang} /> : (
        <Container className="py-8"><EmptyState title={t.repair.title} text={t.repair.intro} action={<Link href={href(lang, "/repair")} className={buttonClass("accent")}>{t.repair.title}</Link>} /></Container>
      )}
      <Container className="pb-10"><Alert tone="warning">{t.repair.safety}</Alert></Container>
    </>
  );
}
