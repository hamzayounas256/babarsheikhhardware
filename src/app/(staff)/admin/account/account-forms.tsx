"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeMyPassword, updateMyProfile } from "@/features/admin/staff-actions";
import { Alert, Button, Field, Input } from "@/components/ui";
import { Panel } from "@/components/admin/page";

export function AccountForms({ name, phone }: { name: string; phone: string }) {
  const router = useRouter();
  const [p, setP] = useState({ full_name: name, phone });
  const [pw, setPw] = useState({ current: "", password: "", confirm: "" });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid max-w-4xl gap-6 md:grid-cols-2">
      {msg && <Alert tone={msg.tone} className="md:col-span-2">{msg.text}</Alert>}
      <Panel title="Profile">
        <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateMyProfile(p); setMsg(r.ok ? { tone: "success", text: "Profile saved." } : { tone: "danger", text: r.error }); router.refresh(); }); }}>
          <Field label="Full name" htmlFor="ac-n"><Input id="ac-n" value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></Field>
          <Field label="Phone" htmlFor="ac-p"><Input id="ac-p" type="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></Field>
          <Button type="submit" loading={pending}>Save</Button>
        </form>
      </Panel>
      <Panel title="Change password">
        <form onSubmit={(e) => {
          e.preventDefault();
          if (pw.password !== pw.confirm) { setMsg({ tone: "danger", text: "The new passwords do not match." }); return; }
          start(async () => { const r = await changeMyPassword({ current: pw.current, password: pw.password }); setMsg(r.ok ? { tone: "success", text: "Password changed." } : { tone: "danger", text: r.error }); if (r.ok) setPw({ current: "", password: "", confirm: "" }); });
        }}>
          <Field label="Current password" htmlFor="ac-c"><Input id="ac-c" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New password" htmlFor="ac-np" help="At least 10 characters with letters and a number"><Input id="ac-np" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field>
          <Field label="Confirm new password" htmlFor="ac-cp"><Input id="ac-cp" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
          <Button type="submit" loading={pending}>Change password</Button>
        </form>
      </Panel>
    </div>
  );
}
