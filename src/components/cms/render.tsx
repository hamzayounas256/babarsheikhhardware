import Link from "next/link";
import {
  getBanners, getBlogPosts, getBrands, getCategoryTree, getCategories, getFaqs, getGalleries, getMediaMap,
  getProductCards, getServices, getSettings, getTestimonials, searchCatalog, type PageSection,
} from "@/lib/data/public";
import { sectionSchema, isSectionType, type SectionType } from "@/lib/cms/sections";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { sanitizeHtml } from "@/lib/security/sanitize";
import { isSafeLink, telHref, whatsappUrl } from "@/lib/utils/links";
import { dayLabels, days } from "@/lib/settings/schema";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { buttonClass, Container, MediaImage } from "@/components/ui";
import { ProductGrid } from "@/components/storefront/catalog";
import { HeroSlider } from "./hero-slider";
import { ContactForm } from "@/components/forms/public-forms";

type C = Record<string, unknown>;
const s = (c: C, k: string) => (typeof c[k] === "string" ? (c[k] as string) : undefined);
const n = (c: C, k: string, d: number) => (typeof c[k] === "number" ? (c[k] as number) : d);
const arr = <T,>(c: C, k: string) => (Array.isArray(c[k]) ? (c[k] as T[]) : []);
const tr = (c: C, k: string, lang: string) => pick(lang, s(c, k), s(c, `${k}_ur`)) || undefined;

function localHref(lang: string, link: string | undefined) {
  if (!link || !isSafeLink(link)) return null;
  return link.startsWith("/") ? href(lang, link) : link;
}

/** Section wrapper: background, spacing and anchor from the shared layout options. */
function Shell({ c, children, className }: { c: C; children: React.ReactNode; className?: string }) {
  const bg = { default: "", surface: "bg-surface", muted: "bg-surface-muted", primary: "bg-navy text-[var(--brand-on-navy)]", accent: "bg-orange text-[var(--brand-on-orange)]" }[s(c, "background") ?? "default"] ?? "";
  const pad = { none: "py-0", sm: "py-6", md: "py-[calc(var(--section-space)*0.75)]", lg: "py-[var(--section-space)]" }[s(c, "spacing") ?? "md"] ?? "";
  const anchor = s(c, "anchor");
  return <section id={anchor && /^[a-z0-9-]+$/i.test(anchor) ? anchor : undefined} className={cn(bg, pad, className)}>{children}</section>;
}

function Heading({ c, lang, onDark }: { c: C; lang: string; onDark?: boolean }) {
  const title = tr(c, "title", lang);
  const sub = tr(c, "subtitle", lang);
  if (!title && !sub) return null;
  return (
    <div className="mb-6">
      {title && <h2 className={cn("text-2xl font-extrabold sm:text-3xl", onDark ? "" : "text-navy")}>{title}</h2>}
      {sub && <p className={cn("mt-2 max-w-2xl", onDark ? "opacity-90" : "text-muted")}>{sub}</p>}
    </div>
  );
}

