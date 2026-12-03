import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseBusiness } from "@/lib/settings/schema";
import { formatDate, formatPKR, formatQty } from "@/lib/utils/format";
import { PrintButton } from "./print-button";

/** Printer / PDF friendly invoice ("Save as PDF" from the browser print dialog). */
export default async function PrintInvoice({ params }: PageProps<"/admin/invoices/[id]/print">) {
  await requirePermission("sales.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const [{ data: inv }, { data: s }] = await Promise.all([
    sb.from("invoices").select("*, customer:customers(name, phone, address), invoice_items(description, sku, quantity, unit_name, unit_price, line_total, sort_order), payments(amount, method, received_at)").eq("id", id).maybeSingle(),
    sb.from("site_settings").select("value").eq("key", "business").maybeSingle(),
  ]);
  if (!inv || !inv.number) notFound();
  const b = parseBusiness(s?.value);
  const c = inv.customer as unknown as { name: string; phone: string | null; address: string | null } | null;
  const items = [...(inv.invoice_items as { description: string; sku: string | null; quantity: number; unit_name: string | null; unit_price: number; line_total: number; sort_order: number }[])].sort((a, z) => a.sort_order - z.sort_order);
  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-black print:p-0">
      <div className="mb-6 flex justify-end print:hidden"><PrintButton /></div>
      <header className="flex flex-wrap justify-between gap-4 border-b-2 border-black pb-4">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/06-monochrome-black.svg" width={1298} height={575} alt={b.name} className="h-20 w-auto" />
          {b.address && <p className="text-sm">{b.address}{b.city ? `, ${b.city}` : ""}</p>}
          {b.phone && <p className="text-sm">Phone: {b.phone}</p>}
        </div>
        <div className="text-end">
          <p className="text-xl font-bold">SALES INVOICE</p>
          <p className="font-mono">{inv.number}</p>
          <p className="text-sm">Date: {formatDate(inv.issued_at)}</p>
          {inv.due_date && <p className="text-sm">Due: {formatDate(inv.due_date)}</p>}
        </div>
      </header>
      <section className="my-4 text-sm"><p className="font-bold">Bill to</p><p>{c?.name ?? "Walk-in customer"}</p>{c?.phone && <p>{c.phone}</p>}{c?.address && <p>{c.address}</p>}</section>
      <table className="w-full border-collapse text-sm">
        <thead><tr className="border-b border-black"><th className="py-2 text-start">Description</th><th className="py-2 text-end">Qty</th><th className="py-2 text-end">Rate</th><th className="py-2 text-end">Amount</th></tr></thead>
        <tbody>{items.map((i, k) => (
          <tr key={k} className="border-b border-gray-300"><td className="py-2">{i.description}{i.sku && <span className="ms-1 font-mono text-xs">({i.sku})</span>}</td><td className="py-2 text-end">{formatQty(i.quantity)} {i.unit_name ?? ""}</td><td className="py-2 text-end">{formatPKR(i.unit_price)}</td><td className="py-2 text-end">{formatPKR(i.line_total)}</td></tr>
        ))}</tbody>
      </table>
      <dl className="ms-auto mt-4 w-64 space-y-1 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatPKR(inv.subtotal)}</dd></div>
        {Number(inv.discount_amount) > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatPKR(inv.discount_amount)}</dd></div>}
        <div className="flex justify-between border-t border-black pt-1 text-base font-bold"><dt>Total</dt><dd>{formatPKR(inv.total)}</dd></div>
        <div className="flex justify-between"><dt>Paid</dt><dd>{formatPKR(inv.amount_paid)}</dd></div>
        <div className="flex justify-between font-bold"><dt>Balance</dt><dd>{formatPKR(Number(inv.total) - Number(inv.amount_paid))}</dd></div>
      </dl>
      {inv.notes && <p className="mt-6 whitespace-pre-line text-sm">{inv.notes}</p>}
      <p className="mt-10 text-center text-xs text-gray-600">This is a computer-generated sales record and not a certified tax invoice.</p>
    </div>
  );
}
