"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeStaffRole, createStaff, setStaffActive } from "@/features/admin/staff-actions";
import { formatDate } from "@/lib/utils/format";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { Panel, StatusBadge } from "@/components/admin/page";

export type StaffRow = { user_id: string; role: { key: string; name: string; rank: number }; profile: { full_name: string | null; phone: string | null; is_active: boolean; created_at: string } };

export function StaffManager({ me, myRank, rows, roles }: { me: string; myRank: number; rows: StaffRow[]; roles: { key: string; name: string; rank: number }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const assignable = roles.filter((r) => r.rank > myRank);
  const [v, setV] = useState({ email: "", full_name: "", role_key: assignable[assignable.length - 1]?.key ?? "", password: "" });
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { tone: "success", text: ok } : { tone: "danger", text: r.error ?? "Failed" });
    if (r.ok) { after?.(); router.refresh(); }
  });
  return (
    <div className="space-y-6">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="bg-surface-muted text-xs uppercase text-muted"><tr><th className="px-4 py-3 text-start">Name</th><th className="px-4 py-3 text-start">Role</th><th className="px-4 py-3 text-start">Status</th><th className="px-4 py-3 text-start">Since</th><th /></tr></thead>
          <tbody className="divide-y divide-border">
            {rows.sort((a, b) => a.role.rank - b.role.rank).map((r) => {
              const manageable = r.user_id !== me && r.role.rank > myRank;
              return (
                <tr key={r.user_id}>
                  <td className="px-4 py-3 font-semibold">{r.profile.full_name ?? "—"}{r.user_id === me && <span className="ms-2 text-xs text-muted">(you)</span>}</td>
                  <td className="px-4 py-3">
                    {manageable ? (
                      <Select aria-label={`Role for ${r.profile.full_name}`} className="h-9 w-48" value={r.role.key} disabled={pending}
                        onChange={(e) => run(() => changeStaffRole(r.user_id, e.target.value), "Role updated.")}>
                        {assignable.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
                      </Select>
                    ) : r.role.name}
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={r.profile.is_active ? "active" : "disabled"} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDate(r.profile.created_at)}</td>
                  <td className="px-4 py-3 text-end">{manageable && (
                    <Button size="sm" variant={r.profile.is_active ? "ghost" : "outline"} disabled={pending}
                      onClick={() => window.confirm(r.profile.is_active ? "Disable this account? They are signed out immediately." : "Re-enable this account?") && run(() => setStaffActive(r.user_id, !r.profile.is_active), r.profile.is_active ? "Account disabled." : "Account enabled.")}>
                      {r.profile.is_active ? "Disable" : "Enable"}
                    </Button>
                  )}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {assignable.length > 0 && (
        <Panel title="Add a staff member">
          <p className="mb-3 text-sm text-muted">Choose a temporary password and give it to the person privately. They should change it under &ldquo;My account&rdquo; after signing in.</p>
          <form className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run(() => createStaff(v), "Staff account created.", () => setV({ ...v, email: "", full_name: "", password: "" })); }}>
            <Field label="Full name" htmlFor="sf-n" required><Input id="sf-n" value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></Field>
            <Field label="Email" htmlFor="sf-e" required><Input id="sf-e" type="email" autoComplete="off" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
            <Field label="Role" htmlFor="sf-r"><Select id="sf-r" value={v.role_key} onChange={(e) => setV({ ...v, role_key: e.target.value })}>{assignable.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></Field>
            <Field label="Temporary password" htmlFor="sf-p" required help="10+ characters, letters and a number"><Input id="sf-p" type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></Field>
            <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" loading={pending}>Create account</Button></div>
          </form>
        </Panel>
      )}
    </div>
  );
}
