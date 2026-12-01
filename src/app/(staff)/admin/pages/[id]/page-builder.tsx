"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Monitor, Pencil, Plus, Smartphone, Tablet, Trash2 } from "lucide-react";
import {
  addSection, cmsPickerOptions, deletePage, deleteSection, duplicateSection, productLabels, publishPage, reorderSections,
  restoreRevision, setHomePage, setSectionVisible, updatePageMeta, updateSection,
} from "@/features/admin/cms-actions";
import { layoutFields, sectionDefs, sectionTypes, type Field as FDef, type SectionType } from "@/lib/cms/sections";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { MediaField, RichTextEditor, type PickedMedia } from "@/components/admin/fields";
import { Panel } from "@/components/admin/page";

type Section = { id: string; type: string; config: Record<string, unknown>; sort_order: number; is_visible: boolean };
type PageInfo = { id: string; title: string; slug: string; template: string; status: string; is_home: boolean; is_legal: boolean; legal_approved: boolean; published_revision_id: string | null };
type Msg = { tone: "success" | "danger"; text: string } | null;

export function PageBuilder({ page, sections, revisions, previews, canPublish }: {
  page: PageInfo; sections: Section[]; revisions: { id: string; version: number; note: string | null; created_at: string; author: { full_name: string | null } | null }[];
  previews: Record<string, PickedMedia>; canPublish: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile" | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { setMsg({ tone: "danger", text: r.error ?? "Failed" }); return; }
    if (ok) setMsg({ tone: "success", text: ok });
    after?.();
    setPreviewKey((k) => k + 1);
    router.refresh();
  });
  const move = (i: number, d: -1 | 1) => {
    const ids = sections.map((s) => s.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    run(() => reorderSections(ids));
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {page.is_legal && !page.legal_approved && <Alert tone="warning">This policy is shown with a &ldquo;pending owner review&rdquo; notice until it is approved. Do not publish invented legal terms.</Alert>}

        <ol className="space-y-3">
          {sections.map((s, i) => {
            const def = sectionDefs[s.type as SectionType];
            const title = (s.config.title as string) || (s.config.text as string) || "";
            return (
              <li key={s.id} className={cn("rounded-card border bg-surface", editing === s.id ? "border-navy" : "border-border", !s.is_visible && "opacity-60")}>
                <div className="flex flex-wrap items-center gap-2 p-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-xs font-bold">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{def?.label ?? s.type}{!s.is_visible && <span className="ms-2 text-xs font-normal text-muted">(hidden)</span>}</p>
                    {title && <p className="truncate text-sm text-muted">{title}</p>}
                  </div>
                  <IconBtn label="Move up" disabled={i === 0 || pending} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></IconBtn>
                  <IconBtn label="Move down" disabled={i === sections.length - 1 || pending} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></IconBtn>
                  <IconBtn label={s.is_visible ? "Hide section" : "Show section"} disabled={pending} onClick={() => run(() => setSectionVisible(s.id, !s.is_visible))}>{s.is_visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</IconBtn>
                  <IconBtn label="Duplicate section" disabled={pending} onClick={() => run(() => duplicateSection(s.id), "Section duplicated.")}><Copy className="h-4 w-4" /></IconBtn>
                  <IconBtn label="Edit section" onClick={() => setEditing(editing === s.id ? null : s.id)}><Pencil className="h-4 w-4" /></IconBtn>
                  <IconBtn label="Delete section" disabled={pending} danger onClick={() => window.confirm(`Delete the "${def?.label}" section?`) && run(() => deleteSection(s.id), "Section deleted.")}><Trash2 className="h-4 w-4" /></IconBtn>
                </div>
                {editing === s.id && def && (
                  <div className="border-t border-border p-4">
                    <SectionForm type={s.type as SectionType} initial={s.config} previews={previews} pending={pending}
                      onSave={(config) => run(() => updateSection(s.id, s.type, config), "Section saved (draft).")} onCancel={() => setEditing(null)} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {!sections.length && <p className="rounded-card border border-dashed border-border p-8 text-center text-muted">This page has no sections yet. Add the first one below.</p>}

        {adding ? (
          <Panel title="Add a section" actions={<Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Close</Button>}>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sectionTypes.map((t) => (
                <li key={t}>
                  <button type="button" disabled={pending} onClick={() => run(async () => { const r = await addSection(page.id, t); if (r.ok) setEditing(r.id); return r; }, "Section added.", () => setAdding(false))}
                    className="h-full w-full rounded-card border border-border p-3 text-start hover:border-navy hover:bg-surface-muted">
                    <span className="block font-semibold">{sectionDefs[t].label}</span>
                    <span className="block text-xs text-muted">{sectionDefs[t].description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        ) : <Button type="button" variant="outline" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add section</Button>}

        {device && (
          <Panel title="Draft preview" actions={<Button size="sm" variant="ghost" onClick={() => setDevice(null)}>Close preview</Button>}>
            <div className="overflow-x-auto rounded-card bg-surface-muted p-3">
              <iframe key={previewKey} title="Draft preview" src={`/preview/pages/${page.id}`}
                className="mx-auto block h-[70vh] rounded-card border border-border bg-white"
                style={{ width: device === "mobile" ? 375 : device === "tablet" ? 768 : "100%" }} />
            </div>
          </Panel>
        )}
      </div>

      <div className="space-y-4">
        <Panel title="Publish">
          <div className="mb-3 flex gap-1" role="group" aria-label="Preview size">
            <Button size="sm" variant={device === "desktop" ? "primary" : "outline"} onClick={() => setDevice("desktop")} aria-label="Preview desktop"><Monitor className="h-4 w-4" /></Button>
            <Button size="sm" variant={device === "tablet" ? "primary" : "outline"} onClick={() => setDevice("tablet")} aria-label="Preview tablet"><Tablet className="h-4 w-4" /></Button>
            <Button size="sm" variant={device === "mobile" ? "primary" : "outline"} onClick={() => setDevice("mobile")} aria-label="Preview mobile"><Smartphone className="h-4 w-4" /></Button>
            <span className="ms-2 self-center text-xs text-muted">Preview draft</span>
          </div>
          {canPublish ? (
            <form onSubmit={(e) => { e.preventDefault(); run(() => publishPage(page.id, note), "Published. Visitors now see this version.", () => setNote("")); }}>
              <label htmlFor="pub-note" className="sr-only">Note</label>
              <Input id="pub-note" className="mb-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed? (optional)" maxLength={200} />
              <Button type="submit" variant="accent" className="w-full" loading={pending}>Publish</Button>
            </form>
          ) : <p className="text-sm text-muted">Ask someone with publishing rights to publish your changes.</p>}
          {page.status === "published" && <a href={page.is_home ? "/" : `/${page.slug}`} target="_blank" rel="noopener noreferrer" className="mt-3 block text-sm font-semibold text-orange-strong hover:underline">View live page ↗</a>}
        </Panel>

        <PageSettings page={page} canPublish={canPublish} pending={pending} run={run} onDeleted={() => router.push("/admin/pages")} />

        <Panel title="Revision history">
          {!revisions.length && <p className="text-sm text-muted">Never published.</p>}
          <ul className="space-y-2 text-sm">
            {revisions.map((r) => (
              <li key={r.id} className="rounded-card border border-border p-2">
                <p className="font-semibold">Version {r.version}{r.id === page.published_revision_id && <span className="ms-2 text-xs text-success">LIVE</span>}</p>
                <p className="text-xs text-muted">{formatDateTime(r.created_at)}{r.author?.full_name ? ` · ${r.author.full_name}` : ""}</p>
                {r.note && <p className="text-xs">{r.note}</p>}
                {canPublish && r.id !== page.published_revision_id && (
                  <div className="mt-1 flex gap-2">
                    <button type="button" className="text-xs font-semibold text-orange-strong hover:underline" disabled={pending}
                      onClick={() => window.confirm(`Make version ${r.version} live again?`) && run(() => restoreRevision(page.id, r.id, true), `Rolled back to version ${r.version}.`)}>Roll back</button>
                    <button type="button" className="text-xs font-semibold text-muted hover:underline" disabled={pending}
                      onClick={() => window.confirm(`Load version ${r.version} into the draft (not live)?`) && run(() => restoreRevision(page.id, r.id, false), `Version ${r.version} loaded into the draft.`)}>Load into draft</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function IconBtn({ label, children, onClick, disabled, danger }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={cn("inline-flex h-9 w-9 items-center justify-center rounded-card hover:bg-surface-muted disabled:opacity-25", danger && "text-danger")}>{children}</button>;
}

function PageSettings({ page, canPublish, pending, run, onDeleted }: { page: PageInfo; canPublish: boolean; pending: boolean; run: (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => void; onDeleted: () => void }) {
  const [v, setV] = useState({ title: page.title, slug: page.slug, template: page.template, is_legal: page.is_legal });
  return (
    <Panel title="Page settings">
      <form onSubmit={(e) => { e.preventDefault(); run(() => updatePageMeta(page.id, v), "Page settings saved."); }}>
        <Field label="Title" htmlFor="ps-t"><Input id="ps-t" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        {!page.is_home && <Field label="Address" htmlFor="ps-s" help="Old address keeps working"><Input id="ps-s" value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value })} /></Field>}
        <Field label="Layout" htmlFor="ps-l"><Select id="ps-l" value={v.template} onChange={(e) => setV({ ...v, template: e.target.value })}><option value="default">Standard</option><option value="landing">Landing</option><option value="legal">Policy</option><option value="blank">Blank</option></Select></Field>
        <Checkbox className="mb-3" label="Policy page" checked={v.is_legal} onChange={(e) => setV({ ...v, is_legal: e.target.checked })} />
        <Button type="submit" size="sm" loading={pending}>Save settings</Button>
      </form>
      <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 text-sm">
        {canPublish && page.is_legal && (
          <Checkbox label="I (the owner) have reviewed and approved this policy" checked={page.legal_approved} onChange={(e) => run(() => updatePageMeta(page.id, { legal_approved: e.target.checked }), "Approval updated.")} />
        )}
        {canPublish && !page.is_home && <button type="button" className="text-start font-semibold text-orange-strong hover:underline" disabled={pending} onClick={() => window.confirm("Use this page as the homepage?") && run(() => setHomePage(page.id), "This is now the homepage.")}>Make this the homepage</button>}
        {page.status === "published" && <button type="button" className="text-start font-semibold text-muted hover:underline" disabled={pending} onClick={() => window.confirm("Take this page off the website (archive)?") && run(() => updatePageMeta(page.id, { status: "archived" }), "Page archived.")}>Archive (take offline)</button>}
        {page.status !== "published" && !page.is_home && <button type="button" className="text-start font-semibold text-danger hover:underline" disabled={pending} onClick={() => window.confirm("Delete this page permanently?") && run(async () => { const r = await deletePage(page.id); if (r.ok) onDeleted(); return r; })}>Delete page</button>}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Generated section form
// ---------------------------------------------------------------------------
function SectionForm({ type, initial, previews, onSave, onCancel, pending }: {
  type: SectionType; initial: Record<string, unknown>; previews: Record<string, PickedMedia>;
  onSave: (c: Record<string, unknown>) => void; onCancel: () => void; pending: boolean;
}) {
  const [c, setC] = useState<Record<string, unknown>>(initial);
  const def = sectionDefs[type];
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(c); }}>
      <div className="grid gap-x-4 md:grid-cols-2">
        {def.fields.map((f) => <FieldControl key={f.name} f={f} value={c} onChange={setC} previews={previews} />)}
      </div>
      <details className="mb-4 rounded-card border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Layout & spacing</summary>
        <div className="mt-3 grid gap-x-4 md:grid-cols-3">{layoutFields.map((f) => <FieldControl key={f.name} f={f} value={c} onChange={setC} previews={previews} />)}</div>
      </details>
      <div className="flex gap-2"><Button type="submit" loading={pending}>Save section</Button><Button type="button" variant="outline" onClick={onCancel}>Close</Button></div>
    </form>
  );
}

function FieldControl({ f, value, onChange, previews, prefix = "" }: {
  f: FDef; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; previews: Record<string, PickedMedia>; prefix?: string;
}) {
  const id = `sf-${prefix}${f.name}`;
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  const str = (k: string) => (value[k] as string | undefined) ?? "";
  const wide = ["html", "list", "products", "textarea"].includes(f.type);
  const one = (k: string, dir: "ltr" | "rtl" = "ltr") => {
    switch (f.type) {
      case "textarea": return <Textarea id={`${id}${k === f.name ? "" : "-ur"}`} dir={dir} rows={2} value={str(k)} onChange={(e) => set(k, e.target.value)} />;
      case "html": return <RichTextEditor id={`${id}${k === f.name ? "" : "-ur"}`} dir={dir} value={str(k)} onChange={(h) => set(k, h)} />;
      default: return <Input id={`${id}${k === f.name ? "" : "-ur"}`} dir={dir} value={str(k)} onChange={(e) => set(k, e.target.value)} placeholder={f.type === "url" ? "/products or https://…" : undefined} />;
    }
  };
  let control: React.ReactNode;
  switch (f.type) {
    case "text": case "textarea": case "html": case "url":
      control = one(f.name); break;
    case "number":
      control = <Input id={id} type="number" min={f.min} max={f.max} value={value[f.name] === undefined ? "" : String(value[f.name])} onChange={(e) => set(f.name, e.target.value === "" ? undefined : Number(e.target.value))} />; break;
    case "boolean":
      return <Checkbox className="mb-4" label={f.label} checked={Boolean(value[f.name])} onChange={(e) => set(f.name, e.target.checked)} />;
    case "select":
      control = <Select id={id} value={str(f.name) || String(f.default ?? "")} onChange={(e) => set(f.name, e.target.value)}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>; break;
    case "media":
      control = <MediaField id={id} value={str(f.name) || null} preview={previews[str(f.name)] ?? null} onChange={(v) => set(f.name, v ?? undefined)} folder="pages" />; break;
    case "category": case "brand": case "gallery":
      control = <PickerSelect id={id} kind={f.type === "category" ? "categories" : f.type === "brand" ? "brands" : "gallery"} value={str(f.name)} onChange={(v) => set(f.name, v || undefined)} />; break;
    case "categories": case "brands": case "services":
      control = <PickerMulti kind={f.type} value={(value[f.name] as string[]) ?? []} onChange={(v) => set(f.name, v)} />; break;
    case "products":
      control = <ProductPicker value={(value[f.name] as string[]) ?? []} onChange={(v) => set(f.name, v)} />; break;
    case "list": {
      const items = (value[f.name] as Record<string, unknown>[]) ?? [];
      control = (
        <div className="space-y-3">
          {items.map((it, i) => (
            <div key={i} className="rounded-card border border-border p-3">
              <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">#{i + 1}</span>
                <span className="flex">
                  <IconBtn label="Move up" disabled={i === 0} onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(f.name, n); }}><ArrowUp className="h-4 w-4" /></IconBtn>
                  <IconBtn label="Remove" danger onClick={() => set(f.name, items.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></IconBtn>
                </span>
              </div>
              <div className="grid gap-x-3 md:grid-cols-2">
                {f.fields!.map((sf) => <FieldControl key={sf.name} f={sf} prefix={`${f.name}-${i}-`} value={it} previews={previews} onChange={(nv) => set(f.name, items.map((x, k) => (k === i ? nv : x)))} />)}
              </div>
            </div>
          ))}
          {items.length < (f.max ?? 20) && <Button type="button" size="sm" variant="outline" onClick={() => set(f.name, [...items, {}])}><Plus className="h-4 w-4" />Add</Button>}
        </div>
      );
      break;
    }
  }
  return (
    <div className={cn(wide && "md:col-span-2")}>
      <Field label={f.label} htmlFor={id} required={f.required} help={f.help}>{control}</Field>
      {f.translatable && ["text", "textarea", "html"].includes(f.type) && (
        <Field label={`${f.label} (اردو)`} htmlFor={`${id}-ur`} help="Optional — English is shown when empty.">{one(`${f.name}_ur`, "rtl")}</Field>
      )}
    </div>
  );
}

function PickerSelect({ id, kind, value, onChange }: { id: string; kind: "categories" | "brands" | "gallery"; value: string; onChange: (v: string) => void }) {
  const [opts, setOpts] = useState<{ value: string; label: string }[] | null>(null);
  useEffect(() => { cmsPickerOptions(kind).then(setOpts); }, [kind]);
  return <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={!opts}><option value="">{opts ? "— Choose —" : "Loading…"}</option>{opts?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
}

function PickerMulti({ kind, value, onChange }: { kind: "categories" | "brands" | "services"; value: string[]; onChange: (v: string[]) => void }) {
  const [opts, setOpts] = useState<{ value: string; label: string }[] | null>(null);
  useEffect(() => { cmsPickerOptions(kind).then(setOpts); }, [kind]);
  if (!opts) return <p className="text-sm text-muted">Loading…</p>;
  if (!opts.length) return <p className="text-sm text-muted">Nothing to choose yet.</p>;
  return (
    <div className="max-h-48 space-y-1 overflow-y-auto rounded-card border border-border p-2">
      {opts.map((o) => <Checkbox key={o.value} label={o.label} checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} />)}
    </div>
  );
}

function ProductPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ value: string; label: string }[]>([]);
  const key = useMemo(() => value.join(","), [value]);
  useEffect(() => { if (value.length) productLabels(value).then((l) => setLabels((c) => ({ ...c, ...l }))); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => { if (q.length >= 2) cmsPickerOptions("products", q).then(setHits); else setHits([]); }, 250); return () => clearTimeout(t); }, [q]);
  return (
    <div>
      <ul className="mb-2 space-y-1">
        {value.map((id, i) => (
          <li key={id} className="flex items-center gap-2 rounded-card border border-border px-2 py-1 text-sm">
            <span className="flex-1">{labels[id] ?? "…"}</span>
            <IconBtn label="Move up" disabled={i === 0} onClick={() => { const n = [...value]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><ArrowUp className="h-4 w-4" /></IconBtn>
            <IconBtn label="Remove" danger onClick={() => onChange(value.filter((x) => x !== id))}><Trash2 className="h-4 w-4" /></IconBtn>
          </li>
        ))}
      </ul>
      <div className="relative">
        <Input aria-label="Find a published product" placeholder="Type to find a published product…" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.length > 0 && (
          <ul className="absolute inset-x-0 top-12 z-10 rounded-card border border-border bg-surface shadow-card">
            {hits.filter((h) => !value.includes(h.value)).map((h) => (
              <li key={h.value}><button type="button" className="block w-full px-3 py-2 text-start text-sm hover:bg-surface-muted" onClick={() => { onChange([...value, h.value]); setLabels((l) => ({ ...l, [h.value]: h.label })); setQ(""); }}>{h.label}</button></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
