import { seoAlternates } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import Link from "next/link";
import { getFaqs, getService, getSettings, getStaticSlugs } from "@/lib/data/public";
import { serviceJsonLd } from "@/lib/seo/jsonld";
import { notFoundOrRedirect } from "@/lib/data/redirect";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { sanitizeHtml, stripHtml } from "@/lib/security/sanitize";
import { formatPKR } from "@/lib/utils/format";
import { Alert, buttonClass, Container, MediaImage } from "@/components/ui";
import { PageHeader } from "@/components/storefront/page-header";
import { FaqList } from "@/components/cms/render";

export async function generateMetadata({ params }: PageProps<"/[lang]/services/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const s = await getService(slug);
  if (!s) return {};
  return { title: lang === "ur" ? `${pick(lang, s.name, s.name_ur)} — ٹاؤن شپ لاہور` : `${s.name} in Township, Lahore`, description: stripHtml(pick(lang, s.summary, s.summary_ur), 160) || undefined, alternates: seoAlternates(lang, `/services/${s.slug}`) };
}

async function Service({ lang, slug }: { lang: string; slug: string }) {
  const s = await getService(slug);
  if (!s) return notFoundOrRedirect(lang, `/services/${slug}`);
  const t = getDictionary(lang);
  const [faqs, { business }] = await Promise.all([getFaqs("service", s.id), getSettings()]);
  const ld = serviceJsonLd({ name: pick(lang, s.name, s.name_ur), slug: s.slug, summary: pick(lang, s.summary, s.summary_ur), category: (Array.isArray(s.category) ? s.category[0] : s.category) as { name: string } | null }, { ...business, name: lang === "ur" && business.name_ur ? business.name_ur : business.name }, lang);
  const steps = (Array.isArray(s.process_steps) ? s.process_steps : []) as { title?: string; text?: string }[];
  const price = s.pricing_mode === "fixed" && s.price_from ? formatPKR(s.price_from, lang)
    : s.pricing_mode === "from" && s.price_from ? `${t.product.from} ${formatPKR(s.price_from, lang)}` : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <PageHeader lang={lang} title={pick(lang, s.name, s.name_ur)} intro={pick(lang, s.summary, s.summary_ur)}
        crumbs={[{ label: t.nav.home, path: "/" }, { label: t.nav.repairs, path: "/services" }, { label: pick(lang, s.name, s.name_ur) }]}>
        <Link href={`${href(lang, "/repair")}?service=${s.id}`} className={buttonClass("accent", "md", "mt-4")}>{t.repair.title}</Link>
      </PageHeader>
      <Container className="grid gap-8 py-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {s.image && <div className="relative aspect-[16/9] overflow-hidden rounded-card"><MediaImage media={s.image} priority sizes="(max-width:1024px) 100vw, 66vw" /></div>}
          {s.description && <div className="prose-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(pick(lang, s.description, s.description_ur)) }} />}
          {steps.length > 0 && (
            <ol className="space-y-3">
              {steps.map((st, i) => (
                <li key={i} className="flex gap-3 rounded-card border border-border bg-surface p-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy font-bold text-[var(--brand-on-navy)]">{i + 1}</span>
                  <div><p className="font-bold">{st.title}</p>{st.text && <p className="text-sm text-muted">{st.text}</p>}</div>
                </li>
              ))}
            </ol>
          )}
          {faqs.length > 0 && <section><h2 className="mb-3 text-xl font-extrabold text-navy">{t.nav.faqs}</h2><FaqList items={faqs} lang={lang} /></section>}
        </div>
        <aside className="space-y-4">
          <div className="rounded-card border border-border bg-surface p-5 text-sm">
            {price && <p className="text-xl font-extrabold text-navy">{price}</p>}
            {s.pricing_mode === "inspection_required" && <p className="font-semibold">{t.common.inspectionPrice}{s.inspection_fee ? ` · ${t.common.inspectionFee}: ${formatPKR(s.inspection_fee, lang)}` : ""}</p>}
            {s.pricing_mode === "quote" && <p className="font-semibold">{t.product.priceOnRequest}</p>}
            {s.pricing_note && <p className="mt-2 text-muted">{s.pricing_note}</p>}
            {s.inspection_requirements && <p className="mt-3 text-muted">{s.inspection_requirements}</p>}
            <ul className="mt-3 space-y-1">
              {s.offers_shop_repair && <li>✓ {t.repair.shop}</li>}
              {s.offers_home_visit && <li>✓ {t.repair.home}</li>}
            </ul>
          </div>
          {s.is_safety_critical && <Alert tone="warning">{s.safety_notice || t.repair.safety}</Alert>}
        </aside>
      </Container>
    </>
  );
}

export async function generateStaticParams() {
  return (await getStaticSlugs("services")).map((slug) => ({ slug }));
}

export default async function ServicePage({ params }: PageProps<"/[lang]/services/[slug]">) {
  const { lang, slug } = await params;
  return <Service lang={lang} slug={slug} />;
}
