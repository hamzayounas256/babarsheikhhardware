import { pageMeta } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getServices } from "@/lib/data/public";
import { getDictionary, pick } from "@/lib/i18n/config";
import { Container, Skeleton } from "@/components/ui";
import { BrandLogo } from "@/components/layout/brand-logo";
import { PageHeader } from "@/components/storefront/page-header";
import { RepairRequestForm } from "@/components/forms/public-forms";

export async function generateMetadata({ params }: PageProps<"/[lang]/repair">): Promise<Metadata> {
  const { lang } = await params;
  return pageMeta(lang, "repair", "/repair");
}

export default async function RepairPage({ params, searchParams }: PageProps<"/[lang]/repair">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  const services = (await getServices()).map((s) => ({
    id: s.id, name: pick(lang, s.name, s.name_ur), offers_shop_repair: s.offers_shop_repair, offers_home_visit: s.offers_home_visit,
  }));
  return (
    <>
      <PageHeader lang={lang} title={t.repair.title} intro={t.repair.intro}
        crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.repairs, path: "/services" }, { label: t.repair.title }]}>
        <BrandLogo logo="repair" alt="BSH Repair Services" className="mt-4 h-14 w-auto sm:h-16" />
      </PageHeader>
      <Container className="max-w-3xl py-8">
        <Suspense fallback={<Skeleton className="h-96" />}>
          {searchParams.then((sp) => {
            const pre = typeof sp.service === "string" && services.some((s) => s.id === sp.service) ? sp.service : undefined;
            return <RepairRequestForm lang={lang} services={services} initialService={pre} />;
          })}
        </Suspense>
      </Container>
    </>
  );
}
