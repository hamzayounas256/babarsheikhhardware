import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { parseBusiness, parseSite, parseTheme } from "@/lib/settings/schema";
import { MEDIA_COLUMNS, type MediaRef } from "@/lib/media";
import { TAG } from "./tags";

/**
 * Cached PUBLIC reads. Every function here:
 *  - uses the anonymous cookie-free client, so RLS guarantees only published data is returned
 *  - is wrapped in `use cache` with tags that admin mutations invalidate
 *  - never touches cookies/headers (safe to share across all visitors)
 */

function fail(ctx: string, error: { message: string } | null): never {
  throw new Error(`[data] ${ctx}: ${error?.message ?? "unknown error"}`);
}

// ---------------------------------------------------------------------------
// Settings, theme
// ---------------------------------------------------------------------------
export async function getSettings() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.settings);
  const sb = createPublicClient();
  const { data, error } = await sb.from("site_settings").select("key, value").in("key", ["business", "site"]);
  if (error) fail("settings", error);
  const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  const business = parseBusiness(map.business);
  const site = parseSite(map.site);
  const ids = [business.logo_media_id, business.favicon_media_id, site.seo_og_media_id].filter(Boolean) as string[];
  const media = ids.length ? await fetchMedia(ids) : {};
  return {
    business,
    site,
    logo: business.logo_media_id ? media[business.logo_media_id] ?? null : null,
    favicon: business.favicon_media_id ? media[business.favicon_media_id] ?? null : null,
    ogImage: site.seo_og_media_id ? media[site.seo_og_media_id] ?? null : null,
  };
}
export type PublicSettings = Awaited<ReturnType<typeof getSettings>>;

export async function getTheme() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.theme);
  const sb = createPublicClient();
  const { data, error } = await sb.from("theme_settings").select("published").eq("id", 1).maybeSingle();
  if (error) fail("theme", error);
  return parseTheme(data?.published);
}

async function fetchMedia(ids: string[]): Promise<Record<string, MediaRef>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const sb = createPublicClient();
  const { data, error } = await sb.from("media").select(MEDIA_COLUMNS).in("id", unique);
  if (error) fail("media", error);
  return Object.fromEntries((data ?? []).map((m) => [m.id, m as MediaRef]));
}

export async function getMediaMap(ids: string[]) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.media);
  return fetchMedia(ids);
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
export type MenuNode = {
  id: string;
  label: string;
  label_ur: string | null;
  href: string;
  external: boolean;
  newTab: boolean;
  isMega: boolean;
  children: MenuNode[];
};

export async function getMenu(key: string): Promise<MenuNode[]> {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.menus, TAG.categories, TAG.products, TAG.pages, TAG.brands, TAG.services, TAG.blog);
  const sb = createPublicClient();
  const { data: menu } = await sb.from("menus").select("id").eq("key", key).maybeSingle();
  if (!menu) return [];
  const { data: items, error } = await sb
    .from("menu_items")
    .select("id, parent_id, label, label_ur, link_type, target_id, url, sort_order, open_in_new_tab, is_mega")
    .eq("menu_id", menu.id)
    .order("sort_order");
  if (error) fail("menu", error);
  if (!items?.length) return [];

  const ids = (t: string) => items.filter((i) => i.link_type === t && i.target_id).map((i) => i.target_id as string);
  const lookup = async (table: string, col: string, list: string[]) => {
    if (!list.length) return {} as Record<string, string>;
    const { data } = (await sb.from(table).select(`id, ${col}` as "*").in("id", list)) as unknown as { data: Record<string, string>[] | null };
    return Object.fromEntries((data ?? []).map((r) => [r.id, r[col]]));
  };
  const [pages, cats, prods, brands, services, posts] = await Promise.all([
    lookup("pages", "slug", ids("page")),
    lookup("categories", "path", ids("category")),
    lookup("products", "slug", ids("product")),
    lookup("brands", "slug", ids("brand")),
    lookup("services", "slug", ids("service")),
    lookup("blog_posts", "slug", ids("blog_post")),
  ]);
  const pageHome = ids("page").length
    ? Object.fromEntries(((await sb.from("pages").select("id, is_home").in("id", ids("page"))).data ?? []).map((p) => [p.id, p.is_home]))
    : {};

  const resolve = (i: (typeof items)[number]): string | null => {
    const t = i.target_id as string;
    switch (i.link_type) {
      case "page": return pages[t] ? (pageHome[t] ? "/" : `/${pages[t]}`) : null;
      case "category": return cats[t] ? `/categories/${cats[t]}` : null;
      case "product": return prods[t] ? `/products/${prods[t]}` : null;
      case "brand": return brands[t] ? `/brands/${brands[t]}` : null;
      case "service": return services[t] ? `/services/${services[t]}` : null;
      case "blog_post": return posts[t] ? `/blog/${posts[t]}` : null;
      default: return i.url;
    }
  };

  const nodes = new Map<string, MenuNode & { parent: string | null }>();
  for (const i of items) {
    const h = resolve(i);
    if (!h) continue; // target unpublished/missing: hide the link rather than render a broken one
    nodes.set(i.id, {
      id: i.id, label: i.label, label_ur: i.label_ur, href: h, external: /^https?:/i.test(h),
      newTab: i.open_in_new_tab, isMega: i.is_mega, children: [], parent: i.parent_id,
    });
  }
  const roots: MenuNode[] = [];
  for (const n of nodes.values()) {
    if (n.parent && nodes.has(n.parent)) nodes.get(n.parent)!.children.push(n);
    else if (!n.parent) roots.push(n);
  }
  return roots;
}