const cols = (c: C) => ({ mobile: n(c, "columns_mobile", 2), tablet: n(c, "columns_tablet", 3), desktop: n(c, "columns_desktop", 4) });
const gridCols = (c: C) => {
  const m = { 1: "grid-cols-1", 2: "grid-cols-2" }[n(c, "columns_mobile", 2)] ?? "grid-cols-2";
  const t = { 1: "md:grid-cols-1", 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-4" }[n(c, "columns_tablet", 3)] ?? "md:grid-cols-3";
  const d = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" }[n(c, "columns_desktop", 4)] ?? "lg:grid-cols-4";
  return cn("grid gap-4", m, t, d);
};

// ---------------------------------------------------------------------------
// Individual sections
// ---------------------------------------------------------------------------
async function HeroBanner({ c, lang }: { c: C; lang: string }) {
  const img = s(c, "image");
  const media = img ? (await getMediaMap([img]))[img] : null;
  const title = tr(c, "title", lang);
  if (!title && !media) return null;
  const cta = localHref(lang, s(c, "cta_link"));
  const sec = localHref(lang, s(c, "secondary_link"));
  const center = s(c, "align") === "center";
  return (
    <section className="relative isolate overflow-hidden bg-navy text-white">
      {media && <div className="absolute inset-0 -z-10"><MediaImage media={media} alt="" priority sizes="100vw" /></div>}
      {media && <div className="absolute inset-0 -z-10 bg-black" style={{ opacity: n(c, "overlay", 45) / 100 }} aria-hidden />}
      <Container className={cn("flex min-h-[22rem] flex-col justify-center py-16 sm:min-h-[28rem]", center && "items-center text-center")}>
        {title && <h1 className="max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>}
        {tr(c, "subtitle", lang) && <p className="mt-4 max-w-2xl text-lg text-white/90">{tr(c, "subtitle", lang)}</p>}
        {(cta || sec) && (
          <div className="mt-8 flex flex-wrap gap-3">
            {cta && <Link href={cta} className={buttonClass("accent", "lg")}>{tr(c, "cta_label", lang) ?? "Learn more"}</Link>}
            {sec && <Link href={sec} className={buttonClass("outline", "lg", "border-white/40 bg-white/10 text-white hover:bg-white/20")}>{tr(c, "secondary_label", lang) ?? "More"}</Link>}
          </div>
        )}
      </Container>
    </section>
  );
}

async function HeroSliderSection({ c, lang }: { c: C; lang: string }) {
  const slides = arr<C>(c, "slides");
  if (!slides.length) return null;
  const media = await getMediaMap(slides.map((x) => s(x, "image")).filter(Boolean) as string[]);
  return (
    <HeroSlider interval={n(c, "interval", 6)} slides={slides.map((x) => ({
      title: tr(x, "title", lang) ?? "", subtitle: tr(x, "subtitle", lang) ?? "",
      image: s(x, "image") ? media[s(x, "image")!] ?? null : null,
      ctaLabel: tr(x, "cta_label", lang) ?? null, ctaHref: localHref(lang, s(x, "cta_link")),
    }))} />
  );
}

async function Products({ c, lang, type }: { c: C; lang: string; type: SectionType }) {
  const limit = n(c, "limit", 8);
  const source = type === "featured_products" ? "featured" : type === "new_arrivals" ? "new" : s(c, "source") ?? "featured";
  let items;
  if (source === "manual") {
    items = await getProductCards(arr<string>(c, "product_ids").slice(0, limit));
  } else {
    let categoryPath: string | undefined;
    if (source === "category" && s(c, "category_id")) {
      categoryPath = (await getCategories()).find((x) => x.id === s(c, "category_id"))?.path;
      if (!categoryPath) return null;
    }
    const sortV = s(c, "sort");
    const res = await searchCatalog({
      featured: source === "featured" || undefined, newArrival: source === "new" || undefined, categoryPath,
      brandIds: source === "brand" && s(c, "brand_id") ? [s(c, "brand_id")!] : undefined,
      sort: sortV === "price_asc" || sortV === "price_desc" || sortV === "name" ? sortV : "newest", perPage: limit,
    });
    items = res.items;
  }
  if (!items.length) return null; // never render an empty section
  const t = getDictionary(lang).catalog;
  const fallbackTitle = source === "new" ? t.newArrivals : source === "featured" ? t.featured : undefined;
  return (
    <Shell c={c}>
      <Container>
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="text-2xl font-extrabold text-navy sm:text-3xl">{tr(c, "title", lang) ?? fallbackTitle}</h2>
          <Link href={href(lang, "/products")} className="shrink-0 text-sm font-bold text-orange-strong hover:underline">{t.viewAll}</Link>
        </div>
        {type === "product_carousel" ? (
          <div className="scroll-row -mx-4 flex gap-4 overflow-x-auto px-4 pb-2">
            {items.map((p) => <div key={p.id} className="w-[46%] shrink-0 sm:w-[30%] lg:w-[23%]"><ProductGrid items={[p]} lang={lang} columns={{ mobile: 1, tablet: 1, desktop: 1 }} /></div>)}
          </div>
        ) : <ProductGrid items={items} lang={lang} columns={cols(c)} />}
      </Container>
    </Shell>
  );
}

async function Categories({ c, lang, type }: { c: C; lang: string; type: SectionType }) {
  const limit = n(c, "limit", 8);
  let cats = s(c, "source") === "manual"
    ? (await getCategories()).filter((x) => arr<string>(c, "category_ids").includes(x.id))
    : await getCategoryTree();
  if (s(c, "source") === "manual") {
    const order = arr<string>(c, "category_ids");
    cats = cats.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }
  cats = cats.slice(0, limit);
  if (!cats.length) return null;
  const t = getDictionary(lang).catalog;
  const tile = (x: (typeof cats)[number]) => (
    <Link key={x.id} href={href(lang, `/categories/${x.path}`)}
      className="group flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card hover:border-navy">
      <div className="relative aspect-[4/3] bg-surface-muted"><MediaImage media={x.image} alt="" fallbackLabel={x.name} sizes="(max-width: 768px) 50vw, 25vw" /></div>
      <span className="p-3 text-center font-bold text-foreground group-hover:text-navy">{pick(lang, x.name, x.name_ur)}</span>
    </Link>
  );
  return (
    <Shell c={c}>
      <Container>
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="text-2xl font-extrabold text-navy sm:text-3xl">{tr(c, "title", lang) ?? t.shopByCategory}</h2>
          <Link href={href(lang, "/categories")} className="shrink-0 text-sm font-bold text-orange-strong hover:underline">{t.viewAll}</Link>
        </div>
        {type === "category_carousel"
          ? <div className="scroll-row -mx-4 flex gap-4 overflow-x-auto px-4 pb-2">{cats.map((x) => <div key={x.id} className="w-40 shrink-0 sm:w-52">{tile(x)}</div>)}</div>
          : <div className={gridCols(c)}>{cats.map(tile)}</div>}
      </Container>
    </Shell>
  );
}

async function Promo({ c, lang }: { c: C; lang: string }) {
  if (s(c, "source") === "banners") {
    const banners = await getBanners("promo");
    if (!banners.length) return null;
    return (
      <Shell c={c}><Container className="grid gap-4 md:grid-cols-2">
        {banners.map((b) => {
          const link = localHref(lang, b.link_url ?? undefined);
          const inner = (
            <div className="relative isolate flex min-h-48 flex-col justify-end overflow-hidden rounded-card bg-navy p-6 text-white">
              {b.image && <div className="absolute inset-0 -z-10"><MediaImage media={b.image} alt="" sizes="50vw" /><div className="absolute inset-0 bg-black/40" /></div>}
              {b.title && <p className="text-2xl font-extrabold">{pick(lang, b.title, b.title_ur)}</p>}
              {b.subtitle && <p className="mt-1 text-white/90">{pick(lang, b.subtitle, b.subtitle_ur)}</p>}
              {link && b.button_label && <span className={buttonClass("accent", "sm", "mt-4 self-start")}>{pick(lang, b.button_label, b.button_label_ur)}</span>}
            </div>
          );
          return link ? <Link key={b.id} href={link}>{inner}</Link> : <div key={b.id}>{inner}</div>;
        })}
      </Container></Shell>
    );
  }
  const title = tr(c, "title", lang);
  if (!title) return null;
  const media = s(c, "image") ? (await getMediaMap([s(c, "image")!]))[s(c, "image")!] : null;
  const link = localHref(lang, s(c, "cta_link"));
  return (
    <Shell c={c}><Container>
      <div className="relative isolate overflow-hidden rounded-card bg-navy px-6 py-10 text-white sm:px-10">
        {media && <div className="absolute inset-0 -z-10"><MediaImage media={media} alt="" sizes="100vw" /><div className="absolute inset-0 bg-black/45" /></div>}
        <p className="text-2xl font-extrabold sm:text-3xl">{title}</p>
        {tr(c, "subtitle", lang) && <p className="mt-2 max-w-xl text-white/90">{tr(c, "subtitle", lang)}</p>}
        {link && <Link href={link} className={buttonClass("accent", "md", "mt-6")}>{tr(c, "cta_label", lang) ?? "Learn more"}</Link>}
      </div>
    </Container></Shell>
  );
}

async function ImageText({ c, lang }: { c: C; lang: string }) {
  const body = sanitizeHtml(tr(c, "body", lang));
  const title = tr(c, "title", lang);
  if (!body && !title) return null;
  const media = s(c, "image") ? (await getMediaMap([s(c, "image")!]))[s(c, "image")!] : null;
  const link = localHref(lang, s(c, "cta_link"));
  return (
    <Shell c={c}><Container className="grid items-center gap-8 md:grid-cols-2">
      {media && <div className={cn("relative aspect-[4/3] overflow-hidden rounded-card", s(c, "image_position") === "right" && "md:order-2")}><MediaImage media={media} sizes="(max-width:768px) 100vw, 50vw" /></div>}
      <div className={cn(!media && "md:col-span-2")}>
        {title && <h2 className="text-2xl font-extrabold text-navy sm:text-3xl">{title}</h2>}
        {body && <div className="prose-content mt-4" dangerouslySetInnerHTML={{ __html: body }} />}
        {link && <Link href={link} className={buttonClass("primary", "md", "mt-6")}>{tr(c, "cta_label", lang) ?? "Learn more"}</Link>}
      </div>
    </Container></Shell>
  );
}

function RichText({ c, lang }: { c: C; lang: string }) {
  const body = sanitizeHtml(tr(c, "body", lang));
  if (!body) return null;
  return (
    <Shell c={c}><Container className="max-w-3xl">
      {tr(c, "title", lang) && <h2 className="mb-4 text-2xl font-extrabold text-navy sm:text-3xl">{tr(c, "title", lang)}</h2>}
      <div className="prose-content" dangerouslySetInnerHTML={{ __html: body }} />
    </Container></Shell>
  );
}

/** Only YouTube/Vimeo embeds, built from a parsed id (never an arbitrary iframe URL). */
function embedUrl(url: string | undefined): string | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

function Video({ c, lang }: { c: C; lang: string }) {
  const src = embedUrl(s(c, "url"));
  if (!src) return null;
  return (
    <Shell c={c}><Container className="max-w-4xl">
      <Heading c={c} lang={lang} />
      <div className="relative aspect-video overflow-hidden rounded-card bg-black">
        <iframe src={src} title={tr(c, "title", lang) ?? "Video"} loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen className="absolute inset-0 h-full w-full" />
      </div>
      {tr(c, "caption", lang) && <p className="mt-2 text-sm text-muted">{tr(c, "caption", lang)}</p>}
    </Container></Shell>
  );
}

export async function ServiceCards({ c, lang }: { c: C; lang: string }) {
  let services = await getServices();
  if (s(c, "source") === "manual") services = services.filter((x) => arr<string>(c, "service_ids").includes(x.id));
  services = services.slice(0, n(c, "limit", 6));
  if (!services.length) return null;
  const t = getDictionary(lang);
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: s(c, "title") ?? t.nav.repairs, title_ur: s(c, "title_ur"), subtitle: s(c, "subtitle"), subtitle_ur: s(c, "subtitle_ur") }} lang={lang} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((x) => (
          <Link key={x.id} href={href(lang, `/services/${x.slug}`)} className="group flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card hover:border-navy">
            {x.image && <div className="relative aspect-[16/9]"><MediaImage media={x.image} sizes="(max-width:768px) 100vw, 33vw" /></div>}
            <div className="flex flex-1 flex-col p-5">
              <h3 className="text-lg font-bold text-navy">{pick(lang, x.name, x.name_ur)}</h3>
              {x.summary && <p className="mt-2 text-sm text-muted">{pick(lang, x.summary, x.summary_ur)}</p>}
              {x.pricing_mode !== "quote" && x.pricing_mode !== "inspection_required" && x.price_from && (
                <p className="mt-3 text-sm font-semibold">{x.pricing_mode === "from" ? `${t.product.from} ` : ""}{formatPKR(x.price_from)}</p>
              )}
              <span className="mt-auto pt-4 text-sm font-bold text-orange-strong group-hover:underline">{t.common.learnMore} →</span>
            </div>
          </Link>
        ))}
      </div>
    </Container></Shell>
  );
}

