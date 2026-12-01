"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { deleteFormField, saveForm, saveFormField, setSubmissionStatus } from "@/features/admin/forms-actions";
import { reorder } from "@/features/admin/actions";
import { TAG } from "@/lib/data/tags";
import { formatDateTime } from "@/lib/utils/format";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";
import { Panel, StatusBadge } from "@/components/admin/page";

type Form = { id: string; key: string; name: string; description: string | null; success_message: string; is_active: boolean; is_system: boolean };
export type FormField = { id: string; key: string; type: string; label: string; label_ur: string | null; placeholder: string | null; is_required: boolean; is_visible: boolean; is_locked: boolean; options: { value: string }[]; sort_order: number };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, ok: string, after?: (r: Record<string, unknown>) => void) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { tone: "success", text: ok } : { tone: "danger", text: r.error ?? "Failed" });
    if (r.ok) { after?.(r); router.refresh(); }
  });
  return { pending, msg, run, router };
}

export function FormEditor({ form }: { form: Form | null }) {
  const { pending, msg, run, router } = useRun();
  const [v, setV] = useState({ key: form?.key ?? "", name: form?.name ?? "", description: form?.description ?? "", success_message: form?.success_message ?? "Thank you. We have received your message.", is_active: form?.is_active ?? true });
  const body = (
    <form className="grid gap-x-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => saveForm(form?.id ?? null, v), "Form saved.", (r) => { if (!form) router.push(`/admin/forms/${r.id}`); }); }}>
      {msg && <Alert tone={msg.tone} className="md:col-span-2">{msg.text}</Alert>}
      <Field label="Name" htmlFor="fm-n" required><Input id="fm-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="Key" htmlFor="fm-k" required help="Used in the page address forms/<key>"><Input id="fm-k" value={v.key} disabled={Boolean(form)} onChange={(e) => setV({ ...v, key: e.target.value })} /></Field>
      <Field label="Thank-you message" htmlFor="fm-s" required className="md:col-span-2"><Input id="fm-s" value={v.success_message} onChange={(e) => setV({ ...v, success_message: e.target.value })} /></Field>
      <Checkbox className="mb-4" label="Active (accepting submissions)" checked={v.is_active} onChange={(e) => setV({ ...v, is_active: e.target.checked })} />
      <div className="md:col-span-2"><Button type="submit" loading={pending}>{form ? "Save form" : "Create form"}</Button></div>
    </form>
  );
  return form ? <Panel title="Form settings">{body}</Panel> : <details className="mb-6 rounded-card border border-border bg-surface p-4"><summary className="cursor-pointer font-semibold text-orange-strong">+ New form</summary><div className="mt-4">{body}</div></details>;
}

