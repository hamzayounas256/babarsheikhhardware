import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { cancelPurchase, receivePurchase, removePurchaseItem } from "@/features/admin/ops-actions";
import { formatDate, formatDateTime, formatPKR, formatQty } from "@/lib/utils/format";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { ActionButton } from "@/components/admin/ops";
import { Alert } from "@/components/ui";
import { AddPurchaseItem } from "../purchase-client";

export default async function PurchasePage({ params }: PageProps<"/admin/purchases/[id]">) {
  await requirePermission("suppliers.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const [{ data: p }, { data: units }] = await Promise.all([
    sb.from("purchases").select("*, supplier:suppliers(name, phone), purchase_items(id, quantity, unit_cost, line_total, unit:units(name), variant:product_variants(sku, product:products(name)))").eq("id", id).maybeSingle(),
    sb.from("units").select("id, name").order("sort_order"),
  ]);
  if (!p) notFound();
  type Item = { id: string; quantity: number; unit_cost: number; line_total: number; unit: { name: string } | null; variant: { sku: string; product: { name: string } } };
  const items = p.purchase_items as unknown as Item[];
  const draft = p.status === "draft";
  return (
    <AdminPage title={`Purchase ${p.reference}`} back={{ href: "/admin/purchases", label: "Purchases" }} actions={<StatusBadge value={p.status} />}>
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Panel title="Items">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted"><tr><th className="py-2 text-start">Item</th><th className="py-2 text-end">Qty</th><th className="py-2 text-end">Cost</th><th className="py-2 text-end">Total</th><th /></tr></thead>
            <tbody className="divide-y divide-border">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="py-2">{i.variant.product.name} <span className="font-mono text-xs text-muted">{i.variant.sku}</span></td>
                  <td className="py-2 text-end">{formatQty(i.quantity)} {i.unit?.name ?? ""}</td>
                  <td className="py-2 text-end">{formatPKR(i.unit_cost)}</td>
                  <td className="py-2 text-end font-semibold">{formatPKR(i.line_total)}</td>
                  <td className="py-2 text-end">{draft && <ActionButton size="sm" variant="ghost" action={removePurchaseItem.bind(null, i.id)}>Remove</ActionButton>}</td>
                </tr>
              ))}
              {!items.length && <tr><td colSpan={5} className="py-4 text-center text-muted">No items yet.</td></tr>}
            </tbody>
            <tfoot><tr><td colSpan={3} className="py-3 text-end font-bold">Total</td><td className="py-3 text-end font-bold">{formatPKR(p.total)}</td><td /></tr></tfoot>
          </table>
          {draft && <AddPurchaseItem purchaseId={p.id} units={units ?? []} />}
        </Panel>
        <div className="space-y-4">
          <Panel>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-muted">Supplier</dt><dd className="font-semibold">{(p.supplier as unknown as { name: string } | null)?.name ?? "—"}</dd></div>
              <div><dt className="text-muted">Supplier invoice</dt><dd>{p.supplier_invoice_no ?? "—"}</dd></div>
              <div><dt className="text-muted">Date</dt><dd>{formatDate(p.purchased_at)}</dd></div>
              {p.received_at && <div><dt className="text-muted">Received</dt><dd>{formatDateTime(p.received_at)}</dd></div>}
            </dl>
          </Panel>
          {draft && (
            <Panel>
              <Alert tone="info" className="mb-3">Receiving adds every item to stock. It can only happen once.</Alert>
              <div className="flex flex-col gap-2">
                <ActionButton action={receivePurchase.bind(null, p.id)} confirm="Receive this purchase and add the items to stock?">Receive into stock</ActionButton>
                <ActionButton variant="ghost" action={cancelPurchase.bind(null, p.id)} confirm="Cancel this purchase?">Cancel purchase</ActionButton>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
