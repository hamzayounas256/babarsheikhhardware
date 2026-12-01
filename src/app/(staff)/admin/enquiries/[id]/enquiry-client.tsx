"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addEnquiryNote, updateEnquiry } from "@/features/admin/ops-actions";
import { Alert, Button, Field, Select, Textarea } from "@/components/ui";
import { Panel } from "@/components/admin/page";

export function EnquiryControls({ id, status, assignedTo, staff }: { id: string; status: string; assignedTo: string | null; staff: { id: string; full_name: string | null }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const change = (patch: { status?: string; assigned_to?: string | null }) => start(async () => {
    const r = await updateEnquiry(id, patch);
    if (!r.ok) setError(r.error); else { setError(null); router.refresh(); }
  });
  return (
    <Panel title="Follow-up">
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      <Field label="Status" htmlFor="en-st">
        <Select id="en-st" value={status} disabled={pending} onChange={(e) => change({ status: e.target.value })}>
          {["new", "contacted", "quoted", "won", "lost", "closed"].map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </Field>
      <Field label="Assigned to" htmlFor="en-as">
        <Select id="en-as" value={assignedTo ?? ""} disabled={pending} onChange={(e) => change({ assigned_to: e.target.value || null })}>
          <option value="">— Nobody —</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name ?? "Staff"}</option>)}
        </Select>
      </Field>
    </Panel>
  );
}

export function NoteForm({ enquiryId }: { enquiryId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addEnquiryNote(enquiryId, body); if (!r.ok) setError(r.error); else { setBody(""); setError(null); router.refresh(); } }); }}>
      {error && <Alert tone="danger" className="mb-2">{error}</Alert>}
      <label htmlFor="note" className="sr-only">New note</label>
      <Textarea id="note" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a note (only staff can see it)" maxLength={4000} />
      <Button type="submit" size="sm" className="mt-2" loading={pending} disabled={!body.trim()}>Add note</Button>
    </form>
  );
}
