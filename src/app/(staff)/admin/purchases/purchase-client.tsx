"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addPurchaseItem, createPurchase } from "@/features/admin/ops-actions";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { VariantSearch, type VariantHit } from "@/components/admin/ops";

export function NewPurchase({ suppliers }: { suppliers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState({ supplier_id: suppliers[0]?.id ?? "", supplier_invoice_no: "", purchased_at: new Date().toISOString().slice(0, 10) });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="mb-6 rounded-card border border-border bg-surface p-4">
      <summary className="cursor-pointer font-semibold text-orange-strong">+ Record a new purchase</summary>
      {error && <Alert tone="danger" className="my-3">{error}</Alert>}
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createPurchase(v); if (!r.ok) setError(r.error); else router.push(`/admin/purchases/${r.id}`); }); }}>
        <Field className="mb-0" label="Supplier" htmlFor="pu-s"><Select id="pu-s" value={v.supplier_id} onChange={(e) => setV({ ...v, supplier_id: e.target.value })}><option value="">— None —</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field className="mb-0" label="Supplier invoice no." htmlFor="pu-i"><Input id="pu-i" value={v.supplier_invoice_no} onChange={(e) => setV({ ...v, supplier_invoice_no: e.target.value })} /></Field>
        <Field className="mb-0" label="Date" htmlFor="pu-d"><Input id="pu-d" type="date" value={v.purchased_at} onChange={(e) => setV({ ...v, purchased_at: e.target.value })} /></Field>
        <Button type="submit" loading={pending}>Create</Button>
      </form>
    </details>
  );
}

export function AddPurchaseItem({ purchaseId, units }: { purchaseId: string; units: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pick, setPick] = useState<VariantHit | null>(null);
  const [v, setV] = useState({ quantity: "1", unit_id: "", unit_cost: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 rounded-card border border-dashed border-border p-4">
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {!pick ? <VariantSearch onPick={setPick} label="Find product / SKU to add" /> : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addPurchaseItem(purchaseId, { variant_id: pick.id, quantity: Number(v.quantity), unit_id: v.unit_id || null, unit_cost: Number(v.unit_cost) });
            if (!r.ok) { setError(r.error); return; }
            setPick(null); setV({ quantity: "1", unit_id: "", unit_cost: "" }); setError(null); router.refresh();
          });
        }}>
          <p className="w-full text-sm font-semibold">{pick.label} <span className="font-mono text-xs text-muted">{pick.sku}</span></p>
          <Field className="mb-0" label="Quantity" htmlFor="pi-q"><Input id="pi-q" type="number" min={0.001} step="any" className="w-24" value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} /></Field>
          <Field className="mb-0" label="Unit" htmlFor="pi-u" help="e.g. Box (converted to pieces)"><Select id="pi-u" value={v.unit_id} onChange={(e) => setV({ ...v, unit_id: e.target.value })}><option value="">Item&apos;s unit</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field className="mb-0" label="Cost per unit (Rs)" htmlFor="pi-c"><Input id="pi-c" type="number" min={0} step="0.01" className="w-32" required value={v.unit_cost} onChange={(e) => setV({ ...v, unit_cost: e.target.value })} /></Field>
          <Button type="submit" loading={pending}>Add item</Button>
          <Button type="button" variant="ghost" onClick={() => setPick(null)}>Cancel</Button>
        </form>
      )}
    </div>
  );
}