// ---------------------------------------------------------------------------
// Categories, brands, attributes
// ---------------------------------------------------------------------------
export type CategoryNode = {
  id: string; slug: string; path: string; name: string; name_ur: string | null; description: string | null;
  description_ur: string | null; depth: number; parent_id: string | null; sort_order: number;
  image: MediaRef | null; banner: MediaRef | null; children: CategoryNode[];
};

export async function getCategories(): Promise<CategoryNode[]> {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.categories, TAG.media);
  const sb = createPublicClient();
  const { data, error } = await sb
    .from("categories")
    .select("id, slug, path, name, name_ur, description, description_ur, depth, parent_id, sort_order, image_media_id, banner_media_id")
    .order("depth").order("sort_order").order("name");
  if (error) fail("categories", error);
  const media = await fetchMedia((data ?? []).flatMap((c) => [c.image_media_id, c.banner_media_id]).filter(Boolean));
  return (data ?? []).map((c) => ({
    ...c,
    image: c.image_media_id ? media[c.image_media_id] ?? null : null,
    banner: c.banner_media_id ? media[c.banner_media_id] ?? null : null,
    children: [],
  }));
}

/** Build a tree only from categories whose ancestors are all published (orphans are hidden). */
export async function getCategoryTree(): Promise<CategoryNode[]> {
  const flat = await getCategories();
  const byId = new Map(flat.map((c) => [c.id, { ...c, children: [] as CategoryNode[] }]));
  const roots: CategoryNode[] = [];
  for (const c of byId.values()) {
    if (!c.parent_id) roots.push(c);
    else byId.get(c.parent_id)?.children.push(c);
  }
  return roots;
}

export async function getCategoryByPath(path: string) {
  const flat = await getCategories();
  const cat = flat.find((c) => c.path === path);
  if (!cat) return null;
  const parts = path.split("/");
  const crumbs = parts.map((_, i) => flat.find((c) => c.path === parts.slice(0, i + 1).join("/"))).filter(Boolean) as CategoryNode[];
  if (crumbs.length !== parts.length) return null; // an ancestor is unpublished
  const children = flat.filter((c) => c.parent_id === cat.id);
  return { category: cat, breadcrumbs: crumbs, children };
}

export async function getBrands() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.brands, TAG.media);
  const sb = createPublicClient();
  const { data, error } = await sb
    .from("brands")
    .select("id, slug, name, name_ur, description, description_ur, logo_media_id, sort_order")
    .order("sort_order").order("name");
  if (error) fail("brands", error);
  const media = await fetchMedia((data ?? []).map((b) => b.logo_media_id).filter(Boolean));
  return (data ?? []).map((b) => ({ ...b, logo: b.logo_media_id ? media[b.logo_media_id] ?? null : null }));
}

export async function getBrand(slug: string) {
  const all = await getBrands();
  return all.find((b) => b.slug === slug) ?? null;
}

export type FilterAttribute = {
  id: string; key: string; name: string; name_ur: string | null;
  options: { id: string; value: string; label: string | null; label_ur: string | null; color_hex: string | null }[];
};

/**
 * Option ids actually used by PUBLISHED products (variant or product level), optionally within a category
 * subtree. Lets filters offer only choices that can return results. RLS limits this to published data.
 */
