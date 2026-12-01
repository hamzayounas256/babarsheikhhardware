"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { searchVariants } from "@/features/admin/ops-actions";
import { formatPKR, formatQty } from "@/lib/utils/format";
import { Alert, Button, Input } from "@/components/ui";

type Res = { ok: boolean; error?: string };

/** Button that runs a server action, refreshes the page and shows errors inline. */
export function ActionButton({ action, children, confirm, variant = "primary", size = "md", onDone, goTo, className }: {
  action: () => Promise<Res & Record<string, unknown>>; children: React.ReactNode; confirm?: string;
  variant?: "primary" | "accent" | "outline" | "ghost" | "danger" | "subtle"; size?: "sm" | "md"; onDone?: (r: Record<string, unknown>) => void;
  /** after success, open `${goTo}/${result.id}` (e.g. the record the action just created) */
  goTo?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <Button type="button" variant={variant} size={size} loading={pending} className={className} onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        setError(null);
        start(async () => {
          const r = await action();
          if (!r.ok) { setError(r.error ?? "Failed"); return; }
          onDone?.(r);
          if (goTo && typeof r.id === "string") { router.push(`${goTo}/${r.id}`); return; }
          router.refresh();
        });
      }}>{children}</Button>
      {error && <span role="alert" className="mt-1 max-w-xs text-xs font-semibold text-danger">{error}</span>}
    </span>
  );
}

export type VariantHit = { id: string; sku: string; label: string; price: number | null };

export function VariantSearch({ onPick, label = "Find product / SKU" }: { onPick: (v: VariantHit) => void; label?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<VariantHit[]>([]);
  const [, start] = useTransition();
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onType = (value: string) => {
    setQ(value);
    if (t.current) clearTimeout(t.current);
    if (value.trim().length < 2) { setHits([]); return; }
    t.current = setTimeout(() => start(async () => setHits(await searchVariants(value))), 250);
  };
  return (
    <div className="relative">
      <Input aria-label={label} placeholder={label} value={q} onChange={(e) => onType(e.target.value)} />
      {hits.length > 0 && (
        <ul className="absolute inset-x-0 top-12 z-20 max-h-72 overflow-auto rounded-card border border-border bg-surface shadow-card">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-surface-muted" onClick={() => { onPick(h); setQ(""); setHits([]); }}>
                <span><span className="font-semibold">{h.label}</span> <span className="font-mono text-xs text-muted">{h.sku}</span></span>
                {h.price !== null && <span className="text-xs">{formatPKR(h.price)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type Line = { id: string; description: string; sku?: string | null; quantity: number | string; unit_price: number | string; line_total: number | string };

/** Editable line items (quotations, invoices, repair quotations). Read-only once the document is final. */
export function LinesEditor({ lines, editable, onAdd, onUpdate, onRemove, allowCustom = true }: {
  lines: Line[]; editable: boolean;
  onAdd: (l: { variant_id: string | null; description: string; sku: string | null; quantity: number; unit_price: number }) => Promise<Res>;
  onUpdate?: (id: string, patch: { quantity?: number; unit_price?: number }) => Promise<Res>;
  onRemove: (id: string) => Promise<Res>;
  allowCustom?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState({ description: "", quantity: "1", unit_price: "" });
  const run = (fn: () => Promise<Res>) => start(async () => { setError(null); const r = await fn(); if (!r.ok) setError(r.error ?? "Failed"); router.refresh(); });
  return (
    <div>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="text-xs uppercase text-muted"><tr><th className="py-2 text-start">Item</th><th className="py-2 text-end">Qty</th><th className="py-2 text-end">Unit price</th><th className="py-2 text-end">Total</th><th /></tr></thead>
          <tbody className="divide-y divide-border">
            {lines.map((l) => (
              <tr key={l.id}>
                <td className="py-2 pe-2">{l.description}{l.sku && <span className="ms-1 font-mono text-xs text-muted">{l.sku}</span>}</td>
                <td className="py-2 text-end">{editable && onUpdate
                  ? <Input aria-label="Quantity" type="number" min={0.001} step="any" defaultValue={Number(l.quantity)} className="ms-auto h-9 w-20 text-end" onBlur={(e) => Number(e.target.value) !== Number(l.quantity) && run(() => onUpdate(l.id, { quantity: Number(e.target.value) }))} />
                  : formatQty(l.quantity)}</td>
                <td className="py-2 text-end">{editable && onUpdate
                  ? <Input aria-label="Unit price" type="number" min={0} step="0.01" defaultValue={Number(l.unit_price)} className="ms-auto h-9 w-28 text-end" onBlur={(e) => Number(e.target.value) !== Number(l.unit_price) && run(() => onUpdate(l.id, { unit_price: Number(e.target.value) }))} />
                  : formatPKR(l.unit_price)}</td>
                <td className="py-2 text-end font-semibold">{formatPKR(l.line_total)}</td>
                <td className="py-2 ps-2 text-end">{editable && <button type="button" aria-label="Remove line" disabled={pending} onClick={() => run(() => onRemove(l.id))} className="p-1 text-danger"><Trash2 className="h-4 w-4" /></button>}</td>
              </tr>
            ))}
            {!lines.length && <tr><td colSpan={5} className="py-4 text-center text-muted">No items yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div>
            <p className="mb-1 text-sm font-semibold">Add a product</p>
            <VariantSearch onPick={(v) => run(() => onAdd({ variant_id: v.id, description: v.label, sku: v.sku, quantity: 1, unit_price: v.price ?? 0 }))} />
          </div>
          {allowCustom && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              if (!custom.description.trim()) return;
              run(async () => { const r = await onAdd({ variant_id: null, description: custom.description, sku: null, quantity: Number(custom.quantity) || 1, unit_price: Number(custom.unit_price) || 0 }); if (r.ok) setCustom({ description: "", quantity: "1", unit_price: "" }); return r; });
            }}>
              <div className="min-w-40 flex-1"><label className="mb-1 block text-sm font-semibold" htmlFor="cl-d">Or a custom line</label><Input id="cl-d" value={custom.description} onChange={(e) => setCustom({ ...custom, description: e.target.value })} placeholder="e.g. Delivery / labour" /></div>
              <Input aria-label="Quantity" type="number" min={0.001} step="any" className="w-20" value={custom.quantity} onChange={(e) => setCustom({ ...custom, quantity: e.target.value })} />
              <Input aria-label="Unit price" type="number" min={0} step="0.01" className="w-28" value={custom.unit_price} onChange={(e) => setCustom({ ...custom, unit_price: e.target.value })} placeholder="Price" />
              <Button type="submit" size="sm" loading={pending}>Add</Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