async function BrandShowcase({ c, lang }: { c: C; lang: string }) {
  let brands = await getBrands();
  if (s(c, "source") === "manual") brands = brands.filter((b) => arr<string>(c, "brand_ids").includes(b.id));
  brands = brands.slice(0, n(c, "limit", 12));
  if (!brands.length) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={c} lang={lang} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {brands.map((b) => (
          <li key={b.id}>
            <Link href={href(lang, `/brands/${b.slug}`)} className="flex h-24 items-center justify-center rounded-card border border-border bg-surface p-3 hover:border-navy">
              {b.logo ? <div className="relative h-full w-full"><MediaImage media={b.logo} alt={b.name} className="object-contain" sizes="160px" /></div>
                : <span className="text-center font-bold">{pick(lang, b.name, b.name_ur)}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Container></Shell>
  );
}

async function Testimonials({ c, lang }: { c: C; lang: string }) {
  const items = await getTestimonials(n(c, "limit", 6));
  if (!items.length) return null; // only verified, consented testimonials exist publicly
  return (
    <Shell c={c}><Container>
      <Heading c={c} lang={lang} />
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((x) => (
          <figure key={x.id} className="rounded-card border border-border bg-surface p-5 shadow-card">
            {x.rating && <p className="mb-2 text-orange" aria-label={`${x.rating} out of 5`}>{"★".repeat(x.rating)}<span className="text-border">{"★".repeat(5 - x.rating)}</span></p>}
            <blockquote className="text-foreground">“{pick(lang, x.body, x.body_ur)}”</blockquote>
            <figcaption className="mt-3 text-sm font-semibold text-muted">— {x.author_name}{x.author_title ? `, ${x.author_title}` : ""}</figcaption>
          </figure>
        ))}
      </div>
    </Container></Shell>
  );
}

export async function Faqs({ c, lang }: { c: C; lang: string }) {
  const items = await getFaqs("general", undefined, n(c, "limit", 8));
  if (!items.length) return null;
  return (
    <Shell c={c}><Container className="max-w-3xl">
      <Heading c={{ title: s(c, "title") ?? getDictionary(lang).nav.faqs, title_ur: s(c, "title_ur") }} lang={lang} />
      <FaqList items={items} lang={lang} />
    </Container></Shell>
  );
}

export function FaqList({ items, lang }: { items: { id: string; question: string; question_ur: string | null; answer: string; answer_ur: string | null }[]; lang: string }) {
  const jsonLd = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };
  return (
    <div className="divide-y divide-border rounded-card border border-border bg-surface">
      {items.map((f) => (
        <details key={f.id} className="group p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
            {pick(lang, f.question, f.question_ur)}
            <span className="text-xl transition-transform group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <p className="mt-3 whitespace-pre-line text-muted">{pick(lang, f.answer, f.answer_ur)}</p>
        </details>
      ))}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </div>
  );
}

async function Gallery({ c, lang }: { c: C; lang: string }) {
  let images: { media: Awaited<ReturnType<typeof getMediaMap>>[string]; caption?: string }[] = [];
  const gid = s(c, "gallery_id");
  if (gid) {
    const g = (await getGalleries()).find((x) => x.id === gid);
    images = (g?.items ?? []).map((i) => ({ media: i.media, caption: pick(lang, i.caption, i.caption_ur) || undefined }));
  } else {
    const list = arr<C>(c, "images");
    const media = await getMediaMap(list.map((x) => s(x, "image")).filter(Boolean) as string[]);
    images = list.filter((x) => media[s(x, "image") ?? ""]).map((x) => ({ media: media[s(x, "image")!], caption: tr(x, "caption", lang) }));
  }
  if (!images.length) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={c} lang={lang} />
      <div className={gridCols(c)}>
        {images.map((im, i) => (
          <figure key={i} className="overflow-hidden rounded-card border border-border bg-surface">
            <div className="relative aspect-square"><MediaImage media={im.media} sizes="(max-width:768px) 50vw, 25vw" /></div>
            {im.caption && <figcaption className="p-2 text-sm text-muted">{im.caption}</figcaption>}
          </figure>
        ))}
      </div>
    </Container></Shell>
  );
}

