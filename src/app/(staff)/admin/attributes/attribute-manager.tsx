"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { deleteAttribute, deleteOption, saveAttribute, saveOption } from "@/features/admin/catalog-actions";
import { reorder } from "@/features/admin/actions";
import { TAG } from "@/lib/data/tags";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";

type Option = { id: string; value: string; label: string | null; label_ur: string | null; color_hex: string | null; sort_order: number };
export type AdminAttribute = {
  id: string; key: string; name: string; name_ur: string | null; input_type: string; unit_id: string | null; group_id: string | null;
  is_required: boolean; is_filterable: boolean; is_searchable: boolean; is_variant_axis: boolean; show_on_card: boolean; show_in_specs: boolean;
  sort_order: number; attribute_options: Option[];
};

const types: [string, string][] = [
  ["select", "Single choice (list)"], ["multiselect", "Multiple choice"], ["color", "Colour"], ["text", "Text"],
  ["number", "Whole number"], ["decimal", "Decimal number"], ["measurement", "Measurement (with unit)"], ["range", "Range (min–max)"], ["boolean", "Yes / No"],
];
const blank = (): Omit<AdminAttribute, "id" | "attribute_options"> & { id: string | null } => ({
  id: null, key: "", name: "", name_ur: "", input_type: "select", unit_id: null, group_id: null, is_required: false, is_filterable: true,
  is_searchable: true, is_variant_axis: false, show_on_card: false, show_in_specs: true, sort_order: 0,
});

export function AttributeManager({ attributes, units, groups }: { attributes: AdminAttribute[]; units: { id: string; name: string; code: string }[]; groups: { id: string; name: string }[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<string | null>(attributes[0]?.id ?? null);
  const [draft, setDraft] = useState<ReturnType<typeof blank> | null>(null);
  const [newOpt, setNewOpt] = useState({ value: "", label_ur: "", color_hex: "" });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const current = attributes.find((a) => a.id === sel) ?? null;
  const editing = draft ?? (current ? { ...current } : null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => start(async () => {
    const r = await fn();
    if (!r.ok) { setMsg({ tone: "danger", text: r.error ?? "Failed" }); return; }
    if (ok) setMsg({ tone: "success", text: ok });
    router.refresh();
  });
  const opts = [...(current?.attribute_options ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.value.localeCompare(b.value));
  const hasOptions = editing && ["select", "multiselect", "color"].includes(editing.input_type);

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <div className="rounded-card border border-border bg-surface p-2">
        <Button type="button" size="sm" variant="accent" className="mb-2 w-full" onClick={() => { setSel(null); setDraft(blank()); setMsg(null); }}><Plus className="h-4 w-4" />New attribute</Button>
        <ul>
          {attributes.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => { setSel(a.id); setDraft(null); setMsg(null); }} aria-current={sel === a.id && !draft}
                className={cn("flex w-full items-center justify-between rounded-card px-3 py-2 text-start text-sm", sel === a.id && !draft ? "bg-surface-muted font-bold" : "hover:bg-surface-muted")}>
                <span>{a.name}</span>{a.is_variant_axis && <span className="text-xs text-orange-strong">variant</span>}
              </button>
            </li>
          ))}
          {!attributes.length && <li className="p-3 text-sm text-muted">No attributes yet.</li>}
        </ul>
      </div>

      <div className="space-y-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {editing ? (
          <>
            <form className="rounded-card border border-border bg-surface p-5" noValidate onSubmit={(e) => {
              e.preventDefault();
              const { id, ...values } = editing as AdminAttribute;
              run(async () => {
                const r = await saveAttribute(id ?? null, values);
                if (r.ok) { setDraft(null); setSel(r.id ?? null); }
                return r;
              }, "Attribute saved.");
            }}>
              <div className="grid gap-x-4 sm:grid-cols-2">
                <Field label="Name" htmlFor="a-name" required><Input id="a-name" value={editing.name} onChange={(e) => {
                  const name = e.target.value;
                  setDraft({ ...editing, name, key: editing.id ? editing.key : name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "a_$1") });
                }} /></Field>
                <Field label="Name (اردو)" htmlFor="a-name-ur"><Input id="a-name-ur" dir="rtl" value={editing.name_ur ?? ""} onChange={(e) => setDraft({ ...editing, name_ur: e.target.value })} /></Field>
                <Field label="Internal key" htmlFor="a-key" help="Used in filters; cannot contain spaces"><Input id="a-key" value={editing.key} onChange={(e) => setDraft({ ...editing, key: e.target.value })} /></Field>
                <Field label="Type" htmlFor="a-type"><Select id="a-type" value={editing.input_type} onChange={(e) => setDraft({ ...editing, input_type: e.target.value })}>{types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
                <Field label="Unit (for measurements)" htmlFor="a-unit"><Select id="a-unit" value={editing.unit_id ?? ""} onChange={(e) => setDraft({ ...editing, unit_id: e.target.value || null })}><option value="">—</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}</Select></Field>
                <Field label="Group" htmlFor="a-group"><Select id="a-group" value={editing.group_id ?? ""} onChange={(e) => setDraft({ ...editing, group_id: e.target.value || null })}><option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></Field>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ["is_variant_axis", "Defines variants (e.g. Size, Finish)"], ["is_filterable", "Show as a filter on listings"],
                  ["is_searchable", "Include in search"], ["show_in_specs", "Show in specifications"],
                  ["show_on_card", "Show on product cards"], ["is_required", "Required for products"],
                ] as const).map(([k, l]) => (
                  <Checkbox key={k} label={l} checked={Boolean(editing[k])} onChange={(e) => setDraft({ ...editing, [k]: e.target.checked })} />
                ))}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="submit" loading={pending}>Save attribute</Button>
                {draft && current && <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>}
                {editing.id && <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={() => {
                  if (!window.confirm(`Delete attribute "${editing.name}"?`)) return;
                  run(async () => { const r = await deleteAttribute(editing.id!); if (r.ok) setSel(null); return r; }, "Attribute deleted.");
                }}>Delete</Button>}
              </div>
            </form>

            {current && !draft && hasOptions && (
              <div className="rounded-card border border-border bg-surface p-5">
                <h2 className="mb-3 text-lg font-bold text-navy">Values for {current.name}</h2>
                <ul className="mb-4 divide-y divide-border">
                  {opts.map((o, i) => (
                    <OptionRow key={o.id} o={o} first={i === 0} last={i === opts.length - 1} color={current.input_type === "color"} pending={pending}
                      onSave={(v) => run(() => saveOption(current.id, o.id, v), "Value saved.")}
                      onDelete={() => window.confirm(`Delete "${o.value}"?`) && run(() => deleteOption(o.id), "Value deleted.")}
                      onMove={(d) => { const ids = opts.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; run(() => reorder("attribute_options", ids, "categories.manage", [TAG.attributes, TAG.products])); }} />
                  ))}
                  {!opts.length && <li className="py-3 text-sm text-muted">No values yet — add e.g. 2 inch, 3 inch, 4 inch.</li>}
                </ul>
                <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!newOpt.value.trim()) return; run(async () => { const r = await saveOption(current.id, null, newOpt); if (r.ok) setNewOpt({ value: "", label_ur: "", color_hex: "" }); return r; }, "Value added."); }}>
                  <div><label htmlFor="o-new" className="mb-1 block text-xs font-semibold">New value</label><Input id="o-new" className="h-10 w-48" value={newOpt.value} onChange={(e) => setNewOpt({ ...newOpt, value: e.target.value })} placeholder="e.g. 3 inch" /></div>
                  <div><label htmlFor="o-new-ur" className="mb-1 block text-xs font-semibold">اردو</label><Input id="o-new-ur" dir="rtl" className="h-10 w-36" value={newOpt.label_ur} onChange={(e) => setNewOpt({ ...newOpt, label_ur: e.target.value })} /></div>
                  {current.input_type === "color" && <input type="color" aria-label="Colour" className="h-10 w-12 rounded border border-border" value={newOpt.color_hex || "#000000"} onChange={(e) => setNewOpt({ ...newOpt, color_hex: e.target.value })} />}
                  <Button type="submit" size="sm" loading={pending}><Plus className="h-4 w-4" />Add</Button>
                </form>
              </div>
            )}
          </>
        ) : <p className="rounded-card border border-dashed border-border p-6 text-sm text-muted">Select or create an attribute.</p>}
      </div>
    </div>
  );
}