export function FieldsEditor({ formId, fields }: { formId: string; fields: FormField[] }) {
  const { pending, msg, run } = useRun();
  const blank = { key: "", type: "text", label: "", label_ur: "", placeholder: "", is_required: false, is_visible: true, options: "" };
  const [nf, setNf] = useState(blank);
  const sorted = [...fields].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <Panel title="Fields">
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <ul className="mb-4 divide-y divide-border">
        {sorted.map((f, i) => (
          <li key={f.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="flex-1"><strong>{f.label}</strong> <span className="text-muted">{f.type}{f.is_required ? " · required" : ""}{!f.is_visible ? " · hidden" : ""}{f.is_locked ? " · system" : ""}</span></span>
            <button type="button" aria-label="Move up" disabled={i === 0 || pending} className="p-1 disabled:opacity-25" onClick={() => { const ids = sorted.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; run(() => reorder("form_fields", ids, "forms.manage", [TAG.forms]), "Order saved."); }}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label="Move down" disabled={i === sorted.length - 1 || pending} className="p-1 disabled:opacity-25" onClick={() => { const ids = sorted.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; run(() => reorder("form_fields", ids, "forms.manage", [TAG.forms]), "Order saved."); }}><ArrowDown className="h-4 w-4" /></button>
            {!f.is_locked && <Checkbox label="Visible" checked={f.is_visible} onChange={(e) => run(() => saveFormField(formId, f.id, { ...f, label_ur: f.label_ur ?? "", options: f.options.map((o) => o.value), is_visible: e.target.checked }), "Field updated.")} />}
            {!f.is_locked && <button type="button" aria-label={`Delete ${f.label}`} disabled={pending} className="p-1 text-danger" onClick={() => window.confirm(`Delete field "${f.label}"?`) && run(() => deleteFormField(f.id), "Field deleted.")}><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}
        {!sorted.length && <li className="py-2 text-muted">No fields yet.</li>}
      </ul>
      <form className="grid gap-x-3 rounded-card border border-dashed border-border p-3 md:grid-cols-3" onSubmit={(e) => {
        e.preventDefault();
        run(() => saveFormField(formId, null, { ...nf, options: nf.options.split(",").map((o) => o.trim()).filter(Boolean) }), "Field added.", () => setNf(blank));
      }}>
        <p className="font-semibold md:col-span-3">Add a field</p>
        <Field label="Label" htmlFor="ff-l" required><Input id="ff-l" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value, key: nf.key || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "f_$1") })} /></Field>
        <Field label="Key" htmlFor="ff-k" required><Input id="ff-k" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} /></Field>
        <Field label="Type" htmlFor="ff-t"><Select id="ff-t" value={nf.type} onChange={(e) => setNf({ ...nf, type: e.target.value })}>
          {["text", "email", "phone", "number", "textarea", "select", "radio", "checkbox", "date", "consent"].map((t) => <option key={t} value={t}>{t}</option>)}
        </Select></Field>
        <Field label="Label (اردو)" htmlFor="ff-u"><Input id="ff-u" dir="rtl" value={nf.label_ur} onChange={(e) => setNf({ ...nf, label_ur: e.target.value })} /></Field>
        <Field label="Placeholder" htmlFor="ff-p"><Input id="ff-p" value={nf.placeholder} onChange={(e) => setNf({ ...nf, placeholder: e.target.value })} /></Field>
        {["select", "radio", "checkbox"].includes(nf.type) && <Field label="Choices (comma separated)" htmlFor="ff-o"><Input id="ff-o" value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} /></Field>}
        <div className="flex items-end gap-4 pb-4 md:col-span-3"><Checkbox label="Required" checked={nf.is_required} onChange={(e) => setNf({ ...nf, is_required: e.target.checked })} /><Button type="submit" size="sm" loading={pending}>Add field</Button></div>
      </form>
    </Panel>
  );
}

export function Submissions({ rows, fields }: { rows: { id: string; data: Record<string, unknown>; status: string; created_at: string }[]; fields: FormField[] }) {
  const { pending, run } = useRun();
  return (
    <Panel title={`Submissions (${rows.length})`}>
      <ul className="divide-y divide-border">
        {rows.map((s) => (
          <li key={s.id} className="py-3 text-sm">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">{formatDateTime(s.created_at)}</span>
              <span className="flex items-center gap-2"><StatusBadge value={s.status} />
                {s.status !== "read" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setSubmissionStatus(s.id, "read"), "Marked as read.")}>Mark read</Button>}
                {s.status !== "archived" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setSubmissionStatus(s.id, "archived"), "Archived.")}>Archive</Button>}
              </span>
            </div>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {Object.entries(s.data).map(([k, v]) => <div key={k}><dt className="inline text-muted">{fields.find((f) => f.key === k)?.label ?? k}: </dt><dd className="inline">{Array.isArray(v) ? v.join(", ") : String(v)}</dd></div>)}
            </dl>
          </li>
        ))}
        {!rows.length && <li className="py-2 text-muted">No submissions yet.</li>}
      </ul>
    </Panel>
  );
}