async function usedOptionIds(categoryId?: string | null): Promise<Set<string>> {
  const sb = createPublicClient();
  type P = {
    product_attribute_values: { option_id: string | null }[] | null;
    product_variants: { is_active: boolean; archived_at: string | null; variant_attribute_values: { option_id: string | null }[] | null }[] | null;
  } | null;
  const embed = "product_attribute_values(option_id), product_variants(is_active, archived_at, variant_attribute_values(option_id))";
  let products: P[];
  if (categoryId) {
    const flat = await getCategories();
    const root = flat.find((c) => c.id === categoryId);
    if (!root) return new Set();
    const subtree = flat.filter((c) => c.path === root.path || c.path.startsWith(`${root.path}/`)).map((c) => c.id);
    // one round trip: category links with the (published, via RLS) product and its option ids embedded
    const { data, error } = await sb.from("product_categories").select(`product:products(${embed})`).in("category_id", subtree).limit(20000);
    if (error) fail("used options", error);
    products = ((data ?? []) as unknown as { product: P }[]).map((r) => r.product);
  } else {
    const { data, error } = await sb.from("products").select(embed).limit(20000);
    if (error) fail("used options", error);
    products = (data ?? []) as unknown as P[];
  }
  const ids = new Set<string>();
  for (const p of products) {
    if (!p) continue;
    p.product_attribute_values?.forEach((v) => v.option_id && ids.add(v.option_id));
    p.product_variants?.filter((v) => v.is_active && !v.archived_at)
      .forEach((v) => v.variant_attribute_values?.forEach((a) => a.option_id && ids.add(a.option_id)));
  }
  return ids;
}

/** Filterable, option-based attributes (optionally limited to a category incl. inherited ones). */
export async function getFilterAttributes(categoryId?: string | null): Promise<FilterAttribute[]> {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.attributes, TAG.categories, TAG.products);
  const sb = createPublicClient();
  // All three reads are independent, so they run in parallel (one round trip).
  const [assigned, attrs, used] = await Promise.all([
    categoryId ? sb.rpc("category_attribute_ids", { p_category: categoryId }) : Promise.resolve(null),
    sb.from("attributes")
      .select("id, key, name, name_ur, input_type, sort_order, attribute_options(id, value, label, label_ur, color_hex, sort_order)")
      .eq("is_filterable", true)
      .in("input_type", ["select", "multiselect", "color"])
      .order("sort_order"),
    usedOptionIds(categoryId),
  ]);
  if (attrs.error) fail("attributes", attrs.error);
  const allowed = assigned ? new Set(((assigned.data ?? []) as { attribute_id: string }[]).map((r) => r.attribute_id)) : null;
  return (attrs.data ?? [])
    .filter((a) => !allowed || allowed.has(a.id))
    .map((a) => ({
      id: a.id, key: a.key, name: a.name, name_ur: a.name_ur,
      options: [...(a.attribute_options ?? [])].filter((o) => used.has(o.id)).sort((x, y) => x.sort_order - y.sort_order),
    }))
    .filter((a) => a.options.length > 1); // a single choice can't narrow anything down
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export type ProductCard = {
  id: string; slug: string; name: string; name_ur: string | null; product_type: string; price_mode: string;
  brand: { name: string; name_ur: string | null; slug: string } | null;
  image: MediaRef | null;
  minPrice: number | null; maxPrice: number | null; compareAt: number | null;
  availability: string; variantCount: number; isFeatured: boolean; isNew: boolean;
  /** primary category path — picks an illustration when there is no photo */
  categoryPath: string | null;
};

const CARD_SELECT =
  "id, slug, name, name_ur, product_type, price_mode, is_featured, is_new_arrival, " +
  "brand:brands(name, name_ur, slug), " +
  "product_media(sort_order, is_primary, role, media(" + MEDIA_COLUMNS + ")), " +
  "product_variants(retail_price, discount_price, availability, is_active, archived_at), " +
  "product_categories(is_primary, category:categories(path))";

const availabilityRank: Record<string, number> = { in_stock: 0, low_stock: 1, made_to_order: 2, out_of_stock: 3, discontinued: 4 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toCard(p: any): ProductCard {
  const variants: { retail_price: string | null; discount_price: string | null; availability: string }[] =
    (p.product_variants ?? []).filter((v: { is_active?: boolean; archived_at?: string | null }) => v.is_active !== false && !v.archived_at);
  const cats: { is_primary: boolean; category: { path: string } | null }[] = p.product_categories ?? [];
  const primary = cats.find((c) => c.is_primary && c.category) ?? cats.find((c) => c.category);
  const prices = variants.map((v) => (v.discount_price ?? v.retail_price)).filter((x) => x !== null).map(Number);
  const retail = variants.map((v) => v.retail_price).filter((x) => x !== null).map(Number);
  const gallery = (p.product_media ?? [])
    .filter((m: { role: string; media: MediaRef | null }) => m.role === "gallery" && m.media)
    .sort((a: { is_primary: boolean; sort_order: number }, b: { is_primary: boolean; sort_order: number }) =>
      Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  const best = variants.map((v) => v.availability).sort((a, b) => (availabilityRank[a] ?? 9) - (availabilityRank[b] ?? 9))[0];
  const hasDiscount = variants.some((v) => v.discount_price !== null);
  return {
    id: p.id, slug: p.slug, name: p.name, name_ur: p.name_ur, product_type: p.product_type, price_mode: p.price_mode,
    brand: p.brand ?? null,
    image: gallery[0]?.media ?? null,
    minPrice: p.price_mode === "fixed" && prices.length ? Math.min(...prices) : null,
    maxPrice: p.price_mode === "fixed" && prices.length ? Math.max(...prices) : null,
    compareAt: hasDiscount && retail.length ? Math.min(...retail) : null,
    availability: best ?? "out_of_stock",
    variantCount: variants.length,
    isFeatured: p.is_featured, isNew: p.is_new_arrival,
    categoryPath: primary?.category?.path ?? null,
  };
}

/** Hydrate product cards preserving the given order. */
export async function getProductCards(ids: string[]): Promise<ProductCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products, TAG.brands, TAG.media);
  if (!ids.length) return [];
  const sb = createPublicClient();
  const { data, error } = await sb.from("products").select(CARD_SELECT).in("id", ids);
  if (error) fail("product cards", error);
  const map = new Map((data ?? []).map((p) => [(p as unknown as { id: string }).id, toCard(p)]));
  return ids.map((id) => map.get(id)).filter(Boolean) as ProductCard[];
}

