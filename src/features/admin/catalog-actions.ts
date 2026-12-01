"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { sanitizeHtml } from "@/lib/security/sanitize";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

type R = { ok: true; id?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens").max(100);
const optText = (max = 300) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const optUuid = z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)).transform((v) => v || null);
const fe = (e: z.ZodError) => Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message]));

function tagsCatalog() {
  updateTag(TAG.products); updateTag(TAG.categories); updateTag(TAG.menus);
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
const categorySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120), name_ur: optText(120), slug,
  parent_id: optUuid, description: optText(3000), description_ur: optText(3000),
  image_media_id: optUuid, banner_media_id: optUuid, status: z.enum(["draft", "published", "archived"]), sort_order: z.coerce.number().int().default(0),
});

export async function saveCategory(id: string | null, input: unknown): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = categorySchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fe(p.error) };
  const sb = await createClient();
  const q = id ? sb.from("categories").update(p.data).eq("id", id).select("id").single() : sb.from("categories").insert(p.data).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: await friendlyDbError(error) };
  await sb.rpc("write_audit", { p_action: id ? "category.update" : "category.create", p_entity_type: "category", p_entity_id: data.id, p_details: {} });
  tagsCatalog();
  return { ok: true, id: data.id };
}

export async function deleteCategory(id: string): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { count: kids } = await sb.from("categories").select("id", { count: "exact", head: true }).eq("parent_id", id);
  if (kids) return { ok: false, error: "Move or delete its subcategories first, or archive it instead." };
  const { error } = await sb.from("categories").delete().eq("id", id);
  if (error) return { ok: false, error: error.code === "23503" ? "Products are still in this category. Archive it instead." : await friendlyDbError(error) };
  tagsCatalog();
  return { ok: true };
}

export async function moveCategory(id: string, parentId: string | null): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("categories").update({ parent_id: parentId }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  tagsCatalog();
  return { ok: true };
}

export async function setCategoryAttributes(categoryId: string, attributeIds: string[]): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const ids = z.array(z.string().uuid()).max(100).safeParse(attributeIds);
  if (!ids.success) return { ok: false, error: "Invalid attributes." };
  const sb = await createClient();
  await sb.from("category_attributes").delete().eq("category_id", categoryId);
  if (ids.data.length) {
    const { error } = await sb.from("category_attributes").insert(ids.data.map((a, i) => ({ category_id: categoryId, attribute_id: a, sort_order: i })));
    if (error) return { ok: false, error: await friendlyDbError(error) };
  }
  updateTag(TAG.attributes);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Attributes & options
// ---------------------------------------------------------------------------
const attributeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80), name_ur: optText(80),
  key: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{0,60}$/, "Lowercase letters, numbers and underscores; start with a letter"),
  input_type: z.enum(["text", "number", "decimal", "boolean", "select", "multiselect", "color", "measurement", "range"]),
  unit_id: optUuid, group_id: optUuid,
  is_required: z.boolean(), is_filterable: z.boolean(), is_searchable: z.boolean(), is_variant_axis: z.boolean(),
  show_on_card: z.boolean(), show_in_specs: z.boolean(), sort_order: z.coerce.number().int().default(0),
});

export async function saveAttribute(id: string | null, input: unknown): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = attributeSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fe(p.error) };
  const sb = await createClient();
  const q = id ? sb.from("attributes").update(p.data).eq("id", id).select("id").single() : sb.from("attributes").insert(p.data).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.attributes); updateTag(TAG.products);
  return { ok: true, id: data.id };
}

export async function deleteAttribute(id: string): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { count } = await sb.from("variant_attribute_values").select("variant_id", { count: "exact", head: true }).eq("attribute_id", id);
  if (count) return { ok: false, error: `This attribute defines ${count} product variant(s). Remove it from those variants first.` };
  const { error } = await sb.from("attributes").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.attributes); updateTag(TAG.products);
  return { ok: true };
}

const optionSchema = z.object({
  value: z.string().trim().min(1, "Value is required").max(80), label: optText(80), label_ur: optText(80),
  color_hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable().or(z.literal("").transform(() => null)),
});

export async function saveOption(attributeId: string, id: string | null, input: unknown): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = optionSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const q = id
    ? sb.from("attribute_options").update(p.data).eq("id", id).select("id").single()
    : sb.from("attribute_options").insert({ ...p.data, attribute_id: attributeId, sort_order: 999 }).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.attributes); updateTag(TAG.products);
  return { ok: true, id: data.id };
}