export async function StoreInfo({ c, lang }: { c: C; lang: string }) {
  const { business } = await getSettings();
  const t = getDictionary(lang);
  const hours = days.map((d) => business.opening_hours.find((h) => h.day === d)).filter((h) => h && (h.closed || (h.open && h.close)));
  if (!business.address && !hours.length && !business.maps_url) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: s(c, "title") ?? t.contact.title, title_ur: s(c, "title_ur") }} lang={lang} />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-card border border-border bg-surface p-6">
          {business.address && <><p className="font-bold">{t.contact.address}</p><p className="mt-1 text-muted">{pick(lang, business.address, business.address_ur)}</p></>}
          {business.maps_url && <a href={business.maps_url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "md", "mt-4")}>{t.contact.directions}</a>}
        </div>
        {hours.length > 0 && (
          <div className="rounded-card border border-border bg-surface p-6">
            <p className="mb-2 font-bold">{t.contact.hours}</p>
            <ul className="space-y-1">
              {hours.map((h) => <li key={h!.day} className="flex justify-between gap-4"><span>{dayLabels[h!.day]}</span><span dir="ltr">{h!.closed ? t.contact.closed : `${h!.open} – ${h!.close}`}</span></li>)}
            </ul>
          </div>
        )}
      </div>
    </Container></Shell>
  );
}