export type CatalogQuery = {
  q?: string;
  categoryPath?: string;
  brandIds?: string[];
  minPrice?: number;
  maxPrice?: number;
  availability?: string[];
  attrs?: Record<string, string[]>;
  featured?: boolean;
  newArrival?: boolean;
  productTypes?: string[];
  sort?: "relevance" | "newest" | "price_asc" | "price_desc" | "name";
  page?: number;
  perPage?: number;
};

/** Filtering, sorting and pagination happen in PostgreSQL (catalog_search); we only hydrate one page. */
export async function searchCatalog(query: CatalogQuery) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products, TAG.categories);
  const sb = createPublicClient();
  const perPage = Math.min(Math.max(query.perPage ?? 24, 1), 60);
  const page = Math.max(query.page ?? 1, 1);
  const { data, error } = await sb.rpc("catalog_search", {
    p_query: query.q || null,
    p_category_path: query.categoryPath || null,
    p_brand_ids: query.brandIds?.length ? query.brandIds : null,
    p_min_price: query.minPrice ?? null,
    p_max_price: query.maxPrice ?? null,
    p_availability: query.availability?.length ? query.availability : null,
    p_attr_filters: query.attrs && Object.keys(query.attrs).length ? query.attrs : null,
    p_featured: query.featured ?? null,
    p_new_arrival: query.newArrival ?? null,
    p_product_types: query.productTypes?.length ? query.productTypes : null,
    p_sort: query.sort ?? (query.q ? "relevance" : "newest"),
    p_limit: perPage,
    p_offset: (page - 1) * perPage,
  });
  if (error) fail("catalog search", error);
  const rows = (data ?? []) as { product_id: string; total_count: number }[];
  const total = rows.length ? Number(rows[0].total_count) : 0;
  const items = await getProductCards(rows.map((r) => r.product_id));
  return { items, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) };
}

export type ProductDetail = Awaited<ReturnType<typeof getProduct>>;

