import { requireStaff } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage } from "@/components/admin/page";
import { AccountForms } from "./account-forms";

export default async function AccountPage() {
  const staff = await requireStaff();
  const sb = await createClient();
  const { data: profile } = await sb.from("profiles").select("full_name, phone").eq("id", staff.id).maybeSingle();
  return (
    <AdminPage title="My account" description={`${staff.email} · ${staff.role?.replace(/_/g, " ")}`}>
      <AccountForms name={profile?.full_name ?? ""} phone={profile?.phone ?? ""} />
    </AdminPage>
  );
}
