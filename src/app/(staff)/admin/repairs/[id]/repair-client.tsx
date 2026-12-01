"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { approveRepairQuotation, changeRepairStatus, updateRepairJob, updateRepairQuotation, uploadRepairPhotos } from "@/features/admin/ops-actions";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { Panel } from "@/components/admin/page";
import { VariantSearch, type VariantHit } from "@/components/admin/ops";

type Res = { ok: boolean; error?: string };
function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const run = (fn: () => Promise<Res>, ok?: string) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? (ok ? { tone: "success", text: ok } : null) : { tone: "danger", text: r.error ?? "Failed" });
    if (r.ok) router.refresh();
  });
  return { pending, msg, run };
}

export function CreateJob({ action, technicians }: { action: (tech: string | null) => Promise<Res>; technicians: { id: string; name: string }[] }) {
  const { pending, msg, run } = useRun();
  const [tech, setTech] = useState("");
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => action(tech || null)); }}>
      {msg && <Alert tone={msg.tone} className="w-full">{msg.text}</Alert>}
      <Field className="mb-0" label="Assign technician" htmlFor="cj-t"><Select id="cj-t" value={tech} onChange={(e) => setTech(e.target.value)}><option value="">— Later —</option>{technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
      <Button type="submit" variant="accent" loading={pending}>Receive & open job</Button>
    </form>
  );
}

export function StatusChanger({ jobId, next }: { jobId: string; next: { key: string; label: string }[] }) {
  const { pending, msg, run } = useRun();
  const [to, setTo] = useState(next[0]?.key ?? "");
  const [note, setNote] = useState("");
  const [visible, setVisible] = useState(true);
  return (
    <Panel title="Move to next step">
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await changeRepairStatus(jobId, to, note, visible); if (r.ok) setNote(""); return r; }, "Status updated."); }}>
        <Field label="New status" htmlFor="rs-to"><Select id="rs-to" value={to} onChange={(e) => setTo(e.target.value)}>{next.map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}</Select></Field>
        <Field label="Note (optional)" htmlFor="rs-note"><Textarea id="rs-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Checkbox className="mb-4" label="Customer can see this update" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
        <Button type="submit" className="w-full" loading={pending}>Update status</Button>
      </form>
    </Panel>
  );
}

type JobInit = Record<"technician_id" | "existing_condition" | "inspection_notes" | "diagnosis" | "internal_notes" | "customer_notes" | "collection_instructions" | "estimated_completion" | "warranty_notes", string | null> & { warranty_days: number | string | null };

export function JobFields({ jobId, canManage, canWork, technicians, initial }: { jobId: string; canManage: boolean; canWork: boolean; technicians: { id: string; name: string }[]; initial: JobInit }) {
  const { pending, msg, run } = useRun();
  const [v, setV] = useState(initial);
  const set = (k: keyof JobInit, val: string) => setV((c) => ({ ...c, [k]: val }));
  const ta = (k: keyof JobInit, label: string, help?: string, disabled = false) => (
    <Field label={label} htmlFor={`jf-${k}`} help={help}><Textarea id={`jf-${k}`} rows={2} disabled={disabled || !canWork} value={String(v[k] ?? "")} onChange={(e) => set(k, e.target.value)} /></Field>
  );
  return (
    <Panel title="Job details">
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      <form onSubmit={(e) => {
        e.preventDefault();
        const payload: Record<string, unknown> = canManage
          ? { ...v, technician_id: v.technician_id || null, estimated_completion: v.estimated_completion || null, warranty_days: v.warranty_days === "" || v.warranty_days === null ? null : Number(v.warranty_days) }
          : { inspection_notes: v.inspection_notes ?? "", diagnosis: v.diagnosis ?? "", internal_notes: v.internal_notes ?? "", existing_condition: v.existing_condition ?? "" };
        run(() => updateRepairJob(jobId, payload), "Saved.");
      }}>
        {canManage && (
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Technician" htmlFor="jf-tech"><Select id="jf-tech" value={v.technician_id ?? ""} onChange={(e) => set("technician_id", e.target.value)}><option value="">— Unassigned —</option>{technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <Field label="Estimated completion" htmlFor="jf-est"><Input id="jf-est" type="date" value={v.estimated_completion ?? ""} onChange={(e) => set("estimated_completion", e.target.value)} /></Field>
          </div>
        )}
        <div className="grid gap-x-4 lg:grid-cols-2">
          {ta("existing_condition", "Condition when received")}
          {ta("inspection_notes", "Inspection notes")}
          {ta("diagnosis", "Diagnosis (internal)")}
          {ta("internal_notes", "Internal notes", "Never shown to the customer")}
          {ta("customer_notes", "Message for the customer", "Shown on the tracking page", !canManage)}
          {ta("collection_instructions", "Collection instructions", "Shown when ready for collection", !canManage)}
        </div>
        {canManage && (
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Warranty (days)" htmlFor="jf-wd"><Input id="jf-wd" type="number" min={0} value={String(v.warranty_days ?? "")} onChange={(e) => set("warranty_days", e.target.value)} /></Field>
            <Field label="Warranty notes" htmlFor="jf-wn"><Input id="jf-wn" value={v.warranty_notes ?? ""} onChange={(e) => set("warranty_notes", e.target.value)} /></Field>
          </div>
        )}
        {canWork && <Button type="submit" loading={pending}>Save job details</Button>}
      </form>
    </Panel>
  );
}

