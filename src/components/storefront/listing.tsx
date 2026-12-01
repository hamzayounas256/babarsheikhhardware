import { getBrands, getFilterAttributes, searchCatalog, type CatalogQuery } from "@/lib/data/public";
import { getDictionary, pick } from "@/lib/i18n/config";
import { CatalogFilters, type FilterGroup } from "./catalog-filters";
import { Pagination, ProductGrid } from "./catalog";

export type SearchParams = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter(Boolean);
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sorts = ["relevance", "newest", "price_asc", "price_desc", "name"] as const;

/** Parse URL search params into a validated catalog query (anything unexpected is ignored). */
export function parseCatalogParams(sp: SearchParams): CatalogQuery & { view: "grid" | "list" } {
  const num = (v: string | string[] | undefined) => {
    const n = Number(Array.isArray(v) ? v[0] : v);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const attrs: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(sp)) {
    if (k.startsWith("a_") && uuidRe.test(k.slice(2))) {
      const opts = list(v).filter((x) => uuidRe.test(x)).slice(0, 20);
      if (opts.length) attrs[k.slice(2)] = opts;
    }
  }
  const s = String(Array.isArray(sp.sort) ? sp.sort[0] : sp.sort ?? "");
  const q = String(Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 120);
  return {
    q: q || undefined,
    brandIds: list(sp.brand).filter((x) => uuidRe.test(x)).slice(0, 20),
    availability: list(sp.avail).filter((x) => ["in_stock", "low_stock", "out_of_stock", "made_to_order"].includes(x)),
    minPrice: num(sp.min),
    maxPrice: num(sp.max),
    attrs,
    sort: (sorts as readonly string[]).includes(s) ? (s as CatalogQuery["sort"]) : undefined,
    page: Math.min(Math.max(Math.floor(num(sp.page) ?? 1), 1), 1000),
    view: sp.view === "list" ? "list" : "grid",
  };
}

/** Full catalog listing (filters + results + pagination). Filtering happens in the database. */
export async function CatalogListing({
  lang, searchParams, basePath, fixed = {}, categoryId, hideBrandFilter,
}: {
  lang: string; searchParams: SearchParams; basePath: string; fixed?: Partial<CatalogQuery>; categoryId?: string | null; hideBrandFilter?: boolean;
}) {
  const t = getDictionary(lang);
  const parsed = parseCatalogParams(searchParams);
  const query: CatalogQuery = { ...parsed, ...fixed, perPage: 24 };
  const [result, brands, attributes] = await Promise.all([
    searchCatalog(query),
    hideBrandFilter ? Promise.resolve([]) : getBrands(),
    getFilterAttributes(categoryId ?? null),
  ]);

  const groups: FilterGroup[] = [
    ...(brands.length ? [{ name: "brand", title: t.catalog.brand, options: brands.map((b) => ({ value: b.id, label: pick(lang, b.name, b.name_ur) })) }] : []),
    {
      name: "avail", title: t.catalog.availability,
      options: ["in_stock", "low_stock", "made_to_order"].map((v) => ({ value: v, label: t.availability[v] })),
    },
    ...attributes.map((a) => ({
      name: `a_${a.id}`, title: pick(lang, a.name, a.name_ur),
      options: a.options.map((o) => ({ value: o.id, label: pick(lang, o.label ?? o.value, o.label_ur) })),
    })),
  ];
  const current: Record<string, string[]> = {
    brand: parsed.brandIds ?? [], avail: parsed.availability ?? [],
    ...Object.fromEntries(Object.entries(parsed.attrs ?? {}).map(([k, v]) => [`a_${k}`, v])),
  };
  const sortOptions = [
    ...(query.q ? [{ value: "relevance", label: t.catalog.sortRelevance }] : []),
    { value: "newest", label: t.catalog.sortNewest },
    { value: "price_asc", label: t.catalog.sortPriceAsc },
    { value: "price_desc", label: t.catalog.sortPriceDesc },
    { value: "name", label: t.catalog.sortName },
  ];
  const from = result.total ? (result.page - 1) * result.perPage + 1 : 0;
  const to = Math.min(result.page * result.perPage, result.total);

  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
      <div>
        <CatalogFilters
          groups={groups} current={current} q={query.q}
          price={{ min: parsed.minPrice?.toString(), max: parsed.maxPrice?.toString() }}
          sort={query.sort ?? (query.q ? "relevance" : "newest")} sortOptions={sortOptions}
          labels={{ filters: t.catalog.filters, apply: t.catalog.apply, clear: t.catalog.clearFilters, price: t.catalog.price,
            min: t.catalog.min, max: t.catalog.max, sort: t.catalog.sort, close: t.nav.close }}
        />
      </div>
      <div className="min-w-0">
        <p className="mb-4 text-sm text-muted" aria-live="polite">
          {t.catalog.showing} {from}–{to} {t.catalog.of} {result.total} {t.catalog.productsWord}
        </p>
        <ProductGrid items={result.items} lang={lang} view={parsed.view} columns={{ mobile: 2, tablet: 3, desktop: 3 }} />
        <Pagination page={result.page} pages={result.pages} basePath={basePath} params={searchParams} lang={lang} />
      </div>
    </div>
  );
}
