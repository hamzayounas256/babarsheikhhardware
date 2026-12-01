import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage, Panel } from "@/components/admin/page";
import { StaffManager, type StaffRow } from "./staff-manager";

export default async function StaffPage() {
  const me = await requirePermission("staff.manage");
  const sb = await createClient();
  const [{ data: rows }, { data: roles }, { data: rp }, { data: myRank }] = await Promise.all([
    sb.from("user_roles").select("user_id, role:roles(key, name, rank), profile:profiles!user_roles_user_id_fkey(full_name, phone, is_active, created_at)"),
    sb.from("roles").select("id, key, name, rank, description").order("rank"),
    sb.from("role_permissions").select("permission_key, role:roles(key)"),
    sb.rpc("current_role_rank"),
  ]);
  const permsByRole = (rp ?? []).reduce<Record<string, string[]>>((m, r) => { const k = (r.role as unknown as { key: string }).key; (m[k] ??= []).push(r.permission_key); return m; }, {});
  return (
    <AdminPage title="Staff & roles" description="Give each person only the access they need. You can manage staff whose role is below yours; nobody can change their own role.">
      <StaffManager me={me.id} myRank={(myRank as number) ?? 99} rows={(rows ?? []) as unknown as StaffRow[]} roles={roles ?? []} />
      <Panel title="What each role can do" className="mt-6">
        <ul className="grid gap-3 md:grid-cols-2">
          {(roles ?? []).map((r) => (
            <li key={r.key} className="rounded-card border border-border p-3 text-sm">
              <p className="font-bold">{r.name}</p><p className="text-muted">{r.description}</p>
              <p className="mt-1 text-xs text-muted">{(permsByRole[r.key] ?? []).sort().join(", ")}</p>
            </li>
          ))}
        </ul>
      </Panel>
    </AdminPage>
  );
}