export async function getProduct(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products, TAG.product(slug), TAG.media, TAG.brands, TAG.categories);
  const sb = createPublicClient();
  const { data: p, error } = await sb
    .from("products")
    .select(
      "id, slug, name, name_ur, product_type, model_number, manufacturer_part_number, short_description, short_description_ur, " +
      "description, description_ur, specifications, warranty_text, warranty_text_ur, compatibility_notes, " +
      "requires_professional_installation, video_urls, price_mode, is_featured, is_new_arrival, published_at, updated_at, " +
      "brand:brands(id, name, name_ur, slug), unit:units(code, name, name_ur), " +
      "product_media(sort_order, is_primary, role, media(" + MEDIA_COLUMNS + ")), " +
      "product_categories(is_primary, category:categories(id, path, name, name_ur)), " +
      "product_attribute_values(option_id, value_text, value_number, value_number_max, value_bool, " +
      "  attribute:attributes(id, name, name_ur, input_type, show_in_specs, sort_order, unit:units(code)), option:attribute_options(value, label, label_ur)), " +
      "product_variants(id, sku, name, retail_price, discount_price, availability, is_default, sort_order, weight_kg, " +
      "  unit:units(code, name, name_ur), variant_attribute_values(attribute_id, option_id, value_text, value_number), " +
      "  variant_media(sort_order, media(" + MEDIA_COLUMNS + ")), variant_price_tiers(min_quantity, unit_price)), " +
      "product_compatibility(notes, model:appliance_models(appliance_type, model_number, name, brand:brands(name)))",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail("product", error);
  if (!p) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prod = p as any;

  // Variant axes: attributes used by this product's variants, with only the options that really exist.
  const axisIds = [...new Set(prod.product_variants.flatMap((v: { variant_attribute_values: { attribute_id: string }[] }) =>
    v.variant_attribute_values.map((a) => a.attribute_id)))] as string[];
  const primaryCat = prod.product_categories.find((c: { is_primary: boolean }) => c.is_primary)?.category ?? prod.product_categories[0]?.category;
  // The three follow-up reads are independent: run them in parallel (one round trip instead of three).
  const [attrRes, relRes, similarRes] = await Promise.all([
    axisIds.length
      ? sb.from("attributes").select("id, name, name_ur, input_type, sort_order, attribute_options(id, value, label, label_ur, color_hex, sort_order)").in("id", axisIds)
      : Promise.resolve({ data: [] as never[] }),
    sb.from("related_products").select("related_product_id, kind, sort_order").eq("product_id", prod.id).order("sort_order"),
    primaryCat ? sb.rpc("catalog_search", { p_category_path: primaryCat.path, p_limit: 9, p_sort: "newest" }) : Promise.resolve({ data: [] }),
  ]);
  let axes: { id: string; name: string; name_ur: string | null; input_type: string; sort_order: number;
    options: { id: string; value: string; label: string | null; label_ur: string | null; color_hex: string | null; sort_order: number }[] }[] = [];
  if (axisIds.length) {
    const used = new Set(prod.product_variants.flatMap((v: { variant_attribute_values: { option_id: string | null }[] }) =>
      v.variant_attribute_values.map((a) => a.option_id)));
    axes = ((attrRes.data ?? []) as { id: string; name: string; name_ur: string | null; input_type: string; sort_order: number;
      attribute_options: { id: string; value: string; label: string | null; label_ur: string | null; color_hex: string | null; sort_order: number }[] | null }[])
      .map((a) => ({ ...a, options: (a.attribute_options ?? []).filter((o) => used.has(o.id)).sort((x, y) => x.sort_order - y.sort_order) }))
      .sort((x, y) => x.sort_order - y.sort_order || x.name.localeCompare(y.name));
  }
  let relatedIds = ((relRes.data ?? []) as { related_product_id: string }[]).map((r) => r.related_product_id);
  if (relatedIds.length < 4) {
    relatedIds = [...new Set([...relatedIds, ...((similarRes.data ?? []) as { product_id: string }[]).map((r) => r.product_id)])]
      .filter((id) => id !== prod.id).slice(0, 8);
  }

  const gallery = prod.product_media
    .filter((m: { role: string; media: MediaRef | null }) => m.role === "gallery" && m.media)
    .sort((a: { is_primary: boolean; sort_order: number }, b: { is_primary: boolean; sort_order: number }) =>
      Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)
    .map((m: { media: MediaRef }) => m.media);
  const documents = prod.product_media.filter((m: { role: string; media: MediaRef | null }) => m.role === "document" && m.media)
    .map((m: { media: MediaRef }) => m.media);

  const variants = [...prod.product_variants]
    .sort((a, b) => a.sort_order - b.sort_order || a.sku.localeCompare(b.sku))
    .map((v) => ({
      id: v.id as string, sku: v.sku as string, name: v.name as string | null,
      price: v.discount_price !== null ? Number(v.discount_price) : v.retail_price !== null ? Number(v.retail_price) : null,
      compareAt: v.discount_price !== null && v.retail_price !== null ? Number(v.retail_price) : null,
      availability: v.availability as string, isDefault: v.is_default as boolean,
      unit: v.unit as { code: string; name: string; name_ur: string | null } | null,
      options: Object.fromEntries(v.variant_attribute_values.map((a: { attribute_id: string; option_id: string }) => [a.attribute_id, a.option_id])) as Record<string, string>,
      images: v.variant_media.sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order).map((m: { media: MediaRef }) => m.media).filter(Boolean) as MediaRef[],
      tiers: (v.variant_price_tiers ?? []).map((t: { min_quantity: string; unit_price: string }) => ({ min: Number(t.min_quantity), price: Number(t.unit_price) })),
    }));

  const attributeSpecs = prod.product_attribute_values
    .filter((v: { attribute: { show_in_specs: boolean } | null }) => v.attribute?.show_in_specs)
    .map((v: {
      attribute: { name: string; name_ur: string | null; sort_order: number; input_type: string; unit: { code: string } | null };
      option: { value: string; label: string | null; label_ur: string | null } | null;
      value_text: string | null; value_number: string | null; value_number_max: string | null; value_bool: boolean | null;
    }) => {
      const unit = v.attribute.unit?.code ? ` ${v.attribute.unit.code}` : "";
      const value = v.option ? (v.option.label ?? v.option.value)
        : v.value_bool !== null ? (v.value_bool ? "Yes" : "No")
        : v.value_number !== null ? `${Number(v.value_number)}${v.value_number_max !== null ? `–${Number(v.value_number_max)}` : ""}${unit}`
        : v.value_text ?? "";
      return { label: v.attribute.name, label_ur: v.attribute.name_ur, value, value_ur: v.option?.label_ur ?? null, sort: v.attribute.sort_order };
    });
  // merge multi-select values for the same attribute
  const specMap = new Map<string, { label: string; label_ur: string | null; value: string; value_ur: string | null; sort: number }>();
  for (const s of attributeSpecs) {
    const prev = specMap.get(s.label);
    specMap.set(s.label, prev ? { ...prev, value: `${prev.value}, ${s.value}` } : s);
  }

  return {
    id: prod.id as string, slug: prod.slug as string, name: prod.name as string, name_ur: prod.name_ur as string | null,
    productType: prod.product_type as string, model: prod.model_number as string | null, partNumber: prod.manufacturer_part_number as string | null,
    shortDescription: prod.short_description as string | null, shortDescription_ur: prod.short_description_ur as string | null,
    description: prod.description as string | null, description_ur: prod.description_ur as string | null,
    specifications: [...specMap.values()].sort((a, b) => a.sort - b.sort)
      .concat((prod.specifications ?? []).map((s: { label: string; label_ur?: string; value: string }) => ({ label: s.label, label_ur: s.label_ur ?? null, value: s.value, value_ur: null, sort: 999 }))),
    warranty: prod.warranty_text as string | null, warranty_ur: prod.warranty_text_ur as string | null,
    compatibilityNotes: prod.compatibility_notes as string | null,
    compatibility: (prod.product_compatibility ?? []).map((c: { notes: string | null; model: { appliance_type: string; model_number: string; name: string | null; brand: { name: string } | null } }) => ({
      notes: c.notes, type: c.model.appliance_type, model: c.model.model_number, name: c.model.name, brand: c.model.brand?.name ?? null,
    })),
    safety: prod.requires_professional_installation as boolean,
    videos: (prod.video_urls ?? []) as string[],
    priceMode: prod.price_mode as string,
    brand: prod.brand as { id: string; name: string; name_ur: string | null; slug: string } | null,
    unit: prod.unit as { code: string; name: string; name_ur: string | null } | null,
    categories: prod.product_categories.map((c: { is_primary: boolean; category: { id: string; path: string; name: string; name_ur: string | null } }) => ({ ...c.category, isPrimary: c.is_primary })),
    primaryCategory: primaryCat as { id: string; path: string; name: string; name_ur: string | null } | null,
    gallery: gallery as MediaRef[],
    documents: documents as MediaRef[],
    variants,
    axes,
    relatedIds,
    isFeatured: prod.is_featured as boolean, isNew: prod.is_new_arrival as boolean,
    updatedAt: prod.updated_at as string,
  };
}

