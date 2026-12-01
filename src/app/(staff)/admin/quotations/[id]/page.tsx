import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { addDocumentLine, createInvoiceFromQuotation, removeDocumentLine, reserveQuotationStock, updateDocumentLine, updateQuotation } from "@/features/admin/ops-actions";
import { formatDate, formatDateTime, formatPKR } from "@/lib/utils/format";
import { whatsappUrl } from "@/lib/utils/links";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { ActionButton, LinesEditor, type Line } from "@/components/admin/ops";
import { Alert, buttonClass } from "@/components/ui";
import { GoTo } from "../goto";
import { QuotationMeta } from "./quotation-meta";

const transitions: Record<string, { to: string; label: string; variant?: "accent" | "outline" | "ghost" }[]> = {
  draft: [{ to: "sent", label: "Mark as sent", variant: "accent" }, { to: "cancelled", label: "Cancel", variant: "ghost" }],
  sent: [{ to: "accepted", label: "Customer accepted", variant: "accent" }, { to: "declined", label: "Customer declined", variant: "outline" }, { to: "expired", label: "Expired", variant: "ghost" }, { to: "draft", label: "Back to draft", variant: "ghost" }],
  expired: [{ to: "draft", label: "Revise (back to draft)", variant: "outline" }],
  declined: [{ to: "draft", label: "Revise (back to draft)", variant: "outline" }],
};

export default async function QuotationPage({ params }: PageProps<"/admin/quotations/[id]">) {
  const staff = await requirePermission("quotations.manage", "sales.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: q } = await sb.from("quotations")
    .select("*, customer:customers(id, name, phone, whatsapp), enquiry:enquiries(id, reference), quotation_items(id, description, sku, quantity, unit_price, line_total, sort_order), quotation_status_history(to_status, created_at), invoices(id, number, status)")
    .eq("id", id).maybeSingle();
  if (!q) notFound();
  const canEdit = can(staff, "quotations.manage");
  const draft = q.status === "draft" && canEdit;
  const lines = [...(q.quotation_items as (Line & { sort_order: number })[])].sort((a, b) => a.sort_order - b.sort_order);
  const customer = q.customer as unknown as { id: string; name: string; phone: string | null; whatsapp: string | null } | null;
  const enquiry = q.enquiry as unknown as { id: string; reference: string } | null;
  const invoices = q.invoices as { id: string; number: string | null; status: string }[];
  const waText = [`Assalam-o-Alaikum${customer ? ` ${customer.name}` : ""}, here is your quotation ${q.reference} from Babar Sheikh Hardware:`, ...lines.map((l) => `• ${l.description} × ${Number(l.quantity)} = ${formatPKR(l.line_total)}`), `Total: ${formatPKR(q.total)}${q.valid_until ? ` (valid until ${formatDate(q.valid_until)})` : ""}`].join("\n");
  const wa = customer ? whatsappUrl(customer.whatsapp || customer.phone, waText) : null;

  return (
    <AdminPage title={`Quotation ${q.reference}`} back={{ href: "/admin/quotations", label: "Quotations" }} actions={<StatusBadge value={q.status} />}
      description={enquiry ? <>From enquiry <Link href={`/admin/enquiries/${enquiry.id}`} className="underline">{enquiry.reference}</Link></> : undefined}>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {q.status === "accepted" && <Alert tone="success">Accepted — the prices are now frozen as the agreed record.</Alert>}
          <Panel title="Items">
            <LinesEditor lines={lines} editable={draft}
              onAdd={addDocumentLine.bind(null, "quotation", q.id)} onUpdate={updateDocumentLine.bind(null, "quotation")} onRemove={removeDocumentLine.bind(null, "quotation")} />
            <dl className="mt-4 space-y-1 border-t border-border pt-3 text-end text-sm">
              <div>Subtotal: <strong>{formatPKR(q.subtotal)}</strong></div>
              {Number(q.discount_amount) > 0 && <div>Discount: −{formatPKR(q.discount_amount)}</div>}
              <div className="text-lg">Total: <strong>{formatPKR(q.total)}</strong></div>
            </dl>
          </Panel>
          <QuotationMeta id={q.id} editable={draft} discount={Number(q.discount_amount)} validUntil={q.valid_until} notes={q.notes ?? ""} customerNotes={q.customer_notes ?? ""} />
        </div>
        <div className="space-y-4">
          <Panel title="Customer">
            {customer ? <p className="font-semibold">{customer.name}<span className="block text-sm font-normal text-muted" dir="ltr">{customer.phone}</span></p> : <p className="text-sm text-muted">No customer linked.</p>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm", "mt-3")}>Send on WhatsApp</a>}
          </Panel>
          {canEdit && transitions[q.status] && (
            <Panel title="Status">
              <div className="flex flex-col gap-2">
                {transitions[q.status].map((t) => <ActionButton key={t.to} variant={t.variant ?? "primary"} action={updateQuotation.bind(null, q.id, { status: t.to })}>{t.label}</ActionButton>)}
              </div>
            </Panel>
          )}
          {q.status === "accepted" && (
            <Panel title="Next steps">
              <div className="flex flex-col gap-2">
                {can(staff, "inventory.manage") && <ActionButton variant="outline" action={reserveQuotationStock.bind(null, q.id)}>Hold stock for this order</ActionButton>}
                {can(staff, "sales.manage") && <GoTo base="/admin/invoices"><ActionButton variant="accent" action={createInvoiceFromQuotation.bind(null, q.id)}>Create invoice</ActionButton></GoTo>}
              </div>
              {invoices.length > 0 && <ul className="mt-3 text-sm">{invoices.map((i) => <li key={i.id}><Link href={`/admin/invoices/${i.id}`} className="underline">{i.number ?? "Draft invoice"}</Link> <StatusBadge value={i.status} /></li>)}</ul>}
            </Panel>
          )}
          <Panel title="History">
            <ul className="space-y-1 text-sm">{(q.quotation_status_history as { to_status: string; created_at: string }[]).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((h, i) => <li key={i} className="flex justify-between"><StatusBadge value={h.to_status} /><span className="text-xs text-muted">{formatDateTime(h.created_at)}</span></li>)}</ul>
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
