"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recordPayment, updateInvoice } from "@/features/admin/ops-actions";
import { formatPKR } from "@/lib/utils/format";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { Panel } from "@/components/admin/page";

export function InvoiceMeta({ id, editable, customerId, customers, discount, dueDate, notes }: {
  id: string; editable: boolean; customerId: string | null; customers: { id: string; name: string; phone: string | null }[]; discount: number; dueDate: string | null; notes: string;
}) {
  const router = useRouter();
  const [v, setV] = useState({ customer_id: customerId ?? "", discount_amount: String(discount), due_date: dueDate ?? "", notes });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Panel title="Details">
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <form onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await updateInvoice(id, editable ? { customer_id: v.customer_id || null, discount_amount: Number(v.discount_amount) || 0, due_date: v.due_date || null, notes: v.notes } : { notes: v.notes });
        setMsg(r.ok ? { tone: "success", text: "Saved." } : { tone: "danger", text: r.error }); router.refresh();
      }); }}>
        <Field label="Customer" htmlFor="iv-c"><Select id="iv-c" disabled={!editable} value={v.customer_id} onChange={(e) => setV({ ...v, customer_id: e.target.value })}><option value="">Walk-in customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}</Select></Field>
        <Field label="Discount (Rs)" htmlFor="iv-d"><Input id="iv-d" type="number" min={0} step="0.01" disabled={!editable} value={v.discount_amount} onChange={(e) => setV({ ...v, discount_amount: e.target.value })} /></Field>
        <Field label="Due date" htmlFor="iv-due"><Input id="iv-due" type="date" disabled={!editable} value={v.due_date} onChange={(e) => setV({ ...v, due_date: e.target.value })} /></Field>
        <Field label="Notes" htmlFor="iv-n"><Textarea id="iv-n" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        <Button type="submit" size="sm" loading={pending}>Save</Button>
      </form>
    </Panel>
  );
}

export function PaymentForm({ invoiceId, balance }: { invoiceId: string; balance: number }) {
  const router = useRouter();
  const [v, setV] = useState({ amount: String(balance), method: "cash", reference: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="rounded-card border border-dashed border-border p-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await recordPayment(invoiceId, { amount: Number(v.amount), method: v.method, reference: v.reference, note: v.note });
      if (!r.ok) setError(r.error); else { setError(null); router.refresh(); }
    }); }}>
      <p className="mb-3 font-semibold">Record a payment (balance {formatPKR(balance)})</p>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Amount (Rs)" htmlFor="pay-a"><Input id="pay-a" type="number" min={0.01} max={balance} step="0.01" required value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></Field>
        <Field label="Method" htmlFor="pay-m"><Select id="pay-m" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })}>
          <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="easypaisa">Easypaisa</option><option value="jazzcash">JazzCash</option><option value="cheque">Cheque</option><option value="other">Other</option>
        </Select></Field>
        <Field label="Reference (optional)" htmlFor="pay-r"><Input id="pay-r" value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} placeholder="Transaction ID / cheque no." /></Field>
        <Field label="Note" htmlFor="pay-n"><Input id="pay-n" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      </div>
      <Button type="submit" loading={pending}>Record payment</Button>
      <p className="mt-2 text-xs text-muted">Payments cannot be edited or deleted later (financial record).</p>
    </form>
  );
}