/** Minimal comparison data for up to 4 products. */
export async function getCompareData(ids: string[]) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products);
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 4);
  const cards = await getProductCards(clean);
  const details = await Promise.all(cards.map((c) => getProduct(c.slug)));
  return cards.map((c, i) => ({ card: c, detail: details[i] }));
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------
export async function getServices() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.services, TAG.media);
  const sb = createPublicClient();
  const { data, error } = await sb
    .from("services")
    .select("id, slug, name, name_ur, summary, summary_ur, description, description_ur, inspection_requirements, process_steps, pricing_mode, price_from, inspection_fee, pricing_note, offers_shop_repair, offers_home_visit, is_safety_critical, safety_notice, sort_order, image_media_id, category:service_categories(id, slug, name, name_ur, sort_order)")
    .order("sort_order").order("name");
  if (error) fail("services", error);
  const media = await fetchMedia((data ?? []).map((s) => s.image_media_id).filter(Boolean));
  return (data ?? []).map((s) => ({ ...s, image: s.image_media_id ? media[s.image_media_id] ?? null : null }));
}
export type PublicService = Awaited<ReturnType<typeof getServices>>[number];

export async function getService(slug: string) {
  const all = await getServices();
  return all.find((s) => s.slug === slug) ?? null;
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
export type PageSection = { id: string; type: string; config: Record<string, unknown>; is_visible: boolean };
export type PublishedPage = {
  id: string; slug: string; title: string; template: string; isHome: boolean; isLegal: boolean; legalApproved: boolean;
  publishedAt: string | null; sections: PageSection[]; title_ur: string | null; description_ur: string | null;
  seo: { title?: string; description?: string; noindex?: boolean; og_media_id?: string | null } | null;
};

async function loadPublishedPage(filter: { slug?: string; home?: boolean }): Promise<PublishedPage | null> {
  const sb = createPublicClient();
  let q = sb.from("pages").select("id, slug, title, template, is_home, is_legal, legal_approved, published_revision_id, published_at");
  q = filter.home ? q.eq("is_home", true) : q.eq("slug", filter.slug!);
  const { data: page, error } = await q.maybeSingle();
  if (error) fail("page", error);
  if (!page?.published_revision_id) return null;
  const { data: rev, error: e2 } = await sb.from("page_revisions").select("snapshot").eq("id", page.published_revision_id).maybeSingle();
  if (e2) fail("page revision", e2);
  if (!rev) return null;
  const { data: seoRows } = await sb.from("seo_metadata").select("locale, title, description, noindex, og_media_id").eq("entity_type", "page").eq("entity_id", page.id);
  const seo = seoRows?.find((r) => r.locale === "en") ?? null;
  const seoUr = seoRows?.find((r) => r.locale === "ur") ?? null;
  const snap = rev.snapshot as { title: string; template: string; sections: PageSection[] };
  return {
    id: page.id, slug: page.slug, title: snap.title ?? page.title, template: snap.template ?? page.template,
    isHome: page.is_home, isLegal: page.is_legal, legalApproved: page.legal_approved, publishedAt: page.published_at,
    sections: (snap.sections ?? []).filter((s) => s.is_visible !== false),
    title_ur: seoUr?.title ?? null, description_ur: seoUr?.description ?? null,
    seo: seo ? { title: seo.title ?? undefined, description: seo.description ?? undefined, noindex: seo.noindex, og_media_id: seo.og_media_id } : null,
  };
}

export async function getPage(slug: string) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.pages, TAG.page(slug));
  return loadPublishedPage({ slug });
}

