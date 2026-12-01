"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseCsv } from "@/lib/utils/csv";
import { slugify } from "@/lib/utils/format";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

export type ImportRow = { line: number; name: string; slug: string; sku: string; price: string; category: string; brand: string; action: "create" | "update" | "error"; message?: string };

const rowSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(200),
  sku: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,59}$/, "invalid SKU"),
  slug: z.string().trim().optional(),
  price: z.string().trim().optional().refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) >= 0), "price must be a number"),
  sale_price: z.string().trim().optional().refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) >= 0), "sale_price must be a number"),
  category_path: z.string().trim().optional(),
  brand: z.string().trim().optional(),
  model_number: z.string().trim().max(80).optional(),
  description: z.string().max(10000).optional(),
  name_ur: z.string().max(200).optional(),
});

/**
 * Simple product import: one row = one product with one SKU. Existing SKUs update the price only.
 * New products are always created as DRAFTS so nothing appears on the website until reviewed.
 * `dryRun` validates and reports what would happen without writing anything.
 */
export async function importProducts(csvText: string, dryRun: boolean): Promise<{ ok: true; rows: ImportRow[]; created: number; updated: number } | { ok: false; error: string }> {
  const auth = await authorize("products.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  if (csvText.length > 5_000_000) return { ok: false, error: "File too large (max 5 MB)." };
  const raw = parseCsv(csvText);
  if (!raw.length) return { ok: false, error: "No rows found. The first line must be the column names." };
  if (raw.length > 2000) return { ok: false, error: "Import at most 2,000 rows at a time." };
  if (!("name" in raw[0]) || !("sku" in raw[0])) return { ok: false, error: "Required columns: name, sku (optional: slug, price, sale_price, category_path, brand, model_number, description, name_ur)." };

  const sb = await createClient();
  const [{ data: cats }, { data: brands }, { data: existing }] = await Promise.all([
    sb.from("categories").select("id, path"), sb.from("brands").select("id, name"),
    sb.from("product_variants").select("id, sku, product_id, product:products(price_mode)").in("sku", raw.map((r) => r.sku).filter(Boolean).slice(0, 2000)),
  ]);
  const catByPath = new Map((cats ?? []).map((c) => [c.path, c.id]));
  const brandByName = new Map((brands ?? []).map((b) => [b.name.toLowerCase(), b.id]));
  const bySku = new Map((existing ?? []).map((v) => [v.sku.toLowerCase(), v]));
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let created = 0, updated = 0;

  for (let i = 0; i < raw.length; i++) {
    const p = rowSchema.safeParse(raw[i]);
    const base = { line: i + 2, name: raw[i].name ?? "", slug: raw[i].slug ?? "", sku: raw[i].sku ?? "", price: raw[i].price ?? "", category: raw[i].category_path ?? "", brand: raw[i].brand ?? "" };
    if (!p.success) { rows.push({ ...base, action: "error", message: p.error.issues[0].message }); continue; }
    const d = p.data;
    if (seen.has(d.sku.toLowerCase())) { rows.push({ ...base, action: "error", message: "duplicate SKU in file" }); continue; }
    seen.add(d.sku.toLowerCase());
    const catId = d.category_path ? catByPath.get(d.category_path.toLowerCase()) : undefined;
    if (d.category_path && !catId) { rows.push({ ...base, action: "error", message: `unknown category "${d.category_path}"` }); continue; }
    const brandId = d.brand ? brandByName.get(d.brand.toLowerCase()) : undefined;
    if (d.brand && !brandId) { rows.push({ ...base, action: "error", message: `unknown brand "${d.brand}" (create it first)` }); continue; }
    if (d.sale_price && (!d.price || Number(d.sale_price) >= Number(d.price))) { rows.push({ ...base, action: "error", message: "sale_price must be lower than price" }); continue; }

    const ex = bySku.get(d.sku.toLowerCase());
    if (ex) {
      if (!dryRun) {
        const { error } = await sb.from("product_variants").update({ retail_price: d.price ? Number(d.price) : null, discount_price: d.sale_price ? Number(d.sale_price) : null }).eq("id", ex.id);
        if (error) { rows.push({ ...base, action: "error", message: await friendlyDbError(error) }); continue; }
      }
      rows.push({ ...base, action: "update", message: "price updated" }); updated++;
      continue;
    }
    const slug = slugify(d.slug || d.name) || `product-${d.sku.toLowerCase()}`;
    if (!dryRun) {
      const { data: pid, error } = await sb.rpc("save_product", { p: {
        slug, name: d.name, name_ur: d.name_ur ?? null, product_type: "simple", brand_id: brandId ?? null, model_number: d.model_number ?? null,
        description: d.description ? `<p>${d.description.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!)}</p>` : null,
        price_mode: "fixed", status: "draft", category_ids: catId ? [catId] : [],
      } });
      if (error) { rows.push({ ...base, slug, action: "error", message: await friendlyDbError(error) }); continue; }
      const { error: e2 } = await sb.rpc("save_variant", { p: { product_id: pid, sku: d.sku, retail_price: d.price ?? "", discount_price: d.sale_price ?? "", is_default: true, attributes: [] } });
      if (e2) { await sb.from("products").delete().eq("id", pid).eq("status", "draft"); rows.push({ ...base, slug, action: "error", message: await friendlyDbError(e2) }); continue; }
    }
    rows.push({ ...base, slug, action: "create" }); created++;
  }
  if (!dryRun) { updateTag(TAG.products); await sb.rpc("write_audit", { p_action: "import.products", p_entity_type: "import", p_entity_id: null, p_details: { created, updated } }); }
  return { ok: true, rows, created, updated };
}
