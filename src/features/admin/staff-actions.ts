"use server";

import { z } from "zod";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { friendlyDbError } from "./actions";

type R = { ok: true } | { ok: false; error: string };

const strong = z.string().min(10, "Temporary password: at least 10 characters").max(200)
  .refine((p) => /[a-zA-Z]/.test(p) && /[0-9]/.test(p), "Use letters and at least one number");

/**
 * Create a staff account. Creating an Auth user needs the admin API (secret key), but the ROLE is
 * assigned with the caller's own session, so the database's rank rules decide whether it is allowed
 * (nobody can create someone more privileged than themselves). If that fails, the new user is removed.
 */
export async function createStaff(input: { email: string; full_name: string; role_key: string; password: string }): Promise<R> {
  const auth = await authorize("staff.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ email: z.string().trim().toLowerCase().email(), full_name: z.string().trim().min(2).max(120), role_key: z.string().regex(/^[a-z_]+$/), password: strong }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };

  const sb = await createClient();
  const { data: role } = await sb.from("roles").select("id, rank").eq("key", p.data.role_key).maybeSingle();
  if (!role) return { ok: false, error: "Unknown role." };

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email: p.data.email, password: p.data.password, email_confirm: true, user_metadata: { full_name: p.data.full_name },
  });
  if (error || !created.user) return { ok: false, error: /already/i.test(error?.message ?? "") ? "An account with this email already exists." : "Could not create the account." };
  const uid = created.user.id;

  const { error: e1 } = await sb.from("user_roles").insert({ user_id: uid, role_id: role.id });
  if (e1) { await admin.auth.admin.deleteUser(uid); return { ok: false, error: await friendlyDbError(e1) }; }
  const { error: e2 } = await sb.rpc("set_staff_active", { p_user: uid, p_active: true });
  if (e2) { await admin.auth.admin.deleteUser(uid); return { ok: false, error: await friendlyDbError(e2) }; }
  await admin.from("profiles").update({ full_name: p.data.full_name }).eq("id", uid);
  await sb.rpc("write_audit", { p_action: "staff.create", p_entity_type: "profile", p_entity_id: uid, p_details: { role: p.data.role_key } });
  return { ok: true };
}

export async function changeStaffRole(userId: string, roleKey: string): Promise<R> {
  const auth = await authorize("staff.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: role } = await sb.from("roles").select("id").eq("key", roleKey).maybeSingle();
  if (!role) return { ok: false, error: "Unknown role." };
  const { error, count } = await sb.from("user_roles").update({ role_id: role.id }, { count: "exact" }).eq("user_id", userId);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "You cannot change this person's role." };
  await sb.rpc("write_audit", { p_action: "staff.role_change", p_entity_type: "profile", p_entity_id: userId, p_details: { role: roleKey } });
  return { ok: true };
}

export async function setStaffActive(userId: string, active: boolean): Promise<R> {
  const auth = await authorize("staff.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("set_staff_active", { p_user: userId, p_active: active });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!active) {
    // also end their sessions immediately
    await createAdminClient().auth.admin.signOut(userId).catch(() => null);
  }
  return { ok: true };
}

export async function updateMyProfile(input: { full_name: string; phone?: string }): Promise<R> {
  const auth = await authorize();
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ full_name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("profiles").update({ full_name: p.data.full_name, phone: p.data.phone || null }).eq("id", auth.staff.id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function changeMyPassword(input: { current: string; password: string }): Promise<R> {
  const auth = await authorize();
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ current: z.string().min(1, "Enter your current password"), password: strong }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  // re-authenticate first so a hijacked session alone cannot change the password
  const { error: e1 } = await sb.auth.signInWithPassword({ email: auth.staff.email, password: p.data.current });
  if (e1) return { ok: false, error: "Your current password is not correct." };
  const { error } = await sb.auth.updateUser({ password: p.data.password });
  if (error) return { ok: false, error: "Could not change the password. Choose a different one." };
  await sb.rpc("write_audit", { p_action: "auth.password_changed", p_entity_type: "profile", p_entity_id: auth.staff.id, p_details: {} });
  return { ok: true };
}
