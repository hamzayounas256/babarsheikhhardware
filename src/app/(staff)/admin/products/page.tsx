import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage } from "@/components/admin/page";
import { buttonClass, Input, Select } from "@/components/ui";
import { ProductTable, type ProductRow } from "./product-table";

const PER = 40;

export default async function ProductsAdminPage({ searchParams }: PageProps<"/admin/products">) {
  await requirePermission("products.manage");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const status = ["draft", "published", "archived"].includes(String(sp.status)) ? String(sp.status) : "";
  const type = ["simple", "variable", "spare_part", "quote_only"].includes(String(sp.type)) ? String(sp.type) : "";
  const page = Math.max(Number(sp.page) || 1, 1);

  const sb = await createClient();
  let query = sb.from("products")
    .select("id, name, slug, status, product_type, price_mode, updated_at, brand:brands(name), product_variants(sku, retail_price, discount_price, availability, archived_at), product_media(is_primary, media(storage_path))", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PER, page * PER - 1);
  if (status) query = query.eq("status", status);
  if (type) query = query.eq("product_type", type);
  if (q) {
    const term = q.replace(/[%,()]/g, "");
    // name/slug/model match, plus SKU match through variants
    const { data: bySku } = await sb.from("product_variants").select("product_id").ilike("sku", `%${term}%`).limit(200);
    const ids = [...new Set((bySku ?? []).map((r) => r.product_id))];
    query = query.or([`name.ilike.%${term}%`, `slug.ilike.%${term}%`, `model_number.ilike.%${term}%`, ...(ids.length ? [`id.in.(${ids.join(",")})`] : [])].join(","));
  }
  const { data, count } = await query;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER));
  const link = (p: number) => `/admin/products?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(type && { type }), page: String(p) })}`;

  return (
    <AdminPage title="Products" description="Every product and its variants. Drafts and archived products never appear on the website."
      actions={<Link href="/admin/products/new" className={buttonClass("accent")}>Add product</Link>}>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Search name, SKU, model…" className="max-w-xs" />
        <label htmlFor="status" className="sr-only">Status</label>
        <Select id="status" name="status" defaultValue={status} className="w-40">
          <option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option>
        </Select>
        <label htmlFor="type" className="sr-only">Type</label>
        <Select id="type" name="type" defaultValue={type} className="w-40">
          <option value="">All types</option><option value="simple">Simple</option><option value="variable">With variants</option><option value="spare_part">Spare part</option><option value="quote_only">Quote only</option>
        </Select>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <ProductTable rows={(data ?? []) as unknown as ProductRow[]} />
      <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
        {page > 1 && <Link href={link(page - 1)} className={buttonClass("outline", "sm")}>Previous</Link>}
        <span>Page {page} of {pages} · {count ?? 0} products</span>
        {page < pages && <Link href={link(page + 1)} className={buttonClass("outline", "sm")}>Next</Link>}
      </nav>
    </AdminPage>
  );
}
