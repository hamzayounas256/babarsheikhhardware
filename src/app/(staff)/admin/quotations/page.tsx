import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createBlankQuotation } from "@/features/admin/ops-actions";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { ActionButton } from "@/components/admin/ops";
import { buttonClass, Select } from "@/components/ui";
import { GoTo } from "./goto";

export default async function QuotationsPage({ searchParams }: PageProps<"/admin/quotations">) {
  await requirePermission("quotations.manage", "sales.manage");
  const sp = await searchParams;
  const status = ["draft", "sent", "accepted", "declined", "expired", "cancelled"].includes(String(sp.status)) ? String(sp.status) : "";
  const sb = await createClient();
  let q = sb.from("quotations").select("id, reference, status, total, valid_until, created_at, customer:customers(name, phone), enquiry:enquiries(reference)").order("created_at", { ascending: false }).limit(200);
  if (status) q = q.eq("status", status);
  const { data } = await q;
  return (
    <AdminPage title="Quotations" description="Price offers to customers. Accepted quotations are frozen and can become invoices."
      actions={<GoTo><ActionButton variant="accent" action={createBlankQuotation.bind(null, null)}>New quotation</ActionButton></GoTo>}>
      <form className="mb-4 flex gap-2">
        <label htmlFor="status" className="sr-only">Status</label>
        <Select id="status" name="status" defaultValue={status} className="w-44"><option value="">All statuses</option>{["draft", "sent", "accepted", "declined", "expired", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <DataTable head={["Reference", "Customer", "Enquiry", "Total", "Valid until", "Status"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No quotations yet.</p> : null}>
        {(data ?? []).map((r) => {
          const c = r.customer as unknown as { name: string; phone: string | null } | null;
          return (
            <tr key={r.id}>
              <td className="px-4 py-3"><Link href={`/admin/quotations/${r.id}`} className="font-semibold text-navy hover:underline">{r.reference}</Link></td>
              <td className="px-4 py-3">{c?.name ?? "—"}</td>
              <td className="px-4 py-3">{(r.enquiry as unknown as { reference: string } | null)?.reference ?? "—"}</td>
              <td className="px-4 py-3 font-semibold">{formatPKR(r.total)}</td>
              <td className="px-4 py-3">{formatDate(r.valid_until)}</td>
              <td className="px-4 py-3"><StatusBadge value={r.status} /></td>
            </tr>
          );
        })}
      </DataTable>
    </AdminPage>
  );
}
