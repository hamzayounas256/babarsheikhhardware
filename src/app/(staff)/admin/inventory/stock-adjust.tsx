"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { recordStock, setReorderThreshold } from "@/features/admin/ops-actions";
import { Alert, Button, Field, Input, Select } from "@/components/ui";

const types = [
  ["opening", "Opening stock (count when starting)"], ["adjustment", "Adjustment (+ or −)"], ["correction", "Correction after recount (+ or −)"],
  ["damage", "Damaged / lost (removes)"], ["return_in", "Customer return (adds)"], ["return_out", "Returned to supplier (removes)"],
] as const;

export function StockAdjust({ variant, locations, units }: {
  variant: { id: string; label: string; sku: string; threshold: number }; locations: { id: string; name: string; is_default: boolean }[]; units: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const defLoc = locations.find((l) => l.is_default)?.id ?? locations[0]?.id ?? "";
  const [v, setV] = useState({ type: "adjustment", quantity: "", note: "", unit_id: "", location_id: defLoc, threshold: String(variant.threshold) });
  // one key per dialog opening: a double-click or network retry cannot apply the movement twice
  const [key, setKey] = useState("");

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) { setKey(crypto.randomUUID()); setError(null); } }}>
      <Dialog.Trigger asChild><Button size="sm" variant="outline">Adjust</Button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[71] w-[min(28rem,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-card bg-surface p-6 shadow-card">
          <Dialog.Title className="text-lg font-bold">Change stock</Dialog.Title>
          <Dialog.Description className="mb-4 text-sm text-muted">{variant.label} · <span className="font-mono">{variant.sku}</span></Dialog.Description>
          {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
          <form onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await recordStock({ variant_id: variant.id, quantity: Number(v.quantity), type: v.type, note: v.note, unit_id: v.unit_id || null, location_id: v.location_id || null, key });
              if (!r.ok) { setError(r.error); return; }
              setOpen(false); setV({ ...v, quantity: "", note: "" }); router.refresh();
            });
          }}>
            <Field label="Type of change" htmlFor="st-type"><Select id="st-type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })}>{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantity" htmlFor="st-q" required help={["adjustment", "correction"].includes(v.type) ? "Use − to remove" : undefined}><Input id="st-q" type="number" step="any" required value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} /></Field>
              <Field label="Counted in" htmlFor="st-u" help="e.g. boxes (converted)"><Select id="st-u" value={v.unit_id} onChange={(e) => setV({ ...v, unit_id: e.target.value })}><option value="">Item&apos;s unit</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            </div>
            {locations.length > 1 && <Field label="Location" htmlFor="st-l"><Select id="st-l" value={v.location_id} onChange={(e) => setV({ ...v, location_id: e.target.value })}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>}
            <Field label="Reason / note" htmlFor="st-n"><Input id="st-n" maxLength={300} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild><Button type="button" variant="outline">Cancel</Button></Dialog.Close>
              <Button type="submit" loading={pending} disabled={!v.quantity || Number(v.quantity) === 0}>Record</Button>
            </div>
          </form>
          <form className="mt-6 flex items-end gap-2 border-t border-border pt-4" onSubmit={(e) => {
            e.preventDefault();
            start(async () => { const r = await setReorderThreshold(variant.id, v.location_id, Number(v.threshold)); if (!r.ok) setError(r.error); else router.refresh(); });
          }}>
            <Field className="mb-0 flex-1" label="Low-stock alert at" htmlFor="st-t"><Input id="st-t" type="number" min={0} step="any" value={v.threshold} onChange={(e) => setV({ ...v, threshold: e.target.value })} /></Field>
            <Button type="submit" variant="outline" loading={pending}>Set</Button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