export function ApproveQuote({ mode, quotationId, labour }: { mode: "labour" | "approve"; quotationId: string; labour: number }) {
  const { pending, msg, run } = useRun();
  const [lab, setLab] = useState(String(labour));
  const [method, setMethod] = useState("phone");
  const [note, setNote] = useState("");
  if (mode === "labour") {
    return (
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => updateRepairQuotation(quotationId, { labour_amount: Number(lab) || 0 }), "Labour saved."); }}>
        {msg && <Alert tone={msg.tone} className="w-full">{msg.text}</Alert>}
        <Field className="mb-0" label="Labour charge (Rs)" htmlFor={`lab-${quotationId}`}><Input id={`lab-${quotationId}`} type="number" min={0} step="0.01" className="w-36" value={lab} onChange={(e) => setLab(e.target.value)} /></Field>
        <Button type="submit" size="sm" variant="outline" loading={pending}>Save labour</Button>
      </form>
    );
  }
  return (
    <form className="mt-3 space-y-2 rounded-card bg-surface-muted p-3" onSubmit={(e) => { e.preventDefault(); run(() => approveRepairQuotation(quotationId, method, note), "Approval recorded."); }}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <p className="text-sm font-semibold">Record the customer&apos;s approval</p>
      <div className="flex flex-wrap items-end gap-2">
        <Select aria-label="How did the customer approve?" className="h-10 w-40" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="phone">By phone</option><option value="whatsapp">On WhatsApp</option><option value="in_person">In person</option><option value="other">Other</option>
        </Select>
        <Input aria-label="Note" className="h-10 flex-1" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" size="sm" variant="accent" loading={pending}>Customer approved</Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => updateRepairQuotation(quotationId, { status: "rejected" }), "Marked as rejected.")}>Rejected</Button>
      </div>
    </form>
  );
}

export function PartPicker({ action }: { action: (v: { variant_id: string; quantity: number; unit_price?: number | null }) => Promise<Res> }) {
  const { pending, msg, run } = useRun();
  const [pick, setPick] = useState<VariantHit | null>(null);
  const [qty, setQty] = useState("1");
  return (
    <div className="mt-4 rounded-card border border-dashed border-border p-3">
      {msg && <Alert tone={msg.tone} className="mb-2">{msg.text}</Alert>}
      {!pick ? <VariantSearch onPick={setPick} label="Add a spare part (search product / SKU)" /> : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await action({ variant_id: pick.id, quantity: Number(qty), unit_price: pick.price }); if (r.ok) setPick(null); return r; }, "Part added (not yet deducted from stock)."); }}>
          <p className="w-full text-sm font-semibold">{pick.label} <span className="font-mono text-xs text-muted">{pick.sku}</span></p>
          <Field className="mb-0" label="Quantity" htmlFor="pp-q"><Input id="pp-q" type="number" min={0.001} step="any" className="w-24" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Button type="submit" size="sm" loading={pending}>Add part</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setPick(null)}>Cancel</Button>
        </form>
      )}
    </div>
  );
}

export function PhotoUpload({ requestId, jobId }: { requestId: string; jobId: string | null }) {
  const { pending, msg, run } = useRun();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-3">
      {msg && <Alert tone={msg.tone} className="mb-2">{msg.text}</Alert>}
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" id="rp-up" onChange={(e) => {
        const files = e.target.files;
        if (!files?.length) return;
        const fd = new FormData();
        for (const f of Array.from(files)) fd.append("files", f);
        run(() => uploadRepairPhotos(requestId, jobId, fd), "Photos uploaded.");
        e.target.value = "";
      }} />
      <Button type="button" size="sm" variant="outline" loading={pending} onClick={() => ref.current?.click()}>Upload photos</Button>
    </div>
  );
}
