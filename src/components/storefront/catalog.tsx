import Link from "next/link";
import type { ProductCard as Card } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { formatPKR } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { Badge, EmptyState, MediaImage } from "@/components/ui";
import { CompareToggle } from "./product-client";

const availabilityDot: Record<string, string> = {
  in_stock: "bg-success", low_stock: "bg-warning", out_of_stock: "bg-danger", made_to_order: "bg-sky-600", discontinued: "bg-steel",
};

export function PriceTag({ card, lang, className }: { card: Pick<Card, "minPrice" | "maxPrice" | "compareAt" | "price_mode">; lang: string; className?: string }) {
  const t = getDictionary(lang).product;
  if (card.price_mode !== "fixed" || card.minPrice === null) {
    return <span className={cn("text-sm font-bold text-navy", className)}>{t.priceOnRequest}</span>;
  }
  const range = card.maxPrice !== null && card.maxPrice !== card.minPrice;
  return (
    <span className={cn("flex flex-wrap items-baseline gap-x-2", className)}>
      {range && <span className="text-xs font-medium text-muted">{t.from}</span>}
      <span className="text-lg font-extrabold text-navy">{formatPKR(card.minPrice, lang)}</span>
      {card.compareAt !== null && card.compareAt > card.minPrice && (
        <s className="text-sm text-muted" aria-label={getDictionary(lang).common.originalPrice}>{formatPKR(card.compareAt, lang)}</s>
      )}
    </span>
  );
}

export function ProductCard({ card, lang, view = "grid", priority }: { card: Card; lang: string; view?: "grid" | "list"; priority?: boolean }) {
  const dict = getDictionary(lang);
  const name = pick(lang, card.name, card.name_ur);
  const url = href(lang, `/products/${card.slug}`);
  const grid = view === "grid";
  return (
    <article className={cn(
      "group relative flex overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-card transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-navy/25 hover:shadow-lift",
      grid ? "flex-col" : "flex-row")}>
      <Link href={url} className={cn("relative block shrink-0 overflow-hidden bg-surface-muted", grid ? "aspect-product w-full" : "w-32 sm:w-44")} tabIndex={-1} aria-hidden>
        <MediaImage media={card.image} alt="" artHint={`${card.categoryPath ?? ""}/${card.name}`}
          sizes={grid ? "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" : "176px"}
          priority={priority} className="transition-transform duration-500 group-hover:scale-[1.04]" />
        <span className="absolute start-2 top-2 flex flex-wrap gap-1">
          {card.isNew && <Badge tone="accent" className="border-transparent bg-orange text-[var(--brand-on-orange)] shadow-sm">{dict.catalog.newArrivals}</Badge>}
          {card.product_type === "spare_part" && <Badge className="border-transparent bg-navy/90 text-[var(--brand-on-navy)]">{dict.catalog.sparePart}</Badge>}
        </span>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3 sm:p-4">
        {card.brand && <p className="text-[0.7rem] font-bold uppercase tracking-wider text-muted">{pick(lang, card.brand.name, card.brand.name_ur)}</p>}
        <h3 className="line-clamp-2 min-h-[2.6em] text-[0.95rem] font-bold leading-snug text-foreground">
          <Link href={url} className="after:absolute after:inset-0 group-hover:text-navy">{name}</Link>
        </h3>
        {card.variantCount > 1 && (
          <p className="text-xs font-semibold text-muted">{card.variantCount} {dict.catalog.options}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border/70 pt-2.5">
          <PriceTag card={card} lang={lang} />
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <span className={cn("h-2 w-2 rounded-full", availabilityDot[card.availability] ?? "bg-steel")} aria-hidden />
            {dict.availability[card.availability] ?? card.availability}
          </span>
        </div>
        <div className="relative z-10 -mb-1 flex items-center justify-between gap-2">
          <CompareToggle id={card.id} labels={{ add: dict.product.compare, added: dict.product.compared }} />
          <span className="min-w-0 truncate text-xs font-bold text-orange-strong opacity-0 transition-opacity group-hover:opacity-100 max-sm:hidden" aria-hidden>
            {dict.catalog.viewDetails} <span className="inline-block rtl:rotate-180">→</span>
          </span>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ items, lang, columns = { mobile: 2, tablet: 3, desktop: 4 }, view = "grid", emptyText }: {
  items: Card[]; lang: string; columns?: { mobile?: number; tablet?: number; desktop?: number }; view?: "grid" | "list"; emptyText?: string;
}) {
  const t = getDictionary(lang).catalog;
  if (!items.length) return <EmptyState title={emptyText ?? t.noProducts} text={t.noProductsHelp} />;
  const colClass = (n: number | undefined, prefix: string) =>
    ({ 1: `${prefix}grid-cols-1`, 2: `${prefix}grid-cols-2`, 3: `${prefix}grid-cols-3`, 4: `${prefix}grid-cols-4`, 5: `${prefix}grid-cols-5`, 6: `${prefix}grid-cols-6` } as Record<number, string>)[n ?? 2] ?? "";
  return (
    <div className={cn("grid gap-3 sm:gap-5", view === "list" ? "grid-cols-1" : [colClass(columns.mobile, ""), colClass(columns.tablet, "md:"), colClass(columns.desktop, "lg:")])}>
      {items.map((c, i) => <ProductCard key={c.id} card={c} lang={lang} view={view} priority={i < 4} />)}
    </div>
  );
}

export function Breadcrumbs({ items, lang }: { items: { label: string; path?: string }[]; lang: string }) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem", position: i + 1, name: it.label,
      ...(it.path ? { item: `${base}${href(lang, it.path)}` } : {}),
    })),
  };
  return (
    <nav aria-label={getDictionary(lang).common.breadcrumb} className="mb-4 text-sm">
      <ol className="flex flex-wrap items-center gap-1.5 text-muted">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden className="rtl:rotate-180">›</span>}
            {it.path && i < items.length - 1
              ? <Link href={href(lang, it.path)} className="hover:text-foreground hover:underline">{it.label}</Link>
              : <span aria-current={i === items.length - 1 ? "page" : undefined} className="font-medium text-foreground">{it.label}</span>}
          </li>
        ))}
      </ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </nav>
  );
}