function OptionRow({ o, first, last, color, pending, onSave, onDelete, onMove }: {
  o: Option; first: boolean; last: boolean; color: boolean; pending: boolean;
  onSave: (v: { value: string; label_ur: string; color_hex: string | null }) => void; onDelete: () => void; onMove: (d: -1 | 1) => void;
}) {
  const [v, setV] = useState({ value: o.value, label_ur: o.label_ur ?? "", color_hex: o.color_hex });
  const dirty = v.value !== o.value || v.label_ur !== (o.label_ur ?? "") || v.color_hex !== o.color_hex;
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      {color && <input type="color" aria-label="Colour" className="h-9 w-10 rounded border border-border" value={v.color_hex ?? "#000000"} onChange={(e) => setV({ ...v, color_hex: e.target.value })} />}
      <Input aria-label="Value" className="h-9 w-48" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} />
      <Input aria-label="Urdu label" dir="rtl" className="h-9 w-36" value={v.label_ur} onChange={(e) => setV({ ...v, label_ur: e.target.value })} />
      {dirty && <Button type="button" size="sm" disabled={pending} onClick={() => onSave(v)}>Save</Button>}
      <span className="ms-auto flex">
        <button type="button" aria-label="Move up" disabled={first || pending} onClick={() => onMove(-1)} className="p-1.5 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
        <button type="button" aria-label="Move down" disabled={last || pending} onClick={() => onMove(1)} className="p-1.5 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
        <button type="button" aria-label={`Delete ${o.value}`} disabled={pending} onClick={onDelete} className="p-1.5 text-danger"><Trash2 className="h-4 w-4" /></button>
      </span>
    </li>
  );
}
