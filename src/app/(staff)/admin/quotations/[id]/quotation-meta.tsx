"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateQuotation } from "@/features/admin/ops-actions";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { Panel } from "@/components/admin/page";

export function QuotationMeta({ id, editable, discount, validUntil, notes, customerNotes }: { id: string; editable: boolean; discount: number; validUntil: string | null; notes: string; customerNotes: string }) {
  const router = useRouter();
  const [v, setV] = useState({ discount_amount: String(discount), valid_until: validUntil ?? "", notes, customer_notes: customerNotes });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Panel title="Details">
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <form onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await updateQuotation(id, { discount_amount: Number(v.discount_amount) || 0, valid_until: v.valid_until || null, notes: v.notes, customer_notes: v.customer_notes });
        setMsg(r.ok ? { tone: "success", text: "Saved." } : { tone: "danger", text: r.error }); router.refresh();
      }); }}>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Discount (Rs)" htmlFor="qm-d"><Input id="qm-d" type="number" min={0} step="0.01" disabled={!editable} value={v.discount_amount} onChange={(e) => setV({ ...v, discount_amount: e.target.value })} /></Field>
          <Field label="Valid until" htmlFor="qm-v"><Input id="qm-v" type="date" disabled={!editable} value={v.valid_until} onChange={(e) => setV({ ...v, valid_until: e.target.value })} /></Field>
        </div>
        <Field label="Notes for the customer" htmlFor="qm-c"><Textarea id="qm-c" rows={2} disabled={!editable} value={v.customer_notes} onChange={(e) => setV({ ...v, customer_notes: e.target.value })} /></Field>
        <Field label="Internal notes" htmlFor="qm-n"><Textarea id="qm-n" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        <Button type="submit" size="sm" loading={pending}>Save details</Button>
      </form>
    </Panel>
  );
}