/** Server-rendered pagination that keeps every other query parameter. */
export function Pagination({ page, pages, basePath, params, lang }: {
  page: number; pages: number; basePath: string; params: Record<string, string | string[] | undefined>; lang: string;
}) {
  if (pages <= 1) return null;
  const t = getDictionary(lang).catalog;
  const link = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (k === "page" || v === undefined) continue;
      (Array.isArray(v) ? v : [v]).forEach((x) => sp.append(k, x));
    }
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return `${href(lang, basePath)}${qs ? `?${qs}` : ""}`;
  };
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <nav aria-label={t.page} className="mt-10 flex flex-wrap items-center justify-center gap-2">
      {page > 1 && <Link href={link(page - 1)} rel="prev" className="rounded-card border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-surface-muted">{t.previous}</Link>}
      {nums.map((n, i) => (
        <span key={n} className="flex items-center gap-2">
          {i > 0 && n - nums[i - 1] > 1 && <span aria-hidden className="text-muted">…</span>}
          <Link href={link(n)} aria-current={n === page ? "page" : undefined} aria-label={`${t.page} ${n}`}
            className={cn("inline-flex h-10 min-w-10 items-center justify-center rounded-card border px-3 text-sm font-semibold",
              n === page ? "border-navy bg-navy text-[var(--brand-on-navy)]" : "border-border bg-surface hover:bg-surface-muted")}>{n}</Link>
        </span>
      ))}
      {page < pages && <Link href={link(page + 1)} rel="next" className="rounded-card border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-surface-muted">{t.next}</Link>}
    </nav>
  );
}
