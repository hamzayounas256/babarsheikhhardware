import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { NewPurchase } from "./purchase-client";

export default async function PurchasesPage() {
  await requirePermission("suppliers.manage");
  const sb = await createClient();
  const [{ data }, { data: suppliers }] = await Promise.all([
    sb.from("purchases").select("id, reference, status, purchased_at, total, supplier_invoice_no, supplier:suppliers(name)").order("created_at", { ascending: false }).limit(200),
    sb.from("suppliers").select("id, name").eq("is_active", true).order("name"),
  ]);
  return (
    <AdminPage title="Purchases" description="Stock bought from suppliers. Receiving a purchase adds its items to stock (once).">
      <NewPurchase suppliers={suppliers ?? []} />
      <DataTable head={["Reference", "Supplier", "Supplier invoice", "Date", "Total", "Status"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No purchases yet.</p> : null}>
        {(data ?? []).map((p) => (
          <tr key={p.id}>
            <td className="px-4 py-3"><Link href={`/admin/purchases/${p.id}`} className="font-semibold text-navy hover:underline">{p.reference}</Link></td>
            <td className="px-4 py-3">{(p.supplier as unknown as { name: string } | null)?.name ?? "—"}</td>
            <td className="px-4 py-3">{p.supplier_invoice_no ?? "—"}</td>
            <td className="px-4 py-3">{formatDate(p.purchased_at)}</td>
            <td className="px-4 py-3">{formatPKR(p.total)}</td>
            <td className="px-4 py-3"><StatusBadge value={p.status} /></td>
          </tr>
        ))}
      </DataTable>
    </AdminPage>
  );
}
