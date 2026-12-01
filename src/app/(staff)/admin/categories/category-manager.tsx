"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Plus } from "lucide-react";
import { deleteCategory, saveCategory, setCategoryAttributes } from "@/features/admin/catalog-actions";
import { reorder } from "@/features/admin/actions";
import { TAG } from "@/lib/data/tags";
import { slugify } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { MediaField, type PickedMedia } from "@/components/admin/fields";
import { StatusBadge } from "@/components/admin/page";

export type AdminCategory = {
  id: string; parent_id: string | null; slug: string; path: string; depth: number; name: string; name_ur: string | null;
  description: string | null; description_ur: string | null; image_media_id: string | null; banner_media_id: string | null;
  status: string; sort_order: number;
};

type Draft = Omit<AdminCategory, "id" | "path" | "depth"> & { id: string | null };
const blank = (parent: string | null): Draft => ({
  id: null, parent_id: parent, slug: "", name: "", name_ur: "", description: "", description_ur: "", image_media_id: null,
  banner_media_id: null, status: "published", sort_order: 0,
});

export function CategoryManager({ categories, attributes, assigned, productCount, previews }: {
  categories: AdminCategory[]; attributes: { id: string; name: string; input_type: string; is_variant_axis: boolean }[];
  assigned: Record<string, string[]>; productCount: Record<string, number>; previews: Record<string, PickedMedia>;
}) {
  const router = useRouter();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [attrSel, setAttrSel] = useState<string[]>([]);
  const [slugTouched, setSlugTouched] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();

  const children = useMemo(() => {
    const m = new Map<string | null, AdminCategory[]>();
    for (const c of categories) (m.get(c.parent_id) ?? m.set(c.parent_id, []).get(c.parent_id)!).push(c);
    for (const list of m.values()) list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    return m;
  }, [categories]);
  // a category cannot be moved under itself or its descendants
  const invalidParents = (id: string | null) => {
    if (!id) return new Set<string>();
    const self = categories.find((c) => c.id === id);
    return new Set(categories.filter((c) => self && (c.path === self.path || c.path.startsWith(`${self.path}/`))).map((c) => c.id));
  };

  const open = (d: Draft) => { setEdit(d); setSlugTouched(Boolean(d.id)); setErrors({}); setAttrSel(d.id ? assigned[d.id] ?? [] : []); setMsg(null); };

  const move = (c: AdminCategory, dir: -1 | 1) => {
    const sibs = children.get(c.parent_id) ?? [];
    const i = sibs.findIndex((s) => s.id === c.id);
    const j = i + dir;
    if (j < 0 || j >= sibs.length) return;
    const ids = sibs.map((s) => s.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    start(async () => {
      const r = await reorder("categories", ids, "categories.manage", [TAG.categories, TAG.menus]);
      if (!r.ok) setMsg({ tone: "danger", text: r.error });
      router.refresh();
    });
  };

  const save = () => {
    if (!edit) return;
    start(async () => {
      const r = await saveCategory(edit.id, edit);
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); setMsg({ tone: "danger", text: r.error }); return; }
      const a = await setCategoryAttributes(r.id!, attrSel);
      if (!a.ok) { setMsg({ tone: "danger", text: a.error }); return; }
      setMsg({ tone: "success", text: `Saved "${edit.name}".` });
      setEdit(null);
      router.refresh();
    });
  };

  const remove = () => {
    if (!edit?.id || !window.confirm(`Delete "${edit.name}"? This cannot be undone. (Archiving is safer.)`)) return;
    start(async () => {
      const r = await deleteCategory(edit.id!);
      if (!r.ok) { setMsg({ tone: "danger", text: r.error }); return; }
      setEdit(null); setMsg({ tone: "success", text: "Category deleted." }); router.refresh();
    });
  };

  const renderTree = (parent: string | null, depth = 0): React.ReactNode => {
    const list = children.get(parent) ?? [];
    if (!list.length) return null;
    return (
      <ul className={cn(depth > 0 && "ms-5 border-s border-border ps-2")}>
        {list.map((c, i) => {
          const kids = children.get(c.id)?.length ?? 0;
          const isCollapsed = collapsed.has(c.id);
          return (
            <li key={c.id}>
              <div className="group flex min-h-11 items-center gap-1 rounded-card px-1 hover:bg-surface-muted">
                <button type="button" className={cn("inline-flex h-8 w-8 items-center justify-center rounded", !kids && "invisible")} aria-label={isCollapsed ? `Expand ${c.name}` : `Collapse ${c.name}`} aria-expanded={!isCollapsed}
                  onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>
                  <ChevronRight className={cn("h-4 w-4 transition-transform", !isCollapsed && "rotate-90")} />
                </button>
                <button type="button" onClick={() => open({ ...c, id: c.id })} className="min-w-0 flex-1 truncate text-start font-semibold hover:text-navy">{c.name}</button>
                <span className="hidden text-xs text-muted sm:inline">{productCount[c.id] ?? 0} products</span>
                <StatusBadge value={c.status} />
                <button type="button" aria-label={`Move ${c.name} up`} disabled={i === 0 || pending} onClick={() => move(c, -1)} className="p-1.5 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label={`Move ${c.name} down`} disabled={i === list.length - 1 || pending} onClick={() => move(c, 1)} className="p-1.5 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" onClick={() => open(blank(c.id))} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-orange-strong hover:bg-white" aria-label={`Add subcategory to ${c.name}`}>
                  <Plus className="h-3.5 w-3.5" />Sub
                </button>
              </div>
              {!isCollapsed && renderTree(c.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  const bad = invalidParents(edit?.id ?? null);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_26rem]">
      <div className="rounded-card border border-border bg-surface p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <p className="text-sm text-muted">{categories.length} categories</p>
          <Button type="button" size="sm" variant="accent" onClick={() => open(blank(null))}><Plus className="h-4 w-4" />New top-level category</Button>
        </div>
        {categories.length ? renderTree(null) : <p className="p-8 text-center text-muted">No categories yet. Create your first department (e.g. &ldquo;Gas Stoves&rdquo;).</p>}
      </div>

      <div className="space-y-3">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {edit ? (
          <form className="rounded-card border border-border bg-surface p-5 lg:sticky lg:top-20" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            <h2 className="mb-4 text-lg font-bold text-navy">{edit.id ? "Edit category" : "New category"}</h2>
            <Field label="Name" htmlFor="c-name" required error={errors.name}>
              <Input id="c-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value, slug: slugTouched ? edit.slug : slugify(e.target.value) })} />
            </Field>
            <Field label="Name (اردو)" htmlFor="c-name-ur"><Input id="c-name-ur" dir="rtl" value={edit.name_ur ?? ""} onChange={(e) => setEdit({ ...edit, name_ur: e.target.value })} /></Field>
            <Field label="URL slug" htmlFor="c-slug" required error={errors.slug} help="Changing it keeps old links working (automatic redirect).">
              <Input id="c-slug" value={edit.slug} onChange={(e) => { setSlugTouched(true); setEdit({ ...edit, slug: e.target.value }); }} />
            </Field>
            <Field label="Parent category" htmlFor="c-parent" error={errors.parent_id}>
              <Select id="c-parent" value={edit.parent_id ?? ""} onChange={(e) => setEdit({ ...edit, parent_id: e.target.value || null })}>
                <option value="">— Top level —</option>
                {categories.filter((c) => !bad.has(c.id)).sort((a, b) => a.path.localeCompare(b.path)).map((c) => (
                  <option key={c.id} value={c.id}>{"— ".repeat(c.depth)}{c.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Description" htmlFor="c-desc"><Textarea id="c-desc" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Description (اردو)" htmlFor="c-desc-ur"><Textarea id="c-desc-ur" dir="rtl" value={edit.description_ur ?? ""} onChange={(e) => setEdit({ ...edit, description_ur: e.target.value })} /></Field>
            <Field label="Image" htmlFor="c-img"><MediaField id="c-img" value={edit.image_media_id} preview={edit.image_media_id ? previews[edit.image_media_id] : null} onChange={(v) => setEdit({ ...edit, image_media_id: v })} folder="categories" /></Field>
            <Field label="Banner (optional)" htmlFor="c-banner"><MediaField id="c-banner" value={edit.banner_media_id} preview={edit.banner_media_id ? previews[edit.banner_media_id] : null} onChange={(v) => setEdit({ ...edit, banner_media_id: v })} folder="categories" /></Field>
            <Field label="Status" htmlFor="c-status">
              <Select id="c-status" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                <option value="published">Published</option><option value="draft">Draft (hidden)</option><option value="archived">Archived (hides subcategories too)</option>
              </Select>
            </Field>
            <fieldset className="mb-4">
              <legend className="mb-1.5 text-sm font-semibold">Attributes for products in this category</legend>
              <p className="mb-2 text-xs text-muted">Subcategories inherit these. Manage attributes in <Link href="/admin/attributes" className="underline">Attributes &amp; sizes</Link>.</p>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {attributes.map((a) => (
                  <Checkbox key={a.id} label={<>{a.name}{a.is_variant_axis && <span className="ms-1 text-xs text-muted">(variant)</span>}</>} checked={attrSel.includes(a.id)}
                    onChange={(e) => setAttrSel((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))} />
                ))}
                {!attributes.length && <p className="text-sm text-muted">No attributes yet.</p>}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={pending}>Save</Button>
              <Button type="button" variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
              {edit.id && <Button type="button" variant="ghost" className="ms-auto text-danger" onClick={remove} disabled={pending}>Delete</Button>}
            </div>
          </form>
        ) : (
          <p className="rounded-card border border-dashed border-border p-6 text-sm text-muted">Select a category to edit it, or create a new one.</p>
        )}
      </div>
    </div>
  );
}
