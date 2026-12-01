import { NextResponse, type NextRequest } from "next/server";
import { can, getStaff } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/utils/csv";

/** CSV exports. Each kind requires its own permission; data is read with the user's session (RLS applies). */
export async function GET(_: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const staff = await getStaff();
  if (!staff || !staff.isActive) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const sb = await createClient();
  let csv: string;

  if (kind === "products") {
    if (!can(staff, "products.manage", "data.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const withCosts = can(staff, "products.view_costs");
    const { data } = await sb.from("product_variants")
      .select("sku, barcode, retail_price, discount_price, availability, is_active, archived_at, product:products(name, name_ur, slug, product_type, status, price_mode, model_number, brand:brands(name), product_categories(is_primary, category:categories(path))), variant_attribute_values(attribute:attributes(name), option:attribute_options(value)), variant_private(purchase_cost, wholesale_price)")
      .order("sku").limit(50000);
    type V = { sku: string; barcode: string | null; retail_price: string | null; discount_price: string | null; availability: string; is_active: boolean; archived_at: string | null;
      product: { name: string; name_ur: string | null; slug: string; product_type: string; status: string; price_mode: string; model_number: string | null; brand: { name: string } | null; product_categories: { is_primary: boolean; category: { path: string } }[] };
      variant_attribute_values: { attribute: { name: string }; option: { value: string } | null }[]; variant_private: { purchase_cost: string | null; wholesale_price: string | null } | null };
    const rows = ((data ?? []) as unknown as V[]).map((v) => ({
      name: v.product.name, name_ur: v.product.name_ur, slug: v.product.slug, sku: v.sku, barcode: v.barcode,
      options: v.variant_attribute_values.map((a) => `${a.attribute.name}: ${a.option?.value ?? ""}`).join("; "),
      price: v.retail_price, sale_price: v.discount_price, price_mode: v.product.price_mode, availability: v.availability,
      category_path: v.product.product_categories.find((c) => c.is_primary)?.category.path ?? v.product.product_categories[0]?.category.path ?? "",
      brand: v.product.brand?.name, model_number: v.product.model_number, type: v.product.product_type, status: v.product.status,
      variant_active: v.archived_at ? "archived" : v.is_active ? "yes" : "no",
      ...(withCosts ? { purchase_cost: v.variant_private?.purchase_cost, wholesale_price: v.variant_private?.wholesale_price } : {}),
    }));
    csv = toCsv(rows, ["name", "name_ur", "slug", "sku", "barcode", "options", "price", "sale_price", "price_mode", "availability", "category_path", "brand", "model_number", "type", "status", "variant_active", ...(withCosts ? ["purchase_cost", "wholesale_price"] : [])]);
  } else if (kind === "customers") {
    if (!can(staff, "customers.manage") || !can(staff, "data.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { data } = await sb.from("customers").select("name, phone, whatsapp, email, address, created_at").order("created_at").limit(50000);
    csv = toCsv(data ?? [], ["name", "phone", "whatsapp", "email", "address", "created_at"]);
  } else if (kind === "enquiries") {
    if (!can(staff, "enquiries.view") || !can(staff, "data.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { data } = await sb.from("enquiries").select("reference, type, status, name, phone, email, message, created_at").order("created_at").limit(50000);
    csv = toCsv(data ?? [], ["reference", "type", "status", "name", "phone", "email", "message", "created_at"]);
  } else if (kind === "stock") {
    if (!can(staff, "inventory.view", "inventory.manage") || !can(staff, "data.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { data } = await sb.from("inventory_balances").select("quantity, reserved, reorder_threshold, location:inventory_locations(name), variant:product_variants(sku, product:products(name))").limit(50000);
    csv = toCsv(((data ?? []) as unknown as { quantity: number; reserved: number; reorder_threshold: number; location: { name: string }; variant: { sku: string; product: { name: string } } }[])
      .map((b) => ({ product: b.variant.product.name, sku: b.variant.sku, location: b.location.name, quantity: b.quantity, reserved: b.reserved, reorder_threshold: b.reorder_threshold })),
      ["product", "sku", "location", "quantity", "reserved", "reorder_threshold"]);
  } else {
    return NextResponse.json({ error: "Unknown export" }, { status: 404 });
  }

  await sb.rpc("write_audit", { p_action: `export.${kind}`, p_entity_type: "export", p_entity_id: kind, p_details: {} });
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
