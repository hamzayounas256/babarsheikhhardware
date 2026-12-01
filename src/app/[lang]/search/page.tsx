import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCategories, getServices, searchCatalog } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { buttonClass, Container, EmptyState } from "@/components/ui";
import { CatalogListing } from "@/components/storefront/listing";
import { ListingSkeleton, PageHeader } from "@/components/storefront/page-header";

export async function generateMetadata({ params }: PageProps<"/[lang]/search">): Promise<Metadata> {
  const { lang } = await params;
  // search result URLs are not indexed (avoids infinite duplicate pages)
  return { title: getDictionary(lang).search.results, robots: { index: false, follow: true } };
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

async function Results({ lang, sp }: { lang: string; sp: Record<string, string | string[] | undefined> }) {
  const t = getDictionary(lang);
  const q = String(Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 120);
  if (!q) return <EmptyState title={t.search.placeholder} />;
  const [res, cats, services] = await Promise.all([searchCatalog({ q, perPage: 1 }), getCategories(), getServices()]);
  const nq = norm(q);
  const matchCats = cats.filter((c) => norm(`${c.name} ${c.name_ur ?? ""}`).includes(nq)).slice(0, 8);
  const matchServices = services.filter((s) => norm(`${s.name} ${s.name_ur ?? ""} ${s.summary ?? ""}`).includes(nq)).slice(0, 6);
  return (
    <>
      <h2 className="mb-6 text-lg">{t.search.resultsFor} <strong>“{q}”</strong></h2>
      {(matchCats.length > 0 || matchServices.length > 0) && (
        <div className="mb-8 flex flex-wrap gap-2">
          {matchCats.map((c) => <Link key={c.id} href={href(lang, `/categories/${c.path}`)} className="rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-semibold hover:border-navy">{pick(lang, c.name, c.name_ur)}</Link>)}
          {matchServices.map((s) => <Link key={s.id} href={href(lang, `/services/${s.slug}`)} className="rounded-full border border-orange bg-surface px-4 py-1.5 text-sm font-semibold hover:bg-orange/10">{pick(lang, s.name, s.name_ur)}</Link>)}
        </div>
      )}
      {res.total === 0 ? (
        <EmptyState title={t.search.none} text={t.search.noneHelp}
          action={<div className="flex flex-wrap justify-center gap-3"><Link href={href(lang, "/find-a-spare-part")} className={buttonClass("accent")}>{t.nav.findPart}</Link><Link href={href(lang, "/contact")} className={buttonClass("outline")}>{t.search.askUs}</Link></div>} />
      ) : (
        <CatalogListing lang={lang} searchParams={sp} basePath="/search" />
      )}
    </>
  );
}

export default async function SearchPage({ params, searchParams }: PageProps<"/[lang]/search">) {
  const { lang } = await params;
  const t = getDictionary(lang);
  return (
    <>
      <PageHeader lang={lang} title={t.search.results} crumbs={[{ label: t.nav.home, path: "/" }, { label: t.search.results }]} />
      <Container className="py-8">
        <Suspense fallback={<ListingSkeleton />}>{searchParams.then((sp) => <Results lang={lang} sp={sp} />)}</Suspense>
      </Container>
    </>
  );
}
