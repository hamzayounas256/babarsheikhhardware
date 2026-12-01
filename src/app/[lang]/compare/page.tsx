import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCompareData } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { Badge, Container, EmptyState, MediaImage } from "@/components/ui";
import { PriceTag } from "@/components/storefront/catalog";
import { PageHeader } from "@/components/storefront/page-header";
import { CompareSync, CompareRemove } from "./compare-client";

export async function generateMetadata({ params }: PageProps<"/[lang]/compare">): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(lang).common.compareTitle, robots: { index: false } };
}

async function Table({ lang, idsParam }: { lang: string; idsParam: string }) {
  const t = getDictionary(lang);
  const ids = idsParam.split(",").filter(Boolean).slice(0, 4);
  const rows = ids.length ? await getCompareData(ids) : [];
  if (!rows.length) return <EmptyState title={t.common.compareEmpty} action={<Link href={href(lang, "/products")} className="font-bold text-orange-strong underline">{t.nav.products}</Link>} />;

  // union of specification labels; missing values show a dash
  const labels = [...new Set(rows.flatMap((r) => r.detail?.specifications.map((s: { label: string }) => s.label) ?? []))];
  const spec = (r: (typeof rows)[number], label: string) => r.detail?.specifications.find((s: { label: string }) => s.label === label);
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="align-top">
            <th scope="row" className="w-40 p-4 text-start text-muted" />
            {rows.map(({ card }) => (
              <th key={card.id} scope="col" className="p-4 text-start font-normal">
                <div className="relative mb-3 aspect-square w-full max-w-40 overflow-hidden rounded-card bg-surface-muted"><MediaImage media={card.image} alt="" sizes="160px" /></div>
                <Link href={href(lang, `/products/${card.slug}`)} className="font-bold hover:text-navy">{pick(lang, card.name, card.name_ur)}</Link>
                <div className="mt-2"><CompareRemove id={card.id} label={t.common.removeFromCompare} /></div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          <tr><th scope="row" className="p-4 text-start text-muted">{t.common.priceFrom}</th>{rows.map(({ card }) => <td key={card.id} className="p-4"><PriceTag card={card} lang={lang} /></td>)}</tr>
          <tr><th scope="row" className="p-4 text-start text-muted">{t.catalog.availability}</th>{rows.map(({ card }) => <td key={card.id} className="p-4"><Badge>{t.availability[card.availability]}</Badge></td>)}</tr>
          <tr><th scope="row" className="p-4 text-start text-muted">{t.product.brand}</th>{rows.map(({ card }) => <td key={card.id} className="p-4">{card.brand ? pick(lang, card.brand.name, card.brand.name_ur) : t.common.notSpecified}</td>)}</tr>
          <tr><th scope="row" className="p-4 text-start text-muted">{t.product.warranty}</th>{rows.map(({ card, detail }) => <td key={card.id} className="p-4">{detail?.warranty ? pick(lang, detail.warranty, detail.warranty_ur) : t.common.notSpecified}</td>)}</tr>
          {labels.map((l) => (
            <tr key={l}><th scope="row" className="p-4 text-start text-muted">{l}</th>{rows.map((r) => <td key={r.card.id} className="p-4">{spec(r, l)?.value ?? t.common.notSpecified}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ComparePage({ params, searchParams }: PageProps<"/[lang]/compare">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.common.compareTitle} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.common.compareTitle }]} />
      <Container className="py-8">
        <Suspense fallback={null}>
          {searchParams.then((sp) => {
            const ids = String(Array.isArray(sp.ids) ? sp.ids[0] : sp.ids ?? "");
            return <><CompareSync current={ids} /><Table lang={lang} idsParam={ids} /></>;
          })}
        </Suspense>
      </Container>
    </>
  );
}
