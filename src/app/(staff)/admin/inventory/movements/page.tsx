import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatQty } from "@/lib/utils/format";
import { AdminPage, DataTable } from "@/components/admin/page";
import { buttonClass } from "@/components/ui";

const PER = 100;

export default async function MovementsPage({ searchParams }: PageProps<"/admin/inventory/movements">) {
  await requirePermission("inventory.view", "inventory.manage");
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const sb = await createClient();
  const { data, count } = await sb.from("inventory_transactions")
    .select("id, quantity_delta, balance_after, movement_type, note, ref_type, created_at, unit_quantity, variant:product_variants(sku, product:products(name)), location:inventory_locations(name), unit:units(name)", { count: "exact" })
    .order("id", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER));
  type Row = { id: number; quantity_delta: number; balance_after: number; movement_type: string; note: string | null; created_at: string; unit_quantity: number | null; variant: { sku: string; product: { name: string } } | null; location: { name: string } | null; unit: { name: string } | null };
  return (
    <AdminPage title="Stock movement history" description="The permanent stock ledger. Entries can never be edited or deleted." back={{ href: "/admin/inventory", label: "Stock" }}>
      <DataTable head={["When", "Item", "Type", "Change", "Balance after", "Location", "Note"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No movements yet.</p> : null}>
        {((data ?? []) as unknown as Row[]).map((m) => (
          <tr key={m.id}>
            <td className="whitespace-nowrap px-4 py-2 text-xs text-muted">{formatDateTime(m.created_at)}</td>
            <td className="px-4 py-2">{m.variant?.product.name} <span className="font-mono text-xs text-muted">{m.variant?.sku}</span></td>
            <td className="px-4 py-2 capitalize">{m.movement_type.replace(/_/g, " ")}</td>
            <td className={`px-4 py-2 font-semibold ${m.quantity_delta < 0 ? "text-danger" : "text-success"}`}>{m.quantity_delta > 0 ? "+" : ""}{formatQty(m.quantity_delta)}{m.unit && m.unit_quantity ? <span className="ms-1 text-xs font-normal text-muted">({formatQty(m.unit_quantity)} {m.unit.name})</span> : null}</td>
            <td className="px-4 py-2">{formatQty(m.balance_after)}</td>
            <td className="px-4 py-2">{m.location?.name}</td>
            <td className="px-4 py-2 text-muted">{m.note}</td>
          </tr>
        ))}
      </DataTable>
      <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
        {page > 1 && <Link href={`?page=${page - 1}`} className={buttonClass("outline", "sm")}>Newer</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link href={`?page=${page + 1}`} className={buttonClass("outline", "sm")}>Older</Link>}
      </nav>
    </AdminPage>
  );
}