export async function deleteOption(id: string): Promise<R> {
  const auth = await authorize("categories.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { count } = await sb.from("variant_attribute_values").select("variant_id", { count: "exact", head: true }).eq("option_id", id);
  if (count) return { ok: false, error: `Used by ${count} variant(s). Change those variants first.` };
  const { error } = await sb.from("attribute_options").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.attributes); updateTag(TAG.products);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
const productSchema = z.object({
  id: optUuid, slug, name: z.string().trim().min(1, "Product name is required").max(200), name_ur: optText(200),
  product_type: z.enum(["simple", "variable", "spare_part", "quote_only"]), brand_id: optUuid,
  model_number: optText(80), manufacturer_part_number: optText(80),
  short_description: optText(500), short_description_ur: optText(500),
  description: optText(100000), description_ur: optText(100000),
  specifications: z.array(z.object({ label: z.string().trim().min(1).max(80), label_ur: optText(80), value: z.string().trim().min(1).max(300) })).max(60).default([]),
  warranty_text: optText(1000), warranty_text_ur: optText(1000), compatibility_notes: optText(3000),
  requires_professional_installation: z.boolean().default(false),
  video_urls: z.array(z.string().trim().regex(/^https:\/\/[^\s<>"']+$/, "Video links must start with https://")).max(10).default([]),
  price_mode: z.enum(["fixed", "request_quote"]), selling_unit_id: optUuid,
  is_featured: z.boolean().default(false), is_new_arrival: z.boolean().default(false),
  status: z.enum(["draft", "published", "archived"]),
  category_ids: z.array(z.string().uuid()).max(30).default([]), primary_category_id: optUuid,
  aliases: z.array(z.object({ alias: z.string().trim().max(120), kind: z.enum(["roman_urdu", "urdu", "english", "misspelling"]).default("roman_urdu") })).max(50).default([]),
  attribute_values: z.array(z.object({
    attribute_id: z.string().uuid(), option_ids: z.array(z.string().uuid()).optional(),
    value_text: optText(300), value_number: z.union([z.number(), z.string()]).optional().nullable(),
    value_number_max: z.union([z.number(), z.string()]).optional().nullable(), value_bool: z.boolean().optional().nullable(),
  })).max(100).default([]),
  related: z.array(z.object({ product_id: z.string().uuid(), kind: z.enum(["related", "similar", "accessory"]).default("related") })).max(40).default([]),
  compatibility: z.array(z.object({ appliance_model_id: z.string().uuid(), is_verified: z.boolean().default(false), notes: optText(300) })).max(200).default([]),
});

export async function saveProduct(input: unknown): Promise<R & { slug?: string }> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = productSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fe(p.error) };
  const d = { ...p.data, description: d2(p.data.description), description_ur: d2(p.data.description_ur) };
  const sb = await createClient();
  const { data: oldRow } = d.id ? await sb.from("products").select("slug").eq("id", d.id).maybeSingle() : { data: null };
  const { data, error } = await sb.rpc("save_product", { p: d });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.products); updateTag(TAG.product(d.slug));
  // drop cached copies of this exact product URL (see invalidatePage in cms-actions)
  for (const path of [`/en/products/${d.slug}`, `/ur/products/${d.slug}`]) revalidatePath(path); // internal (rewritten) paths
  if (oldRow?.slug && oldRow.slug !== d.slug) {
    updateTag(TAG.product(oldRow.slug)); updateTag(TAG.redirects);
    for (const path of [`/en/products/${oldRow.slug}`, `/ur/products/${oldRow.slug}`]) revalidatePath(path);
  }
  return { ok: true, id: data as string, slug: d.slug };
}
const d2 = (h: string | null) => (h ? sanitizeHtml(h) : null);

const variantSchema = z.object({
  id: optUuid, product_id: z.string().uuid(),
  sku: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,59}$/, "SKU: letters, numbers, . _ / - (max 60)"),
  barcode: optText(60), name: optText(120),
  retail_price: z.union([z.number(), z.string()]).optional().nullable(), discount_price: z.union([z.number(), z.string()]).optional().nullable(),
  purchase_cost: z.union([z.number(), z.string()]).optional().nullable(), wholesale_price: z.union([z.number(), z.string()]).optional().nullable(),
  selling_unit_id: optUuid, weight_kg: z.union([z.number(), z.string()]).optional().nullable(),
  track_inventory: z.boolean().default(true), availability: z.enum(["in_stock", "low_stock", "out_of_stock", "made_to_order", "discontinued"]).optional(),
  is_active: z.boolean().default(true), is_default: z.boolean().default(false), sort_order: z.coerce.number().int().default(0),
  attributes: z.array(z.object({ attribute_id: z.string().uuid(), option_id: z.string().uuid().or(z.literal("")) })).max(10).default([]),
  include_private: z.boolean().default(false),
});

const money = (v: unknown) => (v === "" || v === null || v === undefined ? "" : String(Math.round(Number(v) * 100) / 100));

