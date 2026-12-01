import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createBlankInvoice } from "@/features/admin/ops-actions";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { ActionButton } from "@/components/admin/ops";
import { buttonClass, Select } from "@/components/ui";
import { GoTo } from "../quotations/goto";

export default async function InvoicesPage({ searchParams }: PageProps<"/admin/invoices">) {
  await requirePermission("sales.manage");
  const sp = await searchParams;
  const status = ["draft", "issued", "partially_paid", "paid", "void"].includes(String(sp.status)) ? String(sp.status) : "";
  const sb = await createClient();
  let q = sb.from("invoices").select("id, number, status, total, amount_paid, issued_at, created_at, customer:customers(name)").order("created_at", { ascending: false }).limit(200);
  if (status) q = q.eq("status", status);
  const { data } = await q;
  const outstanding = (data ?? []).filter((i) => ["issued", "partially_paid"].includes(i.status)).reduce((s, i) => s + Number(i.total) - Number(i.amount_paid), 0);
  return (
    <AdminPage title="Invoices & payments" description={`Offline sales records (cash, bank transfer, Easypaisa, JazzCash, cheque). Outstanding on this list: ${formatPKR(outstanding)}.`}
      actions={<GoTo><ActionButton variant="accent" action={createBlankInvoice.bind(null, null, null)}>New invoice</ActionButton></GoTo>}>
      <form className="mb-4 flex gap-2">
        <label htmlFor="status" className="sr-only">Status</label>
        <Select id="status" name="status" defaultValue={status} className="w-44"><option value="">All</option>{["draft", "issued", "partially_paid", "paid", "void"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</Select>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <DataTable head={["Number", "Customer", "Total", "Paid", "Issued", "Status"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No invoices yet.</p> : null}>
        {(data ?? []).map((i) => (
          <tr key={i.id}>
            <td className="px-4 py-3"><Link href={`/admin/invoices/${i.id}`} className="font-semibold text-navy hover:underline">{i.number ?? "Draft"}</Link></td>
            <td className="px-4 py-3">{(i.customer as unknown as { name: string } | null)?.name ?? "Walk-in"}</td>
            <td className="px-4 py-3 font-semibold">{formatPKR(i.total)}</td>
            <td className="px-4 py-3">{formatPKR(i.amount_paid)}</td>
            <td className="px-4 py-3">{formatDate(i.issued_at)}</td>
            <td className="px-4 py-3"><StatusBadge value={i.status} /></td>
          </tr>
        ))}
      </DataTable>
    </AdminPage>
  );
}
