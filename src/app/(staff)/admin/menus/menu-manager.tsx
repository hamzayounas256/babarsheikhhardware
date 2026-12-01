"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteMenuItem, menuTargets, saveMenuItem } from "@/features/admin/menu-actions";
import { reorder } from "@/features/admin/actions";
import { TAG } from "@/lib/data/tags";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";

export type MenuItem = {
  id: string; parent_id: string | null; label: string; label_ur: string | null; link_type: string; target_id: string | null; url: string | null;
  sort_order: number; is_visible: boolean; open_in_new_tab: boolean; is_mega: boolean;
};
type Draft = Omit<MenuItem, "id" | "sort_order"> & { id: string | null };
const blank = (parent: string | null): Draft => ({ id: null, parent_id: parent, label: "", label_ur: "", link_type: "category", target_id: null, url: "", is_visible: true, open_in_new_tab: false, is_mega: false });

export function MenuManager({ menus, menu, items }: { menus: { id: string; key: string; name: string }[]; menu: { id: string; key: string; name: string }; items: MenuItem[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const kids = useMemo(() => {
    const m = new Map<string | null, MenuItem[]>();
    for (const i of items) (m.get(i.parent_id) ?? m.set(i.parent_id, []).get(i.parent_id)!).push(i);
    for (const l of m.values()) l.sort((a, b) => a.sort_order - b.sort_order);
    return m;
  }, [items]);
  const depthOf = (id: string | null): number => { let d = 0; let cur = items.find((i) => i.id === id); while (cur?.parent_id) { d++; cur = items.find((i) => i.id === cur!.parent_id); } return d; };
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { setMsg({ tone: "danger", text: r.error ?? "Failed" }); return; }
    setMsg({ tone: "success", text: ok }); after?.(); router.refresh();
  });
  const move = (list: MenuItem[], i: number, d: -1 | 1) => {
    const ids = list.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    run(() => reorder("menu_items", ids, "cms.manage", [TAG.menus]), "Order saved.");
  };
  const render = (parent: string | null, depth = 0): React.ReactNode => {
    const list = kids.get(parent) ?? [];
    if (!list.length) return null;
    return (
      <ul className={cn(depth > 0 && "ms-6 border-s border-border ps-2")}>
        {list.map((i, k) => (
          <li key={i.id}>
            <div className={cn("flex min-h-11 items-center gap-1 rounded-card px-2 hover:bg-surface-muted", !i.is_visible && "opacity-50")}>
              <span className="flex-1 font-semibold">{i.label}<span className="ms-2 text-xs font-normal text-muted">{i.link_type}{i.url ? ` · ${i.url}` : ""}</span></span>
              <button type="button" aria-label="Move up" disabled={k === 0 || pending} onClick={() => move(list, k, -1)} className="p-1.5 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label="Move down" disabled={k === list.length - 1 || pending} onClick={() => move(list, k, 1)} className="p-1.5 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
              {depth < 2 && <button type="button" aria-label={`Add sub-item under ${i.label}`} onClick={() => setEdit(blank(i.id))} className="p-1.5"><Plus className="h-4 w-4" /></button>}
              <button type="button" aria-label={`Edit ${i.label}`} onClick={() => setEdit({ ...i })} className="p-1.5"><Pencil className="h-4 w-4" /></button>
              <button type="button" aria-label={`Delete ${i.label}`} disabled={pending} onClick={() => window.confirm(`Delete "${i.label}" and its sub-items?`) && run(() => deleteMenuItem(i.id), "Deleted.")} className="p-1.5 text-danger"><Trash2 className="h-4 w-4" /></button>
            </div>
            {render(i.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div>
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Menus">
        {menus.map((m) => <Link key={m.id} href={`/admin/menus?menu=${m.key}`} aria-current={m.id === menu.id ? "page" : undefined} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", m.id === menu.id ? "border-navy bg-navy text-white" : "border-border bg-surface hover:bg-surface-muted")}>{m.name}</Link>)}
      </nav>
      {msg && <Alert tone={msg.tone} className="mb-4">{msg.text}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="rounded-card border border-border bg-surface p-3">
          <div className="mb-2 flex justify-end"><Button size="sm" variant="accent" onClick={() => setEdit(blank(null))}><Plus className="h-4 w-4" />Add link</Button></div>
          {items.length ? render(null) : <p className="p-6 text-center text-muted">No links in {menu.name} yet.</p>}
        </div>
        {edit ? <ItemForm key={edit.id ?? `new-${edit.parent_id}`} draft={edit} items={items} depthOf={depthOf} pending={pending}
          onCancel={() => setEdit(null)} onSave={(d) => run(() => saveMenuItem(menu.id, d.id, d), "Link saved.", () => setEdit(null))} />
          : <p className="rounded-card border border-dashed border-border p-6 text-sm text-muted">Add or select a link to edit it.</p>}
      </div>
    </div>
  );
}

function ItemForm({ draft, items, depthOf, pending, onSave, onCancel }: { draft: Draft; items: MenuItem[]; depthOf: (id: string | null) => number; pending: boolean; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([]);
  const [q, setQ] = useState("");
  const internal = !["external", "custom"].includes(d.link_type);
  useEffect(() => { if (internal) { const t = setTimeout(() => menuTargets(d.link_type, q).then(setOpts), 200); return () => clearTimeout(t); } }, [d.link_type, q, internal]);
  // valid parents: not itself, not its descendants, max depth 3
  const descendants = (id: string | null): Set<string> => { const s = new Set<string>(); const walk = (p: string) => items.filter((i) => i.parent_id === p).forEach((c) => { s.add(c.id); walk(c.id); }); if (id) walk(id); return s; };
  const bad = descendants(d.id);
  return (
    <form className="h-fit rounded-card border border-border bg-surface p-5" onSubmit={(e) => { e.preventDefault(); onSave(d); }}>
      <h2 className="mb-3 text-lg font-bold">{d.id ? "Edit link" : "New link"}</h2>
      <Field label="Label" htmlFor="mi-l" required><Input id="mi-l" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} /></Field>
      <Field label="Label (اردو)" htmlFor="mi-lu"><Input id="mi-lu" dir="rtl" value={d.label_ur ?? ""} onChange={(e) => setD({ ...d, label_ur: e.target.value })} /></Field>
      <Field label="Links to" htmlFor="mi-t"><Select id="mi-t" value={d.link_type} onChange={(e) => setD({ ...d, link_type: e.target.value, target_id: null })}>
        <option value="category">A category</option><option value="product">A product</option><option value="page">A page</option><option value="brand">A brand</option>
        <option value="service">A repair service</option><option value="blog_post">An article</option><option value="custom">A website path (e.g. /products)</option><option value="external">Another website</option>
      </Select></Field>
      {internal ? (
        <Field label="Choose" htmlFor="mi-target" required>
          {d.link_type === "product" && <Input aria-label="Search products" className="mb-2" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />}
          <Select id="mi-target" value={d.target_id ?? ""} onChange={(e) => setD({ ...d, target_id: e.target.value || null, label: d.label || (opts.find((o) => o.value === e.target.value)?.label.split(" (")[0].split("/").pop() ?? "") })}>
            <option value="">— Choose —</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
      ) : (
        <Field label="Link" htmlFor="mi-url" required help={d.link_type === "custom" ? "e.g. /products, /services, /contact" : "https://…"}><Input id="mi-url" value={d.url ?? ""} onChange={(e) => setD({ ...d, url: e.target.value })} /></Field>
      )}
      <Field label="Inside" htmlFor="mi-p"><Select id="mi-p" value={d.parent_id ?? ""} onChange={(e) => setD({ ...d, parent_id: e.target.value || null })}>
        <option value="">— Top level —</option>
        {items.filter((i) => i.id !== d.id && !bad.has(i.id) && depthOf(i.id) < 2).map((i) => <option key={i.id} value={i.id}>{"— ".repeat(depthOf(i.id))}{i.label}</option>)}
      </Select></Field>
      <div className="mb-4 space-y-2">
        <Checkbox label="Visible" checked={d.is_visible} onChange={(e) => setD({ ...d, is_visible: e.target.checked })} />
        <Checkbox label="Open in a new tab" checked={d.open_in_new_tab} onChange={(e) => setD({ ...d, open_in_new_tab: e.target.checked })} />
        <Checkbox label="Wide (mega) dropdown" checked={d.is_mega} onChange={(e) => setD({ ...d, is_mega: e.target.checked })} />
      </div>
      <div className="flex gap-2"><Button type="submit" loading={pending}>Save</Button><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}
