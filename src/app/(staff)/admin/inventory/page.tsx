import Link from "next/link";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatQty } from "@/lib/utils/format";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { buttonClass, Input } from "@/components/ui";
import { StockAdjust } from "./stock-adjust";

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  const staff = await requirePermission("inventory.view", "inventory.manage");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().replace(/[%,()]/g, "").slice(0, 60) : "";
  const low = sp.low === "1";
  const sb = await createClient();
  const canManage = can(staff, "inventory.manage");

  let vq = sb.from("product_variants")
    .select("id, sku, availability, track_inventory, product:products(id, name, status), variant_attribute_values(option:attribute_options(value)), unit:units(name), inventory_balances(location_id, quantity, reserved, reorder_threshold)")
    .is("archived_at", null).order("sku").limit(200);
  if (q) {
    const { data: prods } = await sb.from("products").select("id").ilike("name", `%${q}%`).limit(100);
    const ids = (prods ?? []).map((p) => p.id);
    vq = vq.or([`sku.ilike.%${q}%`, ...(ids.length ? [`product_id.in.(${ids.join(",")})`] : [])].join(","));
  }
  const [{ data: variants }, { data: locations }, { data: units }, { data: moves }] = await Promise.all([
    vq,
    sb.from("inventory_locations").select("id, name, is_default").eq("is_active", true).order("name"),
    sb.from("units").select("id, name").order("sort_order"),
    sb.from("inventory_transactions").select("id, quantity_delta, balance_after, movement_type, note, created_at, variant:product_variants(sku)").order("created_at", { ascending: false }).limit(15),
  ]);
  type V = { id: string; sku: string; availability: string; track_inventory: boolean; product: { name: string; status: string }; variant_attribute_values: { option: { value: string } | null }[]; unit: { name: string } | null; inventory_balances: { location_id: string; quantity: number; reserved: number; reorder_threshold: number }[] };
  let rows = (variants ?? []) as unknown as V[];
  const total = (v: V) => v.inventory_balances.reduce((s, b) => s + Number(b.quantity), 0);
  const reserved = (v: V) => v.inventory_balances.reduce((s, b) => s + Number(b.reserved), 0);
  const threshold = (v: V) => Math.max(0, ...v.inventory_balances.map((b) => Number(b.reorder_threshold)));
  if (low) rows = rows.filter((v) => v.track_inventory && threshold(v) > 0 && total(v) - reserved(v) <= threshold(v));

  return (
    <AdminPage title="Stock" description="Every stock change is recorded in the ledger. Stock can never go below zero or below what is reserved."
      actions={<Link href="/admin/inventory/movements" className={buttonClass("outline")}>Full movement history</Link>}>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Search product or SKU" className="max-w-xs" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={low} className="h-4 w-4" />Low stock only</label>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[48rem] text-sm">
          <thead className="bg-surface-muted text-xs uppercase text-muted"><tr>
            <th className="px-3 py-3 text-start">Product</th><th className="px-3 py-3 text-start">SKU</th><th className="px-3 py-3 text-end">On hand</th>
            <th className="px-3 py-3 text-end">Reserved</th><th className="px-3 py-3 text-end">Reorder at</th><th className="px-3 py-3 text-start">Website shows</th>{canManage && <th className="px-3 py-3" />}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {rows.map((v) => {
              const opts = v.variant_attribute_values.map((a) => a.option?.value).filter(Boolean).join(", ");
              const isLow = v.track_inventory && threshold(v) > 0 && total(v) - reserved(v) <= threshold(v);
              return (
                <tr key={v.id} className={isLow ? "bg-amber-50/60" : undefined}>
                  <td className="px-3 py-2"><span className="font-semibold">{v.product.name}</span>{opts && <span className="text-muted"> · {opts}</span>}</td>
                  <td className="px-3 py-2 font-mono text-xs">{v.sku}</td>
                  <td className="px-3 py-2 text-end font-semibold">{v.track_inventory ? formatQty(total(v)) : "—"} <span className="text-xs font-normal text-muted">{v.unit?.name ?? ""}</span></td>
                  <td className="px-3 py-2 text-end">{formatQty(reserved(v))}</td>
                  <td className="px-3 py-2 text-end">{formatQty(threshold(v))}</td>
                  <td className="px-3 py-2"><StatusBadge value={v.availability} />{!v.track_inventory && <span className="ms-1 text-xs text-muted">(manual)</span>}</td>
                  {canManage && <td className="px-3 py-2 text-end"><StockAdjust variant={{ id: v.id, label: `${v.product.name}${opts ? ` (${opts})` : ""}`, sku: v.sku, threshold: threshold(v) }} locations={locations ?? []} units={units ?? []} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="p-8 text-center text-muted">{low ? "Nothing is low on stock." : "No items found."}</p>}
      </div>
      <Panel title="Latest movements" className="mt-6">
        <ul className="divide-y divide-border text-sm">
          {(moves ?? []).map((m) => (
            <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span><span className="font-mono text-xs">{(m.variant as unknown as { sku: string } | null)?.sku}</span> · <span className="capitalize">{m.movement_type.replace(/_/g, " ")}</span>{m.note ? ` · ${m.note}` : ""}</span>
              <span className={Number(m.quantity_delta) < 0 ? "text-danger" : "text-success"}>{Number(m.quantity_delta) > 0 ? "+" : ""}{formatQty(m.quantity_delta)} → {formatQty(m.balance_after)} <span className="ms-2 text-xs text-muted">{formatDateTime(m.created_at)}</span></span>
            </li>
          ))}
          {!moves?.length && <li className="py-2 text-muted">No stock movements yet.</li>}
        </ul>
      </Panel>
    </AdminPage>
  );
}