export async function saveVariant(input: unknown): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = variantSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const v = p.data;
  for (const k of ["retail_price", "discount_price", "purchase_cost", "wholesale_price", "weight_kg"] as const) {
    if (v[k] !== "" && v[k] !== null && v[k] !== undefined && (!Number.isFinite(Number(v[k])) || Number(v[k]) < 0)) return { ok: false, error: `${k.replace("_", " ")} must be a positive number` };
  }
  const payload: Record<string, unknown> = {
    ...v, retail_price: money(v.retail_price), discount_price: money(v.discount_price), weight_kg: v.weight_kg === "" ? "" : v.weight_kg,
  };
  if (v.include_private) { payload.purchase_cost = money(v.purchase_cost); payload.wholesale_price = money(v.wholesale_price); }
  else { delete payload.purchase_cost; delete payload.wholesale_price; }
  delete payload.include_private;
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_variant", { p: payload });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.products);
  return { ok: true, id: data as string };
}

export async function archiveVariant(id: string, archived: boolean): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("product_variants").update(archived ? { archived_at: new Date().toISOString() } : { archived_at: null, is_active: true }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!archived) {
    // Re-touch the attribute rows so the trigger recomputes the combination signature (uniqueness re-checked).
    const { error: e2 } = await sb.from("variant_attribute_values").update({ value_text: null }).eq("variant_id", id);
    if (e2) {
      await sb.from("product_variants").update({ archived_at: new Date().toISOString() }).eq("id", id);
      return { ok: false, error: await friendlyDbError(e2) };
    }
  }
  updateTag(TAG.products);
  return { ok: true };
}

export async function setProductMedia(productId: string, items: { media_id: string; role: "gallery" | "document" }[]): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const parsed = z.array(z.object({ media_id: z.string().uuid(), role: z.enum(["gallery", "document"]) })).max(60).safeParse(items);
  if (!parsed.success) return { ok: false, error: "Invalid media list." };
  const sb = await createClient();
  await sb.from("product_media").delete().eq("product_id", productId);
  if (parsed.data.length) {
    let g = 0;
    const rows = parsed.data.map((m, i) => ({ product_id: productId, media_id: m.media_id, role: m.role, sort_order: i, is_primary: m.role === "gallery" && g++ === 0 }));
    const { error } = await sb.from("product_media").insert(rows);
    if (error) return { ok: false, error: await friendlyDbError(error) };
  }
  updateTag(TAG.products); updateTag(TAG.media);
  return { ok: true };
}

export async function setVariantMedia(variantId: string, mediaIds: string[]): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  await sb.from("variant_media").delete().eq("variant_id", variantId);
  if (mediaIds.length) {
    const { error } = await sb.from("variant_media").insert(mediaIds.slice(0, 20).map((m, i) => ({ variant_id: variantId, media_id: m, sort_order: i })));
    if (error) return { ok: false, error: await friendlyDbError(error) };
  }
  updateTag(TAG.products); updateTag(TAG.media);
  return { ok: true };
}

export async function duplicateProduct(id: string): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data, error } = await sb.rpc("duplicate_product", { p_product: id });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data as string };
}

export async function bulkSetProductStatus(ids: string[], status: "draft" | "published" | "archived"): Promise<{ ok: true; done: number; failed: string[] } | { ok: false; error: string }> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const failed: string[] = [];
  let done = 0;
  for (const id of ids.slice(0, 200)) {
    const { error } = await sb.from("products").update({ status }).eq("id", id);
    if (error) failed.push(await friendlyDbError(error)); else done++;
  }
  updateTag(TAG.products);
  return { ok: true, done, failed: [...new Set(failed)] };
}

export async function deleteDraftProduct(id: string): Promise<R> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from("products").delete({ count: "exact" }).eq("id", id).eq("status", "draft");
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Only draft products can be deleted. Archive published products instead." };
  updateTag(TAG.products);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// SEO metadata (products, categories, pages, services, brands, posts)
// ---------------------------------------------------------------------------
const seoSchema = z.object({
  title: optText(120), description: optText(320), noindex: z.boolean().default(false),
  canonical_url: z.string().trim().regex(/^https?:\/\/\S+$/).optional().nullable().or(z.literal("").transform(() => null)),
  og_media_id: optUuid,
});

export async function saveSeo(entityType: "product" | "category" | "page" | "service" | "brand" | "blog_post", entityId: string, input: unknown): Promise<R> {
  const auth = await authorize("seo.manage", "products.manage", "cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = seoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("seo_metadata").upsert({ entity_type: entityType, entity_id: entityId, locale: "en", ...p.data }, { onConflict: "entity_type,entity_id,locale" });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.products); updateTag(TAG.pages);
  return { ok: true };
}

/** Product picker for related products (staff can see drafts too). */
export async function searchProductsAdmin(q: string): Promise<{ id: string; name: string; status: string }[]> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return [];
  const term = q.trim().replace(/[%,()]/g, "").slice(0, 60);
  if (term.length < 2) return [];
  const sb = await createClient();
  const { data } = await sb.from("products").select("id, name, status").ilike("name", `%${term}%`).neq("status", "archived").order("name").limit(15);
  return data ?? [];
}