export async function getHomePage() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.pages, TAG.page("__home__"));
  return loadPublishedPage({ home: true });
}

export async function getPublishedPageSlugs() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.pages);
  const sb = createPublicClient();
  const { data } = await sb.from("pages").select("id, slug, title, is_home, is_legal, published_at").eq("status", "published").not("published_revision_id", "is", null);
  const rows = data ?? [];
  const { data: ur } = rows.length
    ? await sb.from("seo_metadata").select("entity_id, title").eq("entity_type", "page").eq("locale", "ur").in("entity_id", rows.map((r) => r.id))
    : { data: [] as { entity_id: string; title: string | null }[] };
  const urTitle = new Map((ur ?? []).map((r) => [r.entity_id, r.title]));
  return rows.map((r) => ({ ...r, title_ur: urTitle.get(r.id) ?? null }));
}

// ---------------------------------------------------------------------------
// Content: testimonials, faqs, banners, galleries, blog
// ---------------------------------------------------------------------------
export async function getTestimonials(limit = 12) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.content);
  const sb = createPublicClient();
  const { data } = await sb.from("testimonials").select("id, author_name, author_title, body, body_ur, rating").order("sort_order").limit(limit);
  return data ?? [];
}

export async function getFaqs(scope: "general" | "service" | "product" | "category" = "general", scopeId?: string, limit = 50) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.content);
  const sb = createPublicClient();
  let q = sb.from("faqs").select("id, question, question_ur, answer, answer_ur").eq("scope", scope).order("sort_order").limit(limit);
  q = scopeId ? q.eq("scope_id", scopeId) : q.is("scope_id", null);
  const { data } = await q;
  return data ?? [];
}

export async function getBanners(placement: "home_hero" | "promo" | "category" | "announcement") {
  "use cache";
  cacheLife("minutes"); // scheduled banners start/stop on time
  cacheTag(TAG.content, TAG.media);
  const sb = createPublicClient();
  const { data } = await sb
    .from("banners")
    .select("id, title, title_ur, subtitle, subtitle_ur, link_url, button_label, button_label_ur, image_media_id, mobile_image_media_id")
    .eq("placement", placement).order("sort_order");
  const media = await fetchMedia((data ?? []).flatMap((b) => [b.image_media_id, b.mobile_image_media_id]).filter(Boolean));
  return (data ?? []).map((b) => ({ ...b, image: b.image_media_id ? media[b.image_media_id] ?? null : null }));
}