export async function ContactInfo({ c, lang }: { c: C; lang: string }) {
  const { business, site } = await getSettings();
  const t = getDictionary(lang);
  const phone = telHref(business.phone);
  const wa = whatsappUrl(business.whatsapp, site.whatsapp_default_message);
  if (!phone && !wa && !business.email) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: s(c, "title") ?? t.contact.title, title_ur: s(c, "title_ur") }} lang={lang} />
      <div className="flex flex-wrap gap-3">
        {phone && <a href={phone} className={buttonClass("primary", "lg")} dir="ltr">{t.common.callUs}: {business.phone}</a>}
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "lg")}>WhatsApp</a>}
        {business.email && <a href={`mailto:${business.email}`} className={buttonClass("outline", "lg")}>{business.email}</a>}
      </div>
    </Container></Shell>
  );
}

function Cta({ c, lang, repair }: { c: C; lang: string; repair?: boolean }) {
  const t = getDictionary(lang);
  const title = tr(c, "title", lang) ?? (repair ? t.repair.title : undefined);
  if (!title) return null;
  const main = repair ? href(lang, "/repair") : localHref(lang, s(c, "cta_link"));
  const mainLabel = repair ? tr(c, "button_label", lang) ?? t.repair.title : tr(c, "cta_label", lang);
  const sec = repair ? href(lang, "/track") : localHref(lang, s(c, "secondary_link"));
  const secLabel = repair ? t.nav.track : tr(c, "secondary_label", lang);
  return (
    <Shell c={{ background: "primary", ...c }}><Container className="flex flex-col items-start gap-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h2 className="text-2xl font-extrabold sm:text-3xl">{title}</h2>
        {tr(c, "subtitle", lang) && <p className="mt-2 max-w-2xl opacity-90">{tr(c, "subtitle", lang)}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        {main && mainLabel && <Link href={main} className={buttonClass("accent", "lg")}>{mainLabel}</Link>}
        {sec && secLabel && <Link href={sec} className={buttonClass("outline", "lg", "border-current bg-transparent text-current hover:bg-white/10")}>{secLabel}</Link>}
      </div>
    </Container></Shell>
  );
}

async function BlogArticles({ c, lang }: { c: C; lang: string }) {
  const kind = (s(c, "kind") ?? "all") as "all" | "article" | "buying_guide";
  const posts = await getBlogPosts(kind, n(c, "limit", 3));
  if (!posts.length) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: s(c, "title") ?? getDictionary(lang).nav.blog, title_ur: s(c, "title_ur") }} lang={lang} />
      <div className="grid gap-4 md:grid-cols-3">
        {posts.map((p) => (
          <Link key={p.id} href={href(lang, `/blog/${p.slug}`)} className="group overflow-hidden rounded-card border border-border bg-surface shadow-card">
            <div className="relative aspect-[16/9] bg-surface-muted"><MediaImage media={p.cover} sizes="(max-width:768px) 100vw, 33vw" /></div>
            <div className="p-4">
              <p className="text-xs text-muted">{formatDate(p.published_at)}</p>
              <h3 className="mt-1 font-bold group-hover:text-navy">{pick(lang, p.title, p.title_ur)}</h3>
              {p.excerpt && <p className="mt-1 line-clamp-2 text-sm text-muted">{pick(lang, p.excerpt, p.excerpt_ur)}</p>}
            </div>
          </Link>
        ))}
      </div>
    </Container></Shell>
  );
}

