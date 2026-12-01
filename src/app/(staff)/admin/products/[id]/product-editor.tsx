"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { archiveVariant, saveProduct, saveSeo, saveVariant, searchProductsAdmin, setProductMedia, deleteDraftProduct } from "@/features/admin/catalog-actions";
import { slugify, formatQty } from "@/lib/utils/format";
import { mediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { MediaPickerDialog, RichTextEditor, type PickedMedia } from "@/components/admin/fields";
import { Panel } from "@/components/admin/page";

type Attr = { id: string; name: string; input_type: string; is_variant_axis: boolean; sort_order: number; unit: { code: string } | null; attribute_options: { id: string; value: string; sort_order: number }[] };
type Variant = {
  id: string; sku: string; barcode: string | null; name: string | null; retail_price: string | null; discount_price: string | null;
  selling_unit_id: string | null; weight_kg: string | null; track_inventory: boolean; availability: string; is_active: boolean;
  is_default: boolean; sort_order: number; archived_at: string | null; variant_attribute_values: { attribute_id: string; option_id: string | null }[];
};
export type EditorData = {
  product: (Record<string, unknown> & {
    id: string; name: string; slug: string; status: string;
    product_categories: { category_id: string; is_primary: boolean }[]; product_aliases: { alias: string; kind: string }[];
    product_attribute_values: { attribute_id: string; option_id: string | null; value_text: string | null; value_number: string | null; value_number_max: string | null; value_bool: boolean | null }[];
    product_media: { media_id: string; role: "gallery" | "document"; sort_order: number; is_primary: boolean }[];
    related_products: { related_product_id: string; kind: string; sort_order: number }[];
    product_compatibility: { appliance_model_id: string; is_verified: boolean; notes: string | null }[];
    product_variants: Variant[];
    private?: Record<string, { purchase_cost: string | null; wholesale_price: string | null }>;
    stock?: Record<string, number>; relatedNames?: Record<string, string>;
    seo?: { title: string | null; description: string | null; noindex: boolean } | null;
  }) | null;
  previews: Record<string, PickedMedia>; canCosts: boolean; canStock: boolean;
  categories: { id: string; name: string; path: string; depth: number; status: string }[];
  brands: { id: string; name: string }[]; units: { id: string; name: string; code: string }[];
  attributes: Attr[]; models: { id: string; appliance_type: string; model_number: string; name: string | null; brand: { name: string } | null }[];
};

const tabs = ["Details", "Variants & prices", "Images & files", "Specifications", "Compatibility & related", "SEO"] as const;
type Msg = { tone: "success" | "danger" | "warning"; text: string } | null;

export function ProductEditor({ data }: { data: EditorData }) {
  const router = useRouter();
  const p = data.product;
  const [tab, setTab] = useState<(typeof tabs)[number]>("Details");
  const [msg, setMsg] = useState<Msg>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [slugTouched, setSlugTouched] = useState(Boolean(p));

  const s = (k: string) => (p?.[k] as string | null) ?? "";
  const [f, setF] = useState(() => ({
    name: s("name"), name_ur: s("name_ur"), slug: s("slug"), product_type: s("product_type") || "simple", brand_id: s("brand_id"),
    model_number: s("model_number"), manufacturer_part_number: s("manufacturer_part_number"),
    short_description: s("short_description"), short_description_ur: s("short_description_ur"), description: s("description"), description_ur: s("description_ur"),
    warranty_text: s("warranty_text"), warranty_text_ur: s("warranty_text_ur"), compatibility_notes: s("compatibility_notes"),
    requires_professional_installation: Boolean(p?.requires_professional_installation), video_urls: ((p?.video_urls as string[]) ?? []).join("\n"),
    price_mode: s("price_mode") || "fixed", selling_unit_id: s("selling_unit_id"), is_featured: Boolean(p?.is_featured), is_new_arrival: Boolean(p?.is_new_arrival),
    status: s("status") || "draft",
    category_ids: p?.product_categories.map((c) => c.category_id) ?? [], primary_category_id: p?.product_categories.find((c) => c.is_primary)?.category_id ?? "",
    aliases: p?.product_aliases.map((a) => a.alias) ?? [],
    specifications: ((p?.specifications as { label: string; label_ur?: string; value: string }[]) ?? []),
    attrValues: (p?.product_attribute_values ?? []).reduce<Record<string, { option_ids: string[]; value_text?: string; value_number?: string; value_number_max?: string; value_bool?: boolean }>>((m, v) => {
      const cur = (m[v.attribute_id] ??= { option_ids: [] });
      if (v.option_id) cur.option_ids.push(v.option_id);
      if (v.value_text) cur.value_text = v.value_text;
      if (v.value_number !== null) cur.value_number = String(Number(v.value_number));
      if (v.value_number_max !== null) cur.value_number_max = String(Number(v.value_number_max));
      if (v.value_bool !== null) cur.value_bool = v.value_bool;
      return m;
    }, {}),
    related: (p?.related_products ?? []).sort((a, b) => a.sort_order - b.sort_order).map((r) => ({ product_id: r.related_product_id, kind: r.kind, name: p?.relatedNames?.[r.related_product_id] ?? r.related_product_id })),
    compatibility: (p?.product_compatibility ?? []).map((c) => ({ ...c, notes: c.notes ?? "" })),
  }));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((c) => ({ ...c, [k]: v }));

  const save = (statusOverride?: string) => {
    setMsg(null);
    const payload = {
      id: p?.id ?? null, ...f, status: statusOverride ?? f.status,
      brand_id: f.brand_id || null, selling_unit_id: f.selling_unit_id || null, primary_category_id: f.primary_category_id || null,
      video_urls: f.video_urls.split(/\s+/).map((x) => x.trim()).filter(Boolean),
      aliases: f.aliases.map((alias) => ({ alias, kind: /[؀-ۿ]/.test(alias) ? "urdu" : "roman_urdu" })),
      specifications: f.specifications.filter((x) => x.label.trim() && x.value.trim()),
      attribute_values: Object.entries(f.attrValues).map(([attribute_id, v]) => ({ attribute_id, ...v })),
      related: f.related.map(({ product_id, kind }) => ({ product_id, kind })),
      compatibility: f.compatibility,
    };
    start(async () => {
      const r = await saveProduct(payload);
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); setMsg({ tone: "danger", text: r.error }); return; }
      setErrors({});
      if (statusOverride) set("status", statusOverride);
      if (!p) { router.push(`/admin/products/${r.id}?created=1`); return; }
      setMsg({ tone: "success", text: "Product saved." });
      router.refresh();
    });
  };

  const axisAttrs = data.attributes.filter((a) => a.is_variant_axis);
  const specAttrs = data.attributes.filter((a) => !a.is_variant_axis);
  const activeVariants = p?.product_variants.filter((v) => !v.archived_at) ?? [];

  return (
    <div>
      {msg && <Alert tone={msg.tone} className="mb-4">{msg.text}</Alert>}
      {!p && <Alert tone="info" className="mb-4">Fill in the details and create the product. You can then add variants (sizes, prices, stock), images and publish it.</Alert>}
      <div role="tablist" aria-label="Product sections" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {tabs.map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} disabled={!p && t !== "Details"} onClick={() => setTab(t)}
            className={cn("-mb-px rounded-t-card border-b-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-40",
              tab === t ? "border-navy text-navy" : "border-transparent text-muted hover:text-foreground")}>
            {t}{t === "Variants & prices" && p ? ` (${activeVariants.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "Details" && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-6">
            <Panel>
              <Field label="Product name" htmlFor="p-name" required error={errors.name}>
                <Input id="p-name" value={f.name} maxLength={200} onChange={(e) => { set("name", e.target.value); if (!slugTouched) set("slug", slugify(e.target.value)); }} />
              </Field>
              <Field label="Product name (اردو)" htmlFor="p-name-ur"><Input id="p-name-ur" dir="rtl" value={f.name_ur} onChange={(e) => set("name_ur", e.target.value)} /></Field>
              <Field label="URL slug" htmlFor="p-slug" required error={errors.slug} help="Changing it later keeps the old link working.">
                <Input id="p-slug" value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value); }} />
              </Field>
              <div className="grid gap-x-4 sm:grid-cols-2">
                <Field label="Model number" htmlFor="p-model"><Input id="p-model" value={f.model_number} onChange={(e) => set("model_number", e.target.value)} /></Field>
                <Field label="Manufacturer part number" htmlFor="p-mpn"><Input id="p-mpn" value={f.manufacturer_part_number} onChange={(e) => set("manufacturer_part_number", e.target.value)} /></Field>
              </div>
              <Field label="Short description" htmlFor="p-short"><Textarea id="p-short" rows={2} maxLength={500} value={f.short_description} onChange={(e) => set("short_description", e.target.value)} /></Field>
              <Field label="Short description (اردو)" htmlFor="p-short-ur"><Textarea id="p-short-ur" rows={2} dir="rtl" value={f.short_description_ur} onChange={(e) => set("short_description_ur", e.target.value)} /></Field>
              <Field label="Full description" htmlFor="p-desc"><RichTextEditor id="p-desc" value={f.description} onChange={(v) => set("description", v)} /></Field>
              <Field label="Full description (اردو)" htmlFor="p-desc-ur"><RichTextEditor id="p-desc-ur" dir="rtl" value={f.description_ur} onChange={(v) => set("description_ur", v)} /></Field>
            </Panel>
            <Panel title="Search words">
              <p className="mb-2 text-sm text-muted">Other names customers use, e.g. <em>chulha, chula, چولہا, kabza</em>. Press Enter to add.</p>
              <ChipInput values={f.aliases} onChange={(v) => set("aliases", v)} label="Add search word" />
            </Panel>
            <Panel title="Warranty & safety">
              <Field label="Warranty" htmlFor="p-war"><Textarea id="p-war" rows={2} value={f.warranty_text} onChange={(e) => set("warranty_text", e.target.value)} /></Field>
              <Field label="Warranty (اردو)" htmlFor="p-war-ur"><Textarea id="p-war-ur" rows={2} dir="rtl" value={f.warranty_text_ur} onChange={(e) => set("warranty_text_ur", e.target.value)} /></Field>
              <Checkbox label="Gas / electrical part: show professional-installation safety notice" checked={f.requires_professional_installation} onChange={(e) => set("requires_professional_installation", e.target.checked)} />
              <Field className="mt-4" label="Video links (YouTube etc.), one per line" htmlFor="p-vid" error={errors.video_urls ?? errors["video_urls.0"]}>
                <Textarea id="p-vid" rows={2} value={f.video_urls} onChange={(e) => set("video_urls", e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
              </Field>
            </Panel>
          </div>
          <div className="space-y-4">
            <Panel>
              <Field label="Status" htmlFor="p-status">
                <Select id="p-status" value={f.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="draft">Draft (hidden)</option><option value="published" disabled={!activeVariants.length}>Published{!activeVariants.length ? " (add a variant first)" : ""}</option><option value="archived">Archived</option>
                </Select>
              </Field>
              <Field label="Product type" htmlFor="p-type">
                <Select id="p-type" value={f.product_type} onChange={(e) => set("product_type", e.target.value)}>
                  <option value="simple">Simple product</option><option value="variable">Product with options (sizes…)</option><option value="spare_part">Spare part</option><option value="quote_only">Quotation only</option>
                </Select>
              </Field>
              <Field label="Pricing" htmlFor="p-pm" help={f.price_mode === "request_quote" ? "No price is stored or shown; customers request a quote." : undefined}>
                <Select id="p-pm" value={f.price_mode} onChange={(e) => set("price_mode", e.target.value)}><option value="fixed">Show prices</option><option value="request_quote">Price on request</option></Select>
              </Field>
              <Field label="Brand" htmlFor="p-brand"><Select id="p-brand" value={f.brand_id} onChange={(e) => set("brand_id", e.target.value)}><option value="">—</option>{data.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
              <Field label="Selling unit" htmlFor="p-unit"><Select id="p-unit" value={f.selling_unit_id} onChange={(e) => set("selling_unit_id", e.target.value)}><option value="">—</option>{data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
              <Checkbox className="mb-2" label="Featured" checked={f.is_featured} onChange={(e) => set("is_featured", e.target.checked)} />
              <Checkbox label="New arrival" checked={f.is_new_arrival} onChange={(e) => set("is_new_arrival", e.target.checked)} />
            </Panel>
            <Panel title="Categories">
              <div className="max-h-72 space-y-1 overflow-y-auto">
                {data.categories.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2" style={{ paddingInlineStart: c.depth * 14 }}>
                    <Checkbox label={<span className={c.status !== "published" ? "text-muted" : ""}>{c.name}</span>} checked={f.category_ids.includes(c.id)}
                      onChange={(e) => set("category_ids", e.target.checked ? [...f.category_ids, c.id] : f.category_ids.filter((x) => x !== c.id))} />
                    {f.category_ids.includes(c.id) && (
                      <label className="flex items-center gap-1 text-xs text-muted"><input type="radio" name="primary" checked={(f.primary_category_id || f.category_ids[0]) === c.id} onChange={() => set("primary_category_id", c.id)} />main</label>
                    )}
                  </div>
                ))}
                {!data.categories.length && <p className="text-sm text-muted">Create categories first.</p>}
              </div>
            </Panel>
            <div className="sticky top-20 flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
              <Button type="submit" loading={pending}>{p ? "Save product" : "Create product"}</Button>
              {p && f.status !== "published" && activeVariants.length > 0 && <Button type="button" variant="accent" disabled={pending} onClick={() => save("published")}>Save & publish</Button>}
              {p && f.status === "draft" && (
                <Button type="button" variant="ghost" className="text-danger" disabled={pending} onClick={() => {
                  if (!window.confirm("Delete this draft product permanently?")) return;
                  start(async () => { const r = await deleteDraftProduct(p.id); if (r.ok) router.push("/admin/products"); else setMsg({ tone: "danger", text: r.error }); });
                }}>Delete draft</Button>
              )}
            </div>
          </div>
        </form>
      )}

      {tab === "Variants & prices" && p && (
        <VariantsTab productId={p.id} variants={p.product_variants} axes={axisAttrs} units={data.units} canCosts={data.canCosts} canStock={data.canStock}
          priv={p.private ?? {}} stock={p.stock ?? {}} priceMode={f.price_mode} onMsg={setMsg} />
      )}

      {tab === "Images & files" && p && <MediaTab productId={p.id} initial={p.product_media} previews={data.previews} onMsg={setMsg} />}

      {tab === "Specifications" && p && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6">
          <Panel title="Attributes">
            <p className="mb-3 text-sm text-muted">Values used for filters and the specifications table. Size/option attributes are set per variant instead.</p>
            <div className="grid gap-x-6 md:grid-cols-2">
              {specAttrs.map((a) => {
                const v = f.attrValues[a.id] ?? { option_ids: [] };
                const update = (nv: typeof v) => set("attrValues", { ...f.attrValues, [a.id]: nv });
                const label = `${a.name}${a.unit ? ` (${a.unit.code})` : ""}`;
                if (["select", "color"].includes(a.input_type)) return (
                  <Field key={a.id} label={label} htmlFor={`attr-${a.id}`}><Select id={`attr-${a.id}`} value={v.option_ids[0] ?? ""} onChange={(e) => update({ option_ids: e.target.value ? [e.target.value] : [] })}><option value="">—</option>{a.attribute_options.sort((x, y) => x.sort_order - y.sort_order).map((o) => <option key={o.id} value={o.id}>{o.value}</option>)}</Select></Field>
                );
                if (a.input_type === "multiselect") return (
                  <fieldset key={a.id} className="mb-4"><legend className="mb-1.5 text-sm font-semibold">{label}</legend><div className="flex flex-wrap gap-3">{a.attribute_options.map((o) => (
                    <Checkbox key={o.id} label={o.value} checked={v.option_ids.includes(o.id)} onChange={(e) => update({ option_ids: e.target.checked ? [...v.option_ids, o.id] : v.option_ids.filter((x) => x !== o.id) })} />
                  ))}</div></fieldset>
                );
                if (a.input_type === "boolean") return <Checkbox key={a.id} className="mb-4" label={label} checked={Boolean(v.value_bool)} onChange={(e) => update({ option_ids: [], value_bool: e.target.checked })} />;
                if (a.input_type === "range") return (
                  <Field key={a.id} label={label} htmlFor={`attr-${a.id}`}><div className="flex gap-2"><Input id={`attr-${a.id}`} type="number" step="any" aria-label={`${a.name} minimum`} value={v.value_number ?? ""} onChange={(e) => update({ ...v, option_ids: [], value_number: e.target.value })} /><Input type="number" step="any" aria-label={`${a.name} maximum`} value={v.value_number_max ?? ""} onChange={(e) => update({ ...v, option_ids: [], value_number_max: e.target.value })} /></div></Field>
                );
                if (["number", "decimal", "measurement"].includes(a.input_type)) return <Field key={a.id} label={label} htmlFor={`attr-${a.id}`}><Input id={`attr-${a.id}`} type="number" step="any" value={v.value_number ?? ""} onChange={(e) => update({ option_ids: [], value_number: e.target.value })} /></Field>;
                return <Field key={a.id} label={label} htmlFor={`attr-${a.id}`}><Input id={`attr-${a.id}`} value={v.value_text ?? ""} onChange={(e) => update({ option_ids: [], value_text: e.target.value })} /></Field>;
              })}
              {!specAttrs.length && <p className="text-sm text-muted">No attributes yet. Create them under Attributes &amp; sizes.</p>}
            </div>
          </Panel>
          <Panel title="Additional specifications">
            {f.specifications.map((sp, i) => (
              <div key={i} className="mb-2 flex flex-wrap gap-2">
                <Input aria-label="Label" placeholder="Label (e.g. Material)" className="w-48" value={sp.label} onChange={(e) => set("specifications", f.specifications.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
                <Input aria-label="Value" placeholder="Value" className="flex-1" value={sp.value} onChange={(e) => set("specifications", f.specifications.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} />
                <button type="button" aria-label="Remove" onClick={() => set("specifications", f.specifications.filter((_, k) => k !== i))} className="p-2 text-danger"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => set("specifications", [...f.specifications, { label: "", value: "" }])}><Plus className="h-4 w-4" />Add row</Button>
          </Panel>
          <Button type="submit" loading={pending}>Save specifications</Button>
        </form>
      )}

      {tab === "Compatibility & related" && p && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6">
          <Panel title="Compatible appliance models">
            <Alert tone="warning" className="mb-3">Only tick &ldquo;Verified&rdquo; when you have confirmed the part fits. Unverified rows are never shown to customers.</Alert>
            {f.compatibility.map((c, i) => (
              <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                <Select aria-label="Appliance model" className="w-72" value={c.appliance_model_id} onChange={(e) => set("compatibility", f.compatibility.map((x, k) => (k === i ? { ...x, appliance_model_id: e.target.value } : x)))}>
                  {data.models.map((m) => <option key={m.id} value={m.id}>{[m.brand?.name, m.appliance_type, m.model_number].filter(Boolean).join(" · ")}</option>)}
                </Select>
                <Checkbox label="Verified" checked={c.is_verified} onChange={(e) => set("compatibility", f.compatibility.map((x, k) => (k === i ? { ...x, is_verified: e.target.checked } : x)))} />
                <Input aria-label="Notes" placeholder="Notes" className="flex-1" value={c.notes} onChange={(e) => set("compatibility", f.compatibility.map((x, k) => (k === i ? { ...x, notes: e.target.value } : x)))} />
                <button type="button" aria-label="Remove" onClick={() => set("compatibility", f.compatibility.filter((_, k) => k !== i))} className="p-2 text-danger"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {data.models.length ? (
              <Button type="button" size="sm" variant="outline" onClick={() => set("compatibility", [...f.compatibility, { appliance_model_id: data.models[0].id, is_verified: false, notes: "" }])}><Plus className="h-4 w-4" />Add model</Button>
            ) : <p className="text-sm text-muted">Add appliance models first (Catalog → Appliance models).</p>}
            <Field className="mt-4" label="Compatibility notes (shown publicly)" htmlFor="p-compat"><Textarea id="p-compat" value={f.compatibility_notes} onChange={(e) => set("compatibility_notes", e.target.value)} /></Field>
          </Panel>
          <Panel title="Related products">
            <RelatedPicker value={f.related} onChange={(v) => set("related", v)} selfId={p.id} />
          </Panel>
          <Button type="submit" loading={pending}>Save</Button>
        </form>
      )}

      {tab === "SEO" && p && <SeoTab productId={p.id} initial={p.seo ?? null} onMsg={setMsg} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
function ChipInput({ values, onChange, label }: { values: string[]; onChange: (v: string[]) => void; label: string }) {
  const [v, setV] = useState("");
  const add = () => { const t = v.trim(); if (t && !values.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...values, t].slice(0, 50)); setV(""); };
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-2">
        {values.map((x) => (
          <li key={x} className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-sm">
            {x}<button type="button" aria-label={`Remove ${x}`} onClick={() => onChange(values.filter((y) => y !== x))}><X className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
      <Input aria-label={label} placeholder={label} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} onBlur={add} />
    </div>
  );
}

function RelatedPicker({ value, onChange, selfId }: { value: { product_id: string; kind: string; name: string }[]; onChange: (v: { product_id: string; kind: string; name: string }[]) => void; selfId: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; status: string }[]>([]);
  const [, start] = useTransition();
  return (
    <div>
      <ul className="mb-3 space-y-2">
        {value.map((r, i) => (
          <li key={r.product_id} className="flex flex-wrap items-center gap-2 rounded-card border border-border p-2">
            <span className="flex-1 font-semibold">{r.name}</span>
            <Select aria-label="Relationship" className="h-9 w-36" value={r.kind} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, kind: e.target.value } : x)))}>
              <option value="related">Related</option><option value="similar">Similar</option><option value="accessory">Accessory</option>
            </Select>
            <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))} className="p-2 text-danger"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="relative max-w-md">
        <Input aria-label="Find a product" placeholder="Type to find a product…" value={q} onChange={(e) => { setQ(e.target.value); const term = e.target.value; start(async () => setResults(await searchProductsAdmin(term))); }} />
        {q.length >= 2 && results.length > 0 && (
          <ul className="absolute inset-x-0 top-12 z-10 rounded-card border border-border bg-surface shadow-card">
            {results.filter((r) => r.id !== selfId && !value.some((v) => v.product_id === r.id)).map((r) => (
              <li key={r.id}><button type="button" className="block w-full px-3 py-2 text-start text-sm hover:bg-surface-muted" onClick={() => { onChange([...value, { product_id: r.id, kind: "related", name: r.name }]); setQ(""); setResults([]); }}>{r.name} <span className="text-xs text-muted">{r.status}</span></button></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
type VRow = {
  id: string | null; sku: string; barcode: string; name: string; retail_price: string; discount_price: string; purchase_cost: string; wholesale_price: string;
  selling_unit_id: string; weight_kg: string; track_inventory: boolean; availability: string; is_active: boolean; is_default: boolean; options: Record<string, string>; archived: boolean;
};

function VariantsTab({ productId, variants, axes, canCosts, canStock, priv, stock, priceMode, onMsg }: {
  productId: string; variants: Variant[]; axes: Attr[]; units: { id: string; name: string }[]; canCosts: boolean; canStock: boolean;
  priv: Record<string, { purchase_cost: string | null; wholesale_price: string | null }>; stock: Record<string, number>; priceMode: string; onMsg: (m: Msg) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showArchived, setShowArchived] = useState(false);
  const toRow = (v: Variant): VRow => ({
    id: v.id, sku: v.sku, barcode: v.barcode ?? "", name: v.name ?? "", retail_price: v.retail_price ?? "", discount_price: v.discount_price ?? "",
    purchase_cost: priv[v.id]?.purchase_cost ?? "", wholesale_price: priv[v.id]?.wholesale_price ?? "", selling_unit_id: v.selling_unit_id ?? "",
    weight_kg: v.weight_kg ?? "", track_inventory: v.track_inventory, availability: v.availability, is_active: v.is_active, is_default: v.is_default,
    options: Object.fromEntries(v.variant_attribute_values.filter((a) => a.option_id).map((a) => [a.attribute_id, a.option_id!])), archived: Boolean(v.archived_at),
  });
  const [rows, setRows] = useState<VRow[]>(() => variants.sort((a, b) => a.sort_order - b.sort_order).map(toRow));
  const usedAxes = useMemo(() => {
    const ids = new Set(rows.flatMap((r) => Object.keys(r.options)));
    return axes.filter((a) => ids.has(a.id));
  }, [rows, axes]);
  const [chosenAxes, setChosenAxes] = useState<string[]>(() => usedAxes.map((a) => a.id));
  const axisList = axes.filter((a) => chosenAxes.includes(a.id));
  const [gen, setGen] = useState<Record<string, string[]>>({});

  const update = (i: number, patch: Partial<VRow>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const saveRow = (i: number) => {
    const r = rows[i];
    start(async () => {
      const res = await saveVariant({
        id: r.id, product_id: productId, sku: r.sku, barcode: r.barcode, name: r.name, retail_price: r.retail_price, discount_price: r.discount_price,
        purchase_cost: r.purchase_cost, wholesale_price: r.wholesale_price, include_private: canCosts, selling_unit_id: r.selling_unit_id,
        weight_kg: r.weight_kg, track_inventory: r.track_inventory, availability: r.availability, is_active: r.is_active, is_default: r.is_default,
        sort_order: i, attributes: axisList.map((a) => ({ attribute_id: a.id, option_id: r.options[a.id] ?? "" })),
      });
      if (!res.ok) { onMsg({ tone: "danger", text: `${r.sku || "Variant"}: ${res.error}` }); return; }
      update(i, { id: res.id ?? r.id });
      onMsg({ tone: "success", text: `Saved ${r.sku}.` });
      router.refresh();
    });
  };
  const blankRow = (options: Record<string, string> = {}): VRow => ({
    id: null, sku: "", barcode: "", name: "", retail_price: "", discount_price: "", purchase_cost: "", wholesale_price: "", selling_unit_id: "",
    weight_kg: "", track_inventory: true, availability: "in_stock", is_active: true, is_default: rows.length === 0, options, archived: false,
  });
  const combos = () => {
    const lists = axisList.map((a) => (gen[a.id] ?? []).map((o) => ({ a: a.id, o })));
    if (lists.some((l) => !l.length)) return [];
    return lists.reduce<{ a: string; o: string }[][]>((acc, l) => acc.flatMap((c) => l.map((x) => [...c, x])), [[]]);
  };
  const existingSig = new Set(rows.filter((r) => !r.archived).map((r) => axisList.map((a) => r.options[a.id] ?? "").join("|")));
  const visible = rows.map((r, i) => ({ r, i })).filter(({ r }) => showArchived || !r.archived);

  return (
    <div className="space-y-6">
      {priceMode === "request_quote" && <Alert tone="info">This product is &ldquo;price on request&rdquo;: prices you enter are not stored or shown.</Alert>}
      {axes.length > 0 && (
        <Panel title="Options that create variants">
          <div className="flex flex-wrap gap-4">
            {axes.map((a) => <Checkbox key={a.id} label={a.name} checked={chosenAxes.includes(a.id)} onChange={(e) => setChosenAxes((c) => (e.target.checked ? [...c, a.id] : c.filter((x) => x !== a.id)))} />)}
          </div>
          {axisList.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-orange-strong">Generate combinations…</summary>
              <p className="my-2 text-sm text-muted">Tick only the combinations that really exist. Existing ones are skipped.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {axisList.map((a) => (
                  <fieldset key={a.id}><legend className="mb-1 text-sm font-semibold">{a.name}</legend>
                    <div className="flex flex-wrap gap-3">{a.attribute_options.sort((x, y) => x.sort_order - y.sort_order).map((o) => (
                      <Checkbox key={o.id} label={o.value} checked={(gen[a.id] ?? []).includes(o.id)} onChange={(e) => setGen((g) => ({ ...g, [a.id]: e.target.checked ? [...(g[a.id] ?? []), o.id] : (g[a.id] ?? []).filter((x) => x !== o.id) }))} />
                    ))}</div>
                  </fieldset>
                ))}
              </div>
              <Button type="button" size="sm" className="mt-3" onClick={() => {
                const add = combos().filter((c) => !existingSig.has(axisList.map((a) => c.find((x) => x.a === a.id)?.o ?? "").join("|")))
                  .map((c) => blankRow(Object.fromEntries(c.map((x) => [x.a, x.o]))));
                setRows((r) => [...r, ...add]);
                onMsg({ tone: "success", text: `${add.length} new row(s) added. Enter SKU and price, then save each.` });
              }}>Add {combos().length} combination row(s)</Button>
            </details>
          )}
        </Panel>
      )}

      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[64rem] text-sm">
          <thead className="bg-surface-muted text-xs uppercase text-muted">
            <tr>
              {axisList.map((a) => <th key={a.id} className="px-2 py-2 text-start">{a.name}</th>)}
              <th className="px-2 py-2 text-start">SKU *</th><th className="px-2 py-2 text-start">Price</th><th className="px-2 py-2 text-start">Sale price</th>
              {canCosts && <><th className="px-2 py-2 text-start">Cost</th><th className="px-2 py-2 text-start">Wholesale</th></>}
              <th className="px-2 py-2 text-start">Stock</th><th className="px-2 py-2 text-start">Default</th><th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.map(({ r, i }) => (
              <tr key={r.id ?? `new-${i}`} className={cn(r.archived && "opacity-50")}>
                {axisList.map((a) => (
                  <td key={a.id} className="px-2 py-2">
                    <Select aria-label={a.name} className="h-9 min-w-24" value={r.options[a.id] ?? ""} onChange={(e) => update(i, { options: { ...r.options, [a.id]: e.target.value } })}>
                      <option value="">—</option>{a.attribute_options.sort((x, y) => x.sort_order - y.sort_order).map((o) => <option key={o.id} value={o.id}>{o.value}</option>)}
                    </Select>
                  </td>
                ))}
                <td className="px-2 py-2"><Input aria-label="SKU" className="h-9 w-32 font-mono" value={r.sku} onChange={(e) => update(i, { sku: e.target.value.toUpperCase() })} /></td>
                <td className="px-2 py-2"><Input aria-label="Price" className="h-9 w-24" type="number" min={0} step="0.01" value={r.retail_price} disabled={priceMode === "request_quote"} onChange={(e) => update(i, { retail_price: e.target.value })} /></td>
                <td className="px-2 py-2"><Input aria-label="Sale price" className="h-9 w-24" type="number" min={0} step="0.01" value={r.discount_price} disabled={priceMode === "request_quote"} onChange={(e) => update(i, { discount_price: e.target.value })} /></td>
                {canCosts && <>
                  <td className="px-2 py-2"><Input aria-label="Purchase cost" className="h-9 w-24" type="number" min={0} step="0.01" value={r.purchase_cost} onChange={(e) => update(i, { purchase_cost: e.target.value })} /></td>
                  <td className="px-2 py-2"><Input aria-label="Wholesale price" className="h-9 w-24" type="number" min={0} step="0.01" value={r.wholesale_price} onChange={(e) => update(i, { wholesale_price: e.target.value })} /></td>
                </>}
                <td className="px-2 py-2">
                  <div className="flex flex-col gap-1">
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={r.track_inventory} onChange={(e) => update(i, { track_inventory: e.target.checked })} />Track stock</label>
                    {r.track_inventory
                      ? <span className="text-xs text-muted">{canStock && r.id ? `${formatQty(stock[r.id] ?? 0)} available` : r.availability.replace(/_/g, " ")}</span>
                      : <Select aria-label="Availability" className="h-8 text-xs" value={r.availability} onChange={(e) => update(i, { availability: e.target.value })}>
                          <option value="in_stock">In stock</option><option value="made_to_order">On order</option><option value="out_of_stock">Out of stock</option><option value="discontinued">Discontinued</option>
                        </Select>}
                  </div>
                </td>
                <td className="px-2 py-2 text-center"><input type="radio" name="default-variant" aria-label="Default variant" checked={r.is_default} onChange={() => setRows((rs) => rs.map((x, k) => ({ ...x, is_default: k === i })))} /></td>
                <td className="whitespace-nowrap px-2 py-2 text-end">
                  {!r.archived && <Button type="button" size="sm" onClick={() => saveRow(i)} disabled={pending || !r.sku}>Save</Button>}
                  {r.id ? (
                    <button type="button" className="ms-2 text-xs font-semibold text-muted hover:text-foreground" disabled={pending}
                      onClick={() => start(async () => { const res = await archiveVariant(r.id!, !r.archived); if (!res.ok) onMsg({ tone: "danger", text: res.error }); else { update(i, { archived: !r.archived }); router.refresh(); } })}>
                      {r.archived ? "Restore" : "Archive"}
                    </button>
                  ) : <button type="button" aria-label="Remove unsaved row" className="ms-2 p-1 text-danger" onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="p-6 text-center text-muted">No variants yet. Every product needs at least one (it holds the SKU, price and stock).</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => setRows((r) => [...r, blankRow()])}><Plus className="h-4 w-4" />Add variant</Button>
        {rows.some((r) => r.archived) && <Checkbox label="Show archived" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />}
      </div>
      {canStock && <p className="text-sm text-muted">Stock quantities are changed in <Link className="underline" href="/admin/inventory">Inventory</Link> (every change is recorded).</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
function MediaTab({ productId, initial, previews, onMsg }: { productId: string; initial: { media_id: string; role: "gallery" | "document"; sort_order: number }[]; previews: Record<string, PickedMedia>; onMsg: (m: Msg) => void }) {
  const router = useRouter();
  const [items, setItems] = useState(() => [...initial].sort((a, b) => a.sort_order - b.sort_order).map((m) => ({ media_id: m.media_id, role: m.role })));
  const [map, setMap] = useState(previews);
  const [open, setOpen] = useState<"gallery" | "document" | null>(null);
  const [pending, start] = useTransition();
  const gallery = items.filter((i) => i.role === "gallery");
  const docs = items.filter((i) => i.role === "document");
  const move = (id: string, d: number) => {
    const g = [...gallery]; const i = g.findIndex((x) => x.media_id === id); const [x] = g.splice(i, 1); g.splice(i + d, 0, x);
    setItems([...g, ...docs]);
  };
  return (
    <div className="space-y-6">
      <Panel title="Photos" actions={<Button type="button" size="sm" variant="outline" onClick={() => setOpen("gallery")}><Plus className="h-4 w-4" />Add photos</Button>}>
        <p className="mb-3 text-sm text-muted">The first photo is the main image. Use real photographs of your products.</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {gallery.map((g, i) => (
            <li key={g.media_id} className="rounded-card border border-border p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={map[g.media_id] ? mediaUrl(map[g.media_id].storage_path)! : ""} alt={map[g.media_id]?.alt_text ?? ""} className="aspect-square w-full rounded object-cover" />
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xs font-semibold">{i === 0 ? "Main" : ""}</span>
                <span className="flex">
                  <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(g.media_id, -1)} className="p-1 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Move later" disabled={i === gallery.length - 1} onClick={() => move(g.media_id, 1)} className="p-1 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" aria-label="Remove photo" onClick={() => setItems(items.filter((x) => x.media_id !== g.media_id))} className="p-1 text-danger"><Trash2 className="h-4 w-4" /></button>
                </span>
              </div>
            </li>
          ))}
        </ul>
        {!gallery.length && <p className="text-sm text-muted">No photos yet.</p>}
      </Panel>
      <Panel title="Documents (PDF)" actions={<Button type="button" size="sm" variant="outline" onClick={() => setOpen("document")}><Plus className="h-4 w-4" />Add PDF</Button>}>
        <ul className="space-y-1 text-sm">{docs.map((d) => <li key={d.media_id} className="flex items-center justify-between"><span>{map[d.media_id]?.alt_text || map[d.media_id]?.storage_path}</span><button type="button" className="text-danger" onClick={() => setItems(items.filter((x) => x.media_id !== d.media_id))}>Remove</button></li>)}</ul>
        {!docs.length && <p className="text-sm text-muted">No documents.</p>}
      </Panel>
      <Button type="button" loading={pending} onClick={() => start(async () => {
        const r = await setProductMedia(productId, [...gallery, ...docs]);
        onMsg(r.ok ? { tone: "success", text: "Images saved." } : { tone: "danger", text: r.error });
        router.refresh();
      })}>Save images</Button>
      <MediaPickerDialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)} multiple folder="products" kind={open === "document" ? "document" : "image"}
        onPick={(picked) => {
          setMap((m) => ({ ...m, ...Object.fromEntries(picked.map((p) => [p.id, p])) }));
          setItems((cur) => [...cur, ...picked.filter((p) => !cur.some((c) => c.media_id === p.id)).map((p) => ({ media_id: p.id, role: (p.kind === "document" ? "document" : "gallery") as "gallery" | "document" }))]);
        }} />
    </div>
  );
}

function SeoTab({ productId, initial, onMsg }: { productId: string; initial: { title: string | null; description: string | null; noindex: boolean } | null; onMsg: (m: Msg) => void }) {
  const [v, setV] = useState({ title: initial?.title ?? "", description: initial?.description ?? "", noindex: initial?.noindex ?? false });
  const [pending, start] = useTransition();
  return (
    <Panel title="Search engine settings">
      <Field label="Page title" htmlFor="seo-t" help={`${v.title.length}/60 recommended. Leave empty to use the product name.`}><Input id="seo-t" maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Description" htmlFor="seo-d" help={`${v.description.length}/160 recommended.`}><Textarea id="seo-d" maxLength={320} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      <Checkbox className="mb-4" label="Hide this product from search engines" checked={v.noindex} onChange={(e) => setV({ ...v, noindex: e.target.checked })} />
      <Button type="button" loading={pending} onClick={() => start(async () => { const r = await saveSeo("product", productId, v); onMsg(r.ok ? { tone: "success", text: "SEO saved." } : { tone: "danger", text: r.error }); })}>Save SEO</Button>
    </Panel>
  );
}
