"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { RField } from "@/features/admin/resources";
import { deleteResource, saveResource } from "@/features/admin/actions";
import { slugify } from "@/lib/utils/format";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { MediaField, MediaListField, RelationSelect, RichTextEditor, StepsField, type PickedMedia } from "./fields";

type Values = Record<string, unknown>;

function initialValues(fields: RField[], row: Values | null): Values {
  const v: Values = {};
  for (const f of fields) {
    const raw = row?.[f.name];
    v[f.name] = raw ?? (f.default !== undefined ? f.default : f.type === "boolean" ? false : f.type === "steps" || f.type === "media_list" ? [] : "");
    if (f.type === "datetime" && typeof raw === "string") v[f.name] = raw.slice(0, 16);
    if (f.type === "select" && raw !== undefined && raw !== null) v[f.name] = String(raw);
    if (f.ur) v[`${f.name}_ur`] = row?.[`${f.name}_ur`] ?? "";
  }
  return v;
}

export function ResourceForm({ resourceKey, fields, row, mediaPreviews, listHref, singular, deletable }: {
  resourceKey: string; fields: RField[]; row: Values | null; mediaPreviews: Record<string, PickedMedia>;
  listHref: string; singular: string; deletable?: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(fields, row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [slugTouched, setSlugTouched] = useState(Boolean(row));
  const [pending, start] = useTransition();
  const set = (k: string, v: unknown) => setValues((cur) => ({ ...cur, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const payload: Values = { ...values };
    for (const f of fields) {
      if (f.type === "datetime" && payload[f.name]) payload[f.name] = new Date(String(payload[f.name])).toISOString();
    }
    start(async () => {
      const r = await saveResource(resourceKey, (row?.id as string) ?? null, payload);
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); setMessage({ tone: "danger", text: r.error }); return; }
      setErrors({});
      if (!row) { router.push(`${listHref}/${r.id}?saved=1`); return; }
      setMessage({ tone: "success", text: "Saved." });
      router.refresh();
    });
  };

  const remove = () => {
    if (!row || !window.confirm(`Delete this ${singular.toLowerCase()} permanently? This cannot be undone.`)) return;
    start(async () => {
      const r = await deleteResource(resourceKey, row.id as string);
      if (!r.ok) { setMessage({ tone: "danger", text: r.error }); return; }
      router.push(listHref);
    });
  };

  const control = (f: RField, name: string, dir: "ltr" | "rtl" = "ltr") => {
    const id = `f-${name}`;
    const v = values[name];
    const common = { id, "aria-invalid": errors[name] ? true : undefined, dir };
    switch (f.type) {
      case "textarea": return <Textarea {...common} value={String(v ?? "")} maxLength={f.max} onChange={(e) => set(name, e.target.value)} />;
      case "html": return <RichTextEditor id={id} dir={dir} value={String(v ?? "")} onChange={(h) => set(name, h)} />;
      case "number": return <Input {...common} type="number" min={f.min} max={f.max} value={String(v ?? "")} onChange={(e) => set(name, e.target.value === "" ? "" : Number(e.target.value))} />;
      case "money": return <Input {...common} type="number" step="0.01" min={0} inputMode="decimal" value={String(v ?? "")} onChange={(e) => set(name, e.target.value)} />;
      case "boolean": return null;
      case "select": return <Select {...common} value={String(v ?? "")} onChange={(e) => set(name, e.target.value)}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
      case "relation": return <RelationSelect id={id} table={f.relation!.table} labelColumn={f.relation!.label} value={(v as string) || null} onChange={(x) => set(name, x)} />;
      case "media": return <MediaField id={id} value={(v as string) || null} preview={mediaPreviews[(v as string) ?? ""] ?? null} onChange={(x) => set(name, x)} folder={resourceKey} />;
      case "media_list": return <MediaListField value={(v as { media_id: string; caption?: string }[]) ?? []} previews={mediaPreviews} onChange={(x) => set(name, x)} folder="gallery" />;
      case "steps": return <StepsField value={(v as { title: string; text?: string }[]) ?? []} onChange={(x) => set(name, x)} />;
      case "datetime": return <Input {...common} type="datetime-local" value={String(v ?? "")} onChange={(e) => set(name, e.target.value)} />;
      case "slug": return <Input {...common} value={String(v ?? "")} onChange={(e) => { setSlugTouched(true); set(name, e.target.value); }} />;
      default:
        return <Input {...common} type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "url" ? "text" : "text"} maxLength={f.max}
          value={String(v ?? "")} onChange={(e) => {
            set(name, e.target.value);
            const slugField = fields.find((x) => x.type === "slug" && x.slugFrom === name);
            if (slugField && !slugTouched) set(slugField.name, slugify(e.target.value));
          }} />;
    }
  };

  const renderField = (f: RField) => (
    <div key={f.name}>
      {f.type === "boolean" ? (
        <div className="mb-4">
          <Checkbox id={`f-${f.name}`} checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} label={<><span className="font-semibold">{f.label}</span>{f.help && <span className="block text-xs text-muted">{f.help}</span>}</>} />
          {errors[f.name] && <p role="alert" className="mt-1 text-sm text-danger">{errors[f.name]}</p>}
        </div>
      ) : (
        <Field label={f.label} htmlFor={`f-${f.name}`} required={f.required} help={f.help} error={errors[f.name]}>{control(f, f.name)}</Field>
      )}
      {f.ur && (
        <Field label={`${f.label} (اردو)`} htmlFor={`f-${f.name}_ur`} help="Optional. Shown on the Urdu website; English is used when empty." error={errors[`${f.name}_ur`]}>
          {control(f, `${f.name}_ur`, "rtl")}
        </Field>
      )}
    </div>
  );

  const main = fields.filter((f) => !f.side);
  const side = fields.filter((f) => f.side);
  return (
    <form onSubmit={submit} noValidate>
      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="rounded-card border border-border bg-surface p-5">{main.map(renderField)}</div>
        <div className="space-y-4">
          {side.length > 0 && <div className="rounded-card border border-border bg-surface p-5">{side.map(renderField)}</div>}
          <div className="sticky top-20 flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
            <Button type="submit" loading={pending}>{row ? "Save changes" : `Create ${singular.toLowerCase()}`}</Button>
            {row && deletable && <Button type="button" variant="ghost" className="text-danger" onClick={remove} disabled={pending}>Delete</Button>}
          </div>
        </div>
      </div>
    </form>
  );
}
