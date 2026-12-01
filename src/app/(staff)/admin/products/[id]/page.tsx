import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLUMNS } from "@/lib/media";
import { AdminPage, StatusBadge } from "@/components/admin/page";
import type { PickedMedia } from "@/components/admin/fields";
import { ProductEditor, type EditorData } from "./product-editor";

export default async function ProductEditPage({ params }: PageProps<"/admin/products/[id]">) {
  const staff = await requirePermission("products.manage");
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const canCosts = can(staff, "products.view_costs");
  const canStock = can(staff, "inventory.view", "inventory.manage");
  const sb = await createClient();

  const [cats, brands, units, attrs, models] = await Promise.all([
    sb.from("categories").select("id, name, path, depth, status").order("path"),
    sb.from("brands").select("id, name").order("name"),
    sb.from("units").select("id, name, code").order("sort_order"),
    sb.from("attributes").select("id, name, input_type, is_variant_axis, sort_order, unit:units(code), attribute_options(id, value, sort_order)").order("sort_order").order("name"),
    sb.from("appliance_models").select("id, appliance_type, model_number, name, brand:brands(name)").order("appliance_type").order("model_number"),
  ]);

  let product: EditorData["product"] = null;
  let previews: Record<string, PickedMedia> = {};
  if (!isNew) {
    const { data: p, error: pErr } = await sb.from("products").select(
      "*, product_categories(category_id, is_primary), product_aliases(alias, kind), " +
      "product_attribute_values(attribute_id, option_id, value_text, value_number, value_number_max, value_bool), " +
      "product_media(media_id, role, sort_order, is_primary), related_products!related_products_product_id_fkey(related_product_id, kind, sort_order), " +
      "product_compatibility(appliance_model_id, is_verified, notes), " +
      "product_variants(id, sku, barcode, name, retail_price, discount_price, selling_unit_id, weight_kg, track_inventory, availability, is_active, is_default, sort_order, archived_at, variant_attribute_values(attribute_id, option_id))",
    ).eq("id", id).maybeSingle();
    if (pErr) throw new Error(`Could not load product: ${pErr.message}`);
    if (!p) notFound();
    product = p as unknown as NonNullable<EditorData["product"]>;
    const variantIds = product.product_variants.map((v) => v.id);
    const [priv, stock, relNames, seo] = await Promise.all([
      canCosts && variantIds.length ? sb.from("variant_private").select("variant_id, purchase_cost, wholesale_price").in("variant_id", variantIds) : Promise.resolve({ data: [] }),
      canStock && variantIds.length ? sb.from("inventory_balances").select("variant_id, quantity, reserved").in("variant_id", variantIds) : Promise.resolve({ data: [] }),
      product.related_products.length ? sb.from("products").select("id, name, status").in("id", product.related_products.map((r) => r.related_product_id)) : Promise.resolve({ data: [] }),
      sb.from("seo_metadata").select("title, description, noindex").eq("entity_type", "product").eq("entity_id", id).eq("locale", "en").maybeSingle(),
    ]);
    product.private = Object.fromEntries((priv.data ?? []).map((r) => [r.variant_id, r]));
    product.stock = (stock.data ?? []).reduce<Record<string, number>>((m, r) => ((m[r.variant_id] = (m[r.variant_id] ?? 0) + Number(r.quantity) - Number(r.reserved)), m), {});
    product.relatedNames = Object.fromEntries((relNames.data ?? []).map((r) => [r.id, `${r.name}${r.status !== "published" ? ` (${r.status})` : ""}`]));
    product.seo = seo.data ?? null;
    const mids = product.product_media.map((m) => m.media_id);
    if (mids.length) {
      const { data: media } = await sb.from("media").select(`${MEDIA_COLUMNS}, kind`).in("id", mids);
      previews = Object.fromEntries((media ?? []).map((m) => [m.id, m as PickedMedia]));
    }
  }

  return (
    <AdminPage title={isNew ? "New product" : product!.name} back={{ href: "/admin/products", label: "Products" }}
      actions={product ? <div className="flex items-center gap-3"><StatusBadge value={product.status} />{product.status === "published" && <Link href={`/products/${product.slug}`} target="_blank" className="text-sm font-semibold text-orange-strong hover:underline">View on website ↗</Link>}</div> : undefined}>
      <ProductEditor data={{
        product, previews, canCosts, canStock,
        categories: cats.data ?? [], brands: brands.data ?? [], units: units.data ?? [],
        attributes: (attrs.data ?? []) as unknown as EditorData["attributes"],
        models: (models.data ?? []) as unknown as EditorData["models"],
      }} />
    </AdminPage>
  );
}
