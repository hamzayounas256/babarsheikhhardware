import Link from "next/link";
import {
  getBanners, getBlogPosts, getBrands, getCategoryTree, getCategories, getFaqs, getGalleries, getMediaMap,
  getProductCards, getServices, getSettings, getTestimonials, searchCatalog, type PageSection,
} from "@/lib/data/public";
import { sectionSchema, isSectionType, type SectionType } from "@/lib/cms/sections";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { sanitizeHtml } from "@/lib/security/sanitize";
import { isSafeLink, telHref, whatsappUrl } from "@/lib/utils/links";
import { days } from "@/lib/settings/schema";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { ArtIcon, ArtTile, artFor, buttonClass, Container, MediaImage, type ArtKey } from "@/components/ui";
import { SearchBox } from "@/components/layout/header-client";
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

function Heading({ c, lang, onDark, eyebrow, action }: { c: C; lang: string; onDark?: boolean; eyebrow?: string; action?: React.ReactNode }) {
  const title = tr(c, "title", lang);
  const sub = tr(c, "subtitle", lang);
  if (!title && !sub) return null;
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow && <p className={cn("eyebrow mb-2", onDark && "text-orange")}>{eyebrow}</p>}
        {title && <h2 className={cn("text-2xl font-extrabold tracking-tight sm:text-[2rem]", onDark ? "" : "text-navy")}>{title}</h2>}
        {sub && <p className={cn("mt-2 text-[1.02rem]", onDark ? "opacity-85" : "text-muted")}>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function ViewAll({ lang, path }: { lang: string; path: string }) {
  return (
    <Link href={href(lang, path)} className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-sm font-bold text-navy shadow-sm hover:border-navy/40">
      {getDictionary(lang).catalog.viewAll}
      <span aria-hidden className="transition-transform group-hover:translate-x-0.5 rtl:rotate-180">→</span>
    </Link>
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
  const t = getDictionary(lang);
  const [tree, { business }, counts] = await Promise.all([getCategoryTree(), getSettings(), searchCatalog({ perPage: 1 })]);
  const services = await getServices();
  const chips = tree.slice(0, 6);
  const buttons = (cta || sec) && (
    <div className={cn("mt-7 flex flex-wrap gap-3", center && "justify-center")}>
      {cta && <Link href={cta} className={buttonClass("accent", "lg", "px-7")}>{tr(c, "cta_label", lang) ?? t.common.learnMore}</Link>}
      {sec && <Link href={sec} className={buttonClass("outline", "lg", "border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20")}>{tr(c, "secondary_label", lang) ?? t.common.learnMore}</Link>}
    </div>
  );
  const copy = (
    <div className={cn("animate-rise", center && "mx-auto text-center")}>
      {business.tagline && (
        <p className={cn("mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 backdrop-blur sm:text-sm")}>
          <span className="h-2 w-2 rounded-full bg-orange shadow-[0_0_0_4px_rgb(249_115_22/0.25)]" aria-hidden />
          {pick(lang, business.tagline, business.tagline_ur)}
        </p>
      )}
      {title && <h1 className="max-w-3xl text-[2.1rem] font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">{title}</h1>}
      {tr(c, "subtitle", lang) && <p className={cn("mt-5 max-w-2xl text-base text-white/80 sm:text-lg", center && "mx-auto")}>{tr(c, "subtitle", lang)}</p>}
      <div className={cn("mt-7 max-w-xl rounded-[var(--radius-panel)] bg-white/10 p-1.5 shadow-2xl ring-1 ring-white/15 backdrop-blur", center && "mx-auto")}>
        <SearchBox lang={lang} dict={t} action={href(lang, "/search")} size="lg" />
      </div>
      {chips.length > 0 && (
        <div className={cn("mt-4 flex flex-wrap items-center gap-2 text-sm", center && "justify-center")}>
          <span className="font-semibold text-white/60">{t.catalog.popular}:</span>
          {chips.map((x) => (
            <Link key={x.id} href={href(lang, `/categories/${x.path}`)} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-medium text-white/85 transition-colors hover:border-orange hover:text-white">
              {pick(lang, x.name, x.name_ur)}
            </Link>
          ))}
        </div>
      )}
      {buttons}
    </div>
  );

  if (media) {
    return (
      <section className="relative isolate overflow-hidden bg-navy text-white">
        <div className="absolute inset-0 -z-10"><MediaImage media={media} alt="" priority sizes="100vw" /></div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/50 to-black/10" style={{ opacity: Math.max(0.4, n(c, "overlay", 45) / 60) }} aria-hidden />
        <Container className="flex min-h-[30rem] flex-col justify-center py-16 sm:min-h-[36rem]">{copy}</Container>
      </section>
    );
  }

  const tiles = (["stove", "geyser", "burner", "tools"] as ArtKey[])
    .map((art) => ({ art, path: tree.find((x) => artFor(x.path) === art)?.path ?? "" }))
    .filter((x) => x.path);
  const nameOf = (path: string) => { const x = tree.find((y) => y.path === path); return x ? pick(lang, x.name, x.name_ur) : ""; };

  return (
    <section className="bg-hero relative isolate overflow-hidden text-white">
      <div className="bg-blueprint absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_30%,transparent)]" aria-hidden />
      <Container className={cn("grid items-center gap-12 py-14 sm:py-20 lg:py-24", tiles.length >= 2 && !center && "lg:grid-cols-[1.1fr_0.9fr]")}>
        {copy}
        {tiles.length >= 2 && !center && (
          <div className="relative hidden lg:block" aria-hidden>
            <div className="grid grid-cols-2 gap-4">
              {tiles.map((x, i) => (
                <Link key={x.art} href={href(lang, `/categories/${x.path}`)} tabIndex={-1}
                  className={cn("group overflow-hidden rounded-[var(--radius-panel)] bg-white shadow-2xl ring-1 ring-white/20 transition-transform hover:-translate-y-1", i % 2 === 1 && "translate-y-8")}>
                  <div className="aspect-[4/3]"><ArtTile art={x.art} /></div>
                  <p className="px-4 py-3 text-sm font-bold text-navy">{nameOf(x.path)}</p>
                </Link>
              ))}
            </div>
            {counts.total > 0 && (
              <div className="animate-floaty absolute -start-8 top-1/2 rounded-card bg-white px-4 py-3 text-navy shadow-2xl">
                <p className="text-2xl font-extrabold leading-none">{counts.total}+</p>
                <p className="mt-1 text-xs font-semibold text-muted">{t.catalog.productsCount}</p>
              </div>
            )}
            {services.length > 0 && (
              <div className="animate-floaty absolute -bottom-14 start-1/4 flex items-center gap-3 rounded-card bg-orange px-4 py-3 text-[var(--brand-on-orange)] shadow-2xl [animation-delay:1.5s]">
                <ArtIcon art="repair" className="h-9 w-9 rounded-full bg-white/90 p-1" />
                <div><p className="text-sm font-extrabold leading-tight">{t.nav.repairs}</p><p className="text-xs font-semibold opacity-80">{t.common.requestRepair}</p></div>
              </div>
            )}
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
    <HeroSlider label={getDictionary(lang).common.highlights} interval={n(c, "interval", 6)} slides={slides.map((x) => ({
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
  let categoryPath: string | undefined;
  if (source === "manual") {
    items = await getProductCards(arr<string>(c, "product_ids").slice(0, limit));
  } else {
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
        <Heading c={{ ...c, title: tr(c, "title", lang) ?? fallbackTitle, title_ur: undefined }} lang={lang}
          action={<ViewAll lang={lang} path={categoryPath ? `/categories/${categoryPath}` : "/products"} />} />
        {type === "product_carousel" ? (
          <div className="scroll-row -mx-4 flex gap-4 overflow-x-auto px-4 pb-4 pt-1">
            {items.map((p) => <div key={p.id} className="w-[62%] shrink-0 sm:w-[34%] lg:w-[23.5%]"><ProductGrid items={[p]} lang={lang} columns={{ mobile: 1, tablet: 1, desktop: 1 }} /></div>)}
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
  const all = await getCategories();
  const kids = (id: string) => all.filter((x) => x.parent_id === id);
  const tile = (x: (typeof cats)[number]) => {
    const sub = kids(x.id);
    return (
      <Link key={x.id} href={href(lang, `/categories/${x.path}`)}
        className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-navy/25 hover:shadow-lift">
        <div className="relative aspect-[16/10] overflow-hidden">
          <MediaImage media={x.image} alt="" artHint={x.path} sizes="(max-width: 768px) 50vw, 25vw" className="transition-transform duration-500 group-hover:scale-105" />
        </div>
        <div className="flex flex-1 flex-col p-3.5 sm:p-4">
          <span className="font-extrabold leading-snug text-navy">{pick(lang, x.name, x.name_ur)}</span>
          {sub.length > 0 && (
            <span className="mt-1 line-clamp-2 text-xs text-muted max-sm:hidden">{sub.slice(0, 4).map((k) => pick(lang, k.name, k.name_ur)).join(" · ")}</span>
          )}
          <span className="mt-auto inline-flex items-center gap-1 pt-2.5 text-xs font-bold text-orange-strong">
            {t.explore} <span aria-hidden className="transition-transform group-hover:translate-x-0.5 rtl:rotate-180">→</span>
          </span>
        </div>
      </Link>
    );
  };
  return (
    <Shell c={c}>
      <Container>
        <Heading c={{ ...c, title: tr(c, "title", lang) ?? t.shopByCategory, title_ur: undefined }} lang={lang} eyebrow={t.departments}
          action={<ViewAll lang={lang} path="/categories" />} />
        {type === "category_carousel"
          ? <div className="scroll-row -mx-4 flex gap-4 overflow-x-auto px-4 pb-3">{cats.map((x) => <div key={x.id} className="w-44 shrink-0 sm:w-56">{tile(x)}</div>)}</div>
          : <div className={cn(gridCols(c), "gap-3 sm:gap-5")}>{cats.map(tile)}</div>}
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
      <div className="bg-hero relative isolate grid items-center gap-6 overflow-hidden rounded-[var(--radius-panel)] px-6 py-10 text-white shadow-lift sm:px-12 md:grid-cols-[1fr_auto]">
        <div className="bg-blueprint absolute inset-0 -z-10" aria-hidden />
        {media && <div className="absolute inset-0 -z-10"><MediaImage media={media} alt="" sizes="100vw" /><div className="absolute inset-0 bg-black/55" /></div>}
        <div>
          <p className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</p>
          {tr(c, "subtitle", lang) && <p className="mt-2 max-w-xl text-white/85">{tr(c, "subtitle", lang)}</p>}
          {link && <Link href={link} className={buttonClass("accent", "lg", "mt-6")}>{tr(c, "cta_label", lang) ?? getDictionary(lang).common.learnMore}</Link>}
        </div>
        {!media && (
          <div className="hidden items-center gap-3 md:flex" aria-hidden>
            {(["burner", "geyser", "heater"] as ArtKey[]).map((a, i) => (
              <div key={a} className={cn("h-24 w-24 overflow-hidden rounded-card bg-white shadow-xl ring-4 ring-white/10", i === 1 && "-translate-y-4")}><ArtTile art={a} /></div>
            ))}
          </div>
        )}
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
    <Shell c={c}><Container className="grid items-center gap-10 md:grid-cols-2">
      {media ? <div className={cn("relative aspect-[4/3] overflow-hidden rounded-[var(--radius-panel)] shadow-lift", s(c, "image_position") === "right" && "md:order-2")}><MediaImage media={media} sizes="(max-width:768px) 100vw, 50vw" /></div>
        : (
          <div className={cn("relative hidden md:block", s(c, "image_position") === "right" && "md:order-2")} aria-hidden>
            <div className="grid grid-cols-3 gap-3">
              {(["stove", "burner", "gas", "geyser", "tools", "pipe"] as ArtKey[]).map((a, i) => (
                <div key={a} className={cn("aspect-square overflow-hidden rounded-card border border-border shadow-card", i % 2 === 1 && "translate-y-5")}><ArtTile art={a} /></div>
              ))}
            </div>
          </div>
        )}
      <div>
        {title && <h2 className="text-2xl font-extrabold tracking-tight text-navy sm:text-[2rem]">{title}</h2>}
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
  const onDark = s(c, "background") === "primary";
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: tr(c, "title", lang) ?? t.nav.repairs, subtitle: tr(c, "subtitle", lang) }} lang={lang} onDark={onDark} eyebrow={t.nav.repairs}
        action={<ViewAll lang={lang} path="/services" />} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((x) => (
          <Link key={x.id} href={href(lang, `/services/${x.slug}`)}
            className="group relative flex flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface text-foreground shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-lift">
            {x.image
              ? <div className="relative aspect-[16/9]"><MediaImage media={x.image} sizes="(max-width:768px) 100vw, 33vw" /></div>
              : null}
            <div className="flex flex-1 flex-col p-5">
              {!x.image && (
                <div className="mb-4 h-14 w-14 overflow-hidden rounded-card ring-1 ring-border"><ArtTile hint={`${x.slug} ${x.name}`} iconClassName="h-3/4 w-3/4" /></div>
              )}
              <h3 className="text-lg font-extrabold text-navy">{pick(lang, x.name, x.name_ur)}</h3>
              {x.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{pick(lang, x.summary, x.summary_ur)}</p>}
              {x.pricing_mode !== "quote" && x.pricing_mode !== "inspection_required" && x.price_from && (
                <p className="mt-3 text-sm font-semibold">{x.pricing_mode === "from" ? `${t.product.from} ` : ""}{formatPKR(x.price_from, lang)}</p>
              )}
              <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-bold text-orange-strong">
                {t.common.learnMore} <span aria-hidden className="transition-transform group-hover:translate-x-0.5 rtl:rotate-180">→</span>
              </span>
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
    <Shell c={c}><Container className="grid gap-8 lg:grid-cols-[1fr_1.6fr]">
      <div>
        <Heading c={{ title: s(c, "title") ?? getDictionary(lang).nav.faqs, title_ur: s(c, "title_ur") }} lang={lang} eyebrow={getDictionary(lang).nav.faqs} />
        <Link href={href(lang, "/contact")} className={buttonClass("outline", "md")}>{getDictionary(lang).nav.contact}</Link>
      </div>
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
    <div className="space-y-3">
      {items.map((f) => (
        <details key={f.id} className="group rounded-card border border-border bg-surface px-5 py-4 shadow-sm open:shadow-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-foreground [&::-webkit-details-marker]:hidden">
            {pick(lang, f.question, f.question_ur)}
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-lg leading-none text-navy transition-transform group-open:rotate-45 group-open:bg-orange group-open:text-[var(--brand-on-orange)]" aria-hidden>+</span>
          </summary>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-muted">{pick(lang, f.answer, f.answer_ur)}</p>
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
  const { business, site } = await getSettings();
  const t = getDictionary(lang);
  const hours = days.map((d) => business.opening_hours.find((h) => h.day === d)).filter((h) => h && (h.closed || (h.open && h.close)));
  if (!business.address && !hours.length && !business.maps_url) return null;
  const phone = telHref(business.phone);
  const wa = whatsappUrl(business.whatsapp, site.whatsapp_default_message);
  return (
    <Shell c={c}><Container>
      <div className="grid overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-card md:grid-cols-[1.2fr_1fr]">
        <div className="p-6 sm:p-10">
          <p className="eyebrow mb-2">{t.common.visitUs}</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-navy sm:text-[2rem]">{tr(c, "title", lang) ?? t.contact.title}</h2>
          {business.address && (
            <div className="mt-6 flex gap-3">
              <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange/15 text-orange-strong" aria-hidden>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>
              </span>
              <div><p className="font-bold">{t.contact.address}</p><p className="mt-0.5 text-muted">{pick(lang, business.address, business.address_ur)}</p></div>
            </div>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            {business.maps_url && <a href={business.maps_url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "md")}>{t.contact.directions}</a>}
            {phone && <a href={phone} className={buttonClass("outline", "md")} dir="ltr">{business.phone}</a>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "md")}>{t.common.whatsappLabel}</a>}
            <Link href={href(lang, "/contact")} className={buttonClass(business.maps_url ? "ghost" : "primary", "md")}>{t.nav.contact}</Link>
          </div>
        </div>
        <div className="bg-hero relative min-h-56 p-6 text-white sm:p-10">
          <div className="bg-blueprint absolute inset-0" aria-hidden />
          {hours.length > 0 ? (
            <div className="relative">
              <p className="mb-3 font-bold">{t.contact.hours}</p>
              <ul className="space-y-1.5 text-sm">
                {hours.map((h) => <li key={h!.day} className="flex justify-between gap-4 border-b border-white/10 pb-1.5"><span className="text-white/80">{t.common.days[h!.day]}</span><span dir="ltr" className="font-semibold">{h!.closed ? t.contact.closed : `${h!.open} – ${h!.close}`}</span></li>)}
              </ul>
            </div>
          ) : (
            <div className="relative flex h-full flex-col items-start justify-center gap-4">
              <ArtIcon art="repair" className="h-16 w-16 rounded-2xl bg-white p-2" />
              <p className="max-w-xs text-lg font-bold leading-snug">{pick(lang, business.name, business.name_ur)}</p>
              {business.tagline && <p className="max-w-xs text-sm text-white/75">{pick(lang, business.tagline, business.tagline_ur)}</p>}
            </div>
          )}
        </div>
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
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "lg")}>{t.common.whatsappLabel}</a>}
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
    <section className={cn("relative isolate overflow-hidden text-white", s(c, "background") === "accent" ? "bg-orange text-[var(--brand-on-orange)]" : "bg-hero")}>
      <div className="bg-blueprint absolute inset-0 -z-10" aria-hidden />
      <Container className="flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-5">
          {repair && <ArtIcon art="repair" className="hidden h-16 w-16 shrink-0 rounded-2xl bg-white p-2 shadow-xl sm:block" />}
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
            {tr(c, "subtitle", lang) && <p className="mt-2 max-w-2xl opacity-85">{tr(c, "subtitle", lang)}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {main && mainLabel && <Link href={main} className={buttonClass("accent", "lg", "px-7")}>{mainLabel}</Link>}
          {sec && secLabel && <Link href={sec} className={buttonClass("outline", "lg", "border-white/30 bg-white/10 text-current hover:bg-white/20")}>{secLabel}</Link>}
        </div>
      </Container>
    </section>
  );
}

async function BlogArticles({ c, lang }: { c: C; lang: string }) {
  const kind = (s(c, "kind") ?? "all") as "all" | "article" | "buying_guide";
  const posts = await getBlogPosts(kind, n(c, "limit", 3));
  if (!posts.length) return null;
  return (
    <Shell c={c}><Container>
      <Heading c={{ title: s(c, "title") ?? getDictionary(lang).nav.blog, title_ur: s(c, "title_ur") }} lang={lang} action={<ViewAll lang={lang} path="/blog" />} />
      <div className="grid gap-5 md:grid-cols-3">
        {posts.map((p) => (
          <Link key={p.id} href={href(lang, `/blog/${p.slug}`)} className="group overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-card transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-lift">
            <div className="relative aspect-[16/9] overflow-hidden bg-surface-muted"><MediaImage media={p.cover} artHint={p.slug} sizes="(max-width:768px) 100vw, 33vw" className="transition-transform duration-500 group-hover:scale-105" /></div>
            <div className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{p.kind === "buying_guide" ? getDictionary(lang).common.buyingGuide : getDictionary(lang).common.article} · {formatDate(p.published_at, lang)}</p>
              <h3 className="mt-1.5 text-lg font-extrabold leading-snug text-navy group-hover:underline">{pick(lang, p.title, p.title_ur)}</h3>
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
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((x, i) => (
          <li key={i} className="group flex gap-4 rounded-[var(--radius-panel)] border border-border bg-surface p-5 text-foreground shadow-card transition-transform hover:-translate-y-0.5">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-card bg-gradient-to-br from-orange to-orange-strong text-white shadow-[0_8px_18px_-8px_var(--brand-orange)]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={icons[s(x, "icon") ?? "wrench"] ?? icons.wrench} />
              </svg>
            </span>
            <div><p className="font-extrabold text-navy">{tr(x, "title", lang)}</p>{tr(x, "text", lang) && <p className="mt-1 text-sm leading-relaxed text-muted">{tr(x, "text", lang)}</p>}</div>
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
