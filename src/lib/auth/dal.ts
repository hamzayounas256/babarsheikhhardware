import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Permission =
  | "products.manage" | "products.view_costs" | "categories.manage" | "inventory.view" | "inventory.manage"
  | "suppliers.manage" | "enquiries.view" | "enquiries.manage" | "quotations.manage" | "sales.manage"
  | "customers.manage" | "repairs.view" | "repairs.manage" | "repairs.work_assigned" | "cms.manage"
  | "cms.publish" | "media.manage" | "forms.manage" | "settings.manage" | "seo.manage" | "staff.manage"
  | "audit.view" | "data.export";

export type Staff = {
  id: string;
  email: string;
  name: string;
  role: string | null;
  isActive: boolean;
  permissions: Permission[];
};

/**
 * Data Access Layer. The ONLY way server code learns who the user is.
 * getUser() validates the session with Supabase Auth (it does not trust the cookie blindly).
 * Permissions come from the database (my_permissions), never from client input.
 * Wrapped in React cache() so one request calls Auth once.
 */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const [{ data: profile }, { data: perms }, { data: role }] = await Promise.all([
    sb.from("profiles").select("full_name, is_active").eq("id", user.id).maybeSingle(),
    sb.rpc("my_permissions"),
    sb.rpc("current_role_key"),
  ]);
  return {
    id: user.id,
    email: user.email ?? "",
    name: profile?.full_name || user.email || "Staff",
    role: (role as string | null) ?? null,
    isActive: Boolean(profile?.is_active),
    permissions: (perms ?? []) as Permission[],
  };
});

export function can(staff: Staff | null, ...perms: Permission[]): boolean {
  return !!staff && staff.isActive && perms.some((p) => staff.permissions.includes(p));
}

/** Any active staff member with a role. */
export async function requireStaff(): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  if (!staff.isActive || !staff.role) redirect("/login?error=inactive");
  return staff;
}

/** Requires at least one of the given permissions; otherwise shows the access-denied page. */
export async function requirePermission(...perms: Permission[]): Promise<Staff> {
  const staff = await requireStaff();
  if (!can(staff, ...perms)) redirect("/admin/access-denied");
  return staff;
}

/** For Server Actions: returns an error object instead of redirecting. */
export async function authorize(...perms: Permission[]): Promise<{ staff: Staff } | { error: string }> {
  const staff = await getStaff();
  if (!staff || !staff.isActive || !staff.role) return { error: "Your session has expired. Please sign in again." };
  if (perms.length && !can(staff, ...perms)) return { error: "You do not have permission to do this." };
  return { staff };
}