const icons: Record<string, string> = {
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.8-.6-.6-2.8z",
  flame: "M12 3c1 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  truck: "M3 6h11v9H3zM14 9h4l3 3v3h-7zM7 18a2 2 0 1 0 0-.1M17 18a2 2 0 1 0 0-.1",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2",
  store: "M4 9l1-5h14l1 5M4 9h16v11H4zM9 20v-6h6v6",
  badge: "M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
};

function Highlights({ c, lang }: { c: C; lang: string }) {
  const items = arr<C>(c, "items").filter((x) => tr(x, "title", lang));
  if (!items.length) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={c} lang={lang} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((x, i) => (
          <li key={i} className="flex gap-3 rounded-card border border-border bg-surface p-5 text-foreground">
            <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0 text-orange-strong" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={icons[s(x, "icon") ?? "wrench"] ?? icons.wrench} />
            </svg>
            <div><p className="font-bold">{tr(x, "title", lang)}</p>{tr(x, "text", lang) && <p className="mt-1 text-sm text-muted">{tr(x, "text", lang)}</p>}</div>
          </li>
        ))}
      </ul>
    </Container></Shell>
  );
}

function Announcement({ c, lang }: { c: C; lang: string }) {
  const text = tr(c, "text", lang);
  if (!text) return null;
  const link = localHref(lang, s(c, "link"));
  return (
    <div className="bg-orange px-4 py-2.5 text-center text-sm font-semibold text-[var(--brand-on-orange)]">
      {link ? <Link href={link} className="underline underline-offset-2">{text}</Link> : text}
    </div>
  );
}