export async function getGalleries() {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.content, TAG.media);
  const sb = createPublicClient();
  const { data } = await sb
    .from("galleries")
    .select("id, slug, title, title_ur, description, gallery_items(caption, caption_ur, sort_order, media(" + MEDIA_COLUMNS + "))")
    .order("created_at", { ascending: false });
  type Item = { caption: string | null; caption_ur: string | null; sort_order: number; media: MediaRef | null };
  type Row = { id: string; slug: string; title: string; title_ur: string | null; description: string | null; gallery_items: Item[] | null };
  return ((data ?? []) as unknown as Row[]).map((g) => ({
    id: g.id, slug: g.slug, title: g.title, title_ur: g.title_ur, description: g.description,
    items: [...(g.gallery_items ?? [])].filter((i) => i.media).sort((a, b) => a.sort_order - b.sort_order) as
      { caption: string | null; caption_ur: string | null; sort_order: number; media: MediaRef }[],
  }));
}

export async function getBlogPosts(kind: "all" | "article" | "buying_guide" = "all", limit = 24) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.blog, TAG.media);
  const sb = createPublicClient();
  let q = sb.from("blog_posts").select("id, slug, kind, title, title_ur, excerpt, excerpt_ur, cover_media_id, published_at")
    .order("published_at", { ascending: false }).limit(limit);
  if (kind !== "all") q = q.eq("kind", kind);
  const { data } = await q;
  const media = await fetchMedia((data ?? []).map((p) => p.cover_media_id).filter(Boolean));
  return (data ?? []).map((p) => ({ ...p, cover: p.cover_media_id ? media[p.cover_media_id] ?? null : null }));
}

export async function getBlogPost(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.blog, TAG.media);
  const sb = createPublicClient();
  const { data } = await sb
    .from("blog_posts")
    .select("id, slug, kind, title, title_ur, excerpt, excerpt_ur, body, body_ur, cover_media_id, published_at, updated_at")
    .eq("slug", slug).maybeSingle();
  if (!data) return null;
  const media = data.cover_media_id ? await fetchMedia([data.cover_media_id]) : {};
  return { ...data, cover: data.cover_media_id ? media[data.cover_media_id] ?? null : null };
}

// ---------------------------------------------------------------------------
// Forms, redirects, sitemap
// ---------------------------------------------------------------------------
export async function getForm(key: string) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.forms);
  const sb = createPublicClient();
  const { data } = await sb
    .from("forms")
    .select("id, key, name, description, success_message, form_fields(key, type, label, label_ur, description, placeholder, is_required, options, sort_order)")
    .eq("key", key).maybeSingle();
  if (!data) return null;
  return { ...data, fields: [...(data.form_fields ?? [])].sort((a, b) => a.sort_order - b.sort_order) };
}

export async function getRedirect(path: string) {
  "use cache";
  cacheLife("max");
  cacheTag(TAG.redirects);
  const sb = createPublicClient();
  const { data } = await sb.from("redirects").select("to_path, status_code").eq("from_path", path).maybeSingle();
  return data;
}

export async function getSitemapData() {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products, TAG.categories, TAG.brands, TAG.services, TAG.pages, TAG.blog);
  const sb = createPublicClient();
  const [products, categories, brands, services, pages, posts] = await Promise.all([
    sb.from("products").select("slug, updated_at").limit(50000),
    sb.from("categories").select("path, updated_at"),
    sb.from("brands").select("slug, updated_at"),
    sb.from("services").select("slug, updated_at"),
    sb.from("pages").select("slug, is_home, published_at").not("published_revision_id", "is", null),
    sb.from("blog_posts").select("slug, updated_at"),
  ]);
  const { data: noindex } = await sb.from("seo_metadata").select("entity_type, entity_id").eq("noindex", true);
  return {
    products: products.data ?? [], categories: categories.data ?? [], brands: brands.data ?? [],
    services: services.data ?? [], pages: pages.data ?? [], posts: posts.data ?? [], noindex: noindex ?? [],
  };
}

/**
 * Params for generateStaticParams. Every published item (up to 1,000 per type) is prerendered at build time
 * so storefront navigation is served as static HTML; anything published later renders on its first visit and
 * is cached from then on. Cache Components requires at least one entry, so an empty catalog returns a
 * placeholder that 404s.
 */
export async function getStaticSlugs(kind: "products" | "brands" | "services" | "blog" | "pages" | "categories", limit = 1000): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.products, TAG.brands, TAG.services, TAG.blog, TAG.pages, TAG.categories);
  const sb = createPublicClient();
  const table = { products: "products", brands: "brands", services: "services", blog: "blog_posts", pages: "pages", categories: "categories" }[kind];
  const col = kind === "categories" ? "path" : "slug";
  let q = sb.from(table).select(col as "*").limit(limit);
  if (kind === "pages") q = q.eq("is_home", false).not("published_revision_id", "is", null);
  const { data } = await q;
  const list = ((data ?? []) as unknown as Record<string, string>[]).map((r) => r[col]).filter(Boolean);
  return list.length ? list : ["__placeholder__"];
}
