import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { addDocumentLine, issueInvoice, removeDocumentLine, updateDocumentLine, voidInvoice } from "@/features/admin/ops-actions";
import { formatDate, formatDateTime, formatPKR } from "@/lib/utils/format";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { ActionButton, LinesEditor, type Line } from "@/components/admin/ops";
import { Alert, buttonClass } from "@/components/ui";
import { InvoiceMeta, PaymentForm } from "./invoice-client";

export default async function InvoicePage({ params }: PageProps<"/admin/invoices/[id]">) {
  await requirePermission("sales.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const [{ data: inv }, { data: customers }] = await Promise.all([
    sb.from("invoices").select("*, customer:customers(id, name, phone), quotation:quotations(id, reference), repair:repair_jobs(id, request:repair_requests(reference)), invoice_items(id, description, sku, quantity, unit_price, line_total, sort_order, variant_id), payments(id, amount, method, reference, received_at, note)").eq("id", id).maybeSingle(),
    sb.from("customers").select("id, name, phone").order("name").limit(500),
  ]);
  if (!inv) notFound();
  const draft = inv.status === "draft";
  const lines = [...(inv.invoice_items as (Line & { sort_order: number })[])].sort((a, b) => a.sort_order - b.sort_order);
  const balance = Number(inv.total) - Number(inv.amount_paid);
  const quotation = inv.quotation as unknown as { id: string; reference: string } | null;
  const repair = inv.repair as unknown as { id: string; request: { reference: string } } | null;

  return (
    <AdminPage title={inv.number ? `Invoice ${inv.number}` : "Draft invoice"} back={{ href: "/admin/invoices", label: "Invoices" }}
      description={quotation ? <>From quotation <Link className="underline" href={`/admin/quotations/${quotation.id}`}>{quotation.reference}</Link></> : repair ? <>For repair <Link className="underline" href={`/admin/repairs/${repair.id}`}>{repair.request.reference}</Link></> : undefined}
      actions={<div className="flex items-center gap-2"><StatusBadge value={inv.status} />{inv.number && <Link href={`/admin/invoices/${inv.id}/print`} target="_blank" className={buttonClass("outline", "sm")}>Print</Link>}</div>}>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {draft && <Alert tone="info">Issuing the invoice gives it a number, freezes the prices and deducts product stock. Repair parts already used on a job are not deducted again.</Alert>}
          <Panel title="Items">
            <LinesEditor lines={lines} editable={draft} onAdd={addDocumentLine.bind(null, "invoice", inv.id)} onUpdate={updateDocumentLine.bind(null, "invoice")} onRemove={removeDocumentLine.bind(null, "invoice")} />
            <dl className="mt-4 space-y-1 border-t border-border pt-3 text-end text-sm">
              <div>Subtotal: <strong>{formatPKR(inv.subtotal)}</strong></div>
              {Number(inv.discount_amount) > 0 && <div>Discount: −{formatPKR(inv.discount_amount)}</div>}
              <div className="text-lg">Total: <strong>{formatPKR(inv.total)}</strong></div>
              {!draft && <div>Paid: {formatPKR(inv.amount_paid)} · <strong className={balance > 0 ? "text-danger" : "text-success"}>Balance: {formatPKR(balance)}</strong></div>}
            </dl>
          </Panel>
          {!draft && (
            <Panel title="Payments">
              <ul className="mb-4 divide-y divide-border text-sm">
                {(inv.payments as { id: string; amount: number; method: string; reference: string | null; received_at: string; note: string | null }[]).map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><span className="capitalize">{p.method.replace("_", " ")}{p.reference ? ` · ${p.reference}` : ""}{p.note ? ` · ${p.note}` : ""}</span><span><strong>{formatPKR(p.amount)}</strong> <span className="text-xs text-muted">{formatDateTime(p.received_at)}</span></span></li>
                ))}
                {!(inv.payments as unknown[]).length && <li className="py-2 text-muted">No payments recorded.</li>}
              </ul>
              {balance > 0 && inv.status !== "void" && <PaymentForm invoiceId={inv.id} balance={balance} />}
            </Panel>
          )}
        </div>
        <div className="space-y-4">
          <InvoiceMeta id={inv.id} editable={draft} customerId={(inv.customer as unknown as { id: string } | null)?.id ?? null} customers={customers ?? []} discount={Number(inv.discount_amount)} dueDate={inv.due_date} notes={inv.notes ?? ""} />
          {draft && (
            <Panel>
              <div className="flex flex-col gap-2">
                <ActionButton variant="accent" action={issueInvoice.bind(null, inv.id)} confirm="Issue this invoice? Prices will be frozen and stock deducted.">Issue invoice</ActionButton>
                <ActionButton variant="ghost" action={voidInvoice.bind(null, inv.id)} confirm="Void this draft invoice?">Void draft</ActionButton>
              </div>
            </Panel>
          )}
          {!draft && <Panel><p className="text-sm text-muted">Issued {formatDateTime(inv.issued_at)}{inv.due_date ? ` · due ${formatDate(inv.due_date)}` : ""}. This is a sales record, not a certified tax invoice.</p></Panel>}
        </div>
      </div>
    </AdminPage>
  );
}