async function ContactFormSection({ c, lang }: { c: C; lang: string }) {
  const t = getDictionary(lang);
  return (
    <Shell c={c}><Container className="max-w-2xl">
      <Heading c={{ title: s(c, "title") ?? t.contact.sendMessage, title_ur: s(c, "title_ur"), subtitle: s(c, "subtitle"), subtitle_ur: s(c, "subtitle_ur") }} lang={lang} />
      <ContactForm lang={lang} />
    </Container></Shell>
  );
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
async function Section({ section, lang }: { section: PageSection; lang: string }) {
  if (!isSectionType(section.type)) return null;
  const parsed = sectionSchema(section.type).safeParse(section.config ?? {});
  if (!parsed.success) return null; // invalid config is skipped, never rendered raw
  const c = parsed.data as C;
  const type = section.type;
  switch (type) {
    case "hero_banner": return <HeroBanner c={c} lang={lang} />;
    case "hero_slider": return <HeroSliderSection c={c} lang={lang} />;
    case "announcement_bar": return <Announcement c={c} lang={lang} />;
    case "category_grid": case "category_carousel": return <Categories c={c} lang={lang} type={type} />;
    case "product_grid": case "product_carousel": case "featured_products": case "new_arrivals": return <Products c={c} lang={lang} type={type} />;
    case "promo_banner": return <Promo c={c} lang={lang} />;
    case "image_text": return <ImageText c={c} lang={lang} />;
    case "rich_text": return <RichText c={c} lang={lang} />;
    case "video": return <Video c={c} lang={lang} />;
    case "service_cards": return <ServiceCards c={c} lang={lang} />;
    case "brand_showcase": return <BrandShowcase c={c} lang={lang} />;
    case "testimonials": return <Testimonials c={c} lang={lang} />;
    case "faqs": return <Faqs c={c} lang={lang} />;
    case "image_gallery": return <Gallery c={c} lang={lang} />;
    case "store_info": return <StoreInfo c={c} lang={lang} />;
    case "contact_info": return <ContactInfo c={c} lang={lang} />;
    case "contact_form": return <ContactFormSection c={c} lang={lang} />;
    case "repair_cta": return <Cta c={c} lang={lang} repair />;
    case "general_cta": return <Cta c={c} lang={lang} />;
    case "blog_articles": return <BlogArticles c={c} lang={lang} />;
    case "business_highlights": return <Highlights c={c} lang={lang} />;
    case "divider": return <Container><hr className="border-border" /></Container>;
    case "spacer": return <div aria-hidden className={{ sm: "h-6", md: "h-12", lg: "h-20" }[s(c, "size") ?? "md"] ?? "h-12"} />;
  }
}

export function RenderSections({ sections, lang }: { sections: PageSection[]; lang: string }) {
  return <>{sections.map((x) => <Section key={x.id} section={x} lang={lang} />)}</>;
}
