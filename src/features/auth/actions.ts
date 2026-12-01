"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security/request";
import { safeNextPath } from "@/lib/utils/links";

export type AuthState = { error?: string; message?: string } | null;

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(200);

export async function signIn(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password").max(200) })
    .safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // brute-force protection (per IP); Supabase Auth also rate-limits server-side
  if (!(await rateLimit("login", 10, 900))) return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };

  const sb = await createClient();
  const { error } = await sb.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Incorrect email or password." }; // never reveal which part was wrong

  const [{ data: active }, { data: role }] = await Promise.all([sb.rpc("is_active_staff"), sb.rpc("current_role_key")]);
  if (!active || !role) {
    await sb.auth.signOut();
    return { error: "This account has not been activated by the business owner yet." };
  }
  await sb.rpc("write_audit", { p_action: "auth.sign_in", p_entity_type: "profile", p_entity_id: null, p_details: {} });
  redirect(safeNextPath(String(fd.get("next") ?? ""), "/admin"));
}

export async function signOut(): Promise<void> {
  const sb = await createClient();
  await sb.auth.signOut();
  redirect("/login?signed_out=1");
}

export async function requestPasswordReset(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = email.safeParse(fd.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await rateLimit("password_reset", 5, 3600))) return { error: "Too many requests. Please try again later." };
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const sb = await createClient();
  await sb.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${site}/auth/confirm?next=/reset-password` });
  // Same answer whether or not the account exists (prevents account enumeration).
  return { message: "If an account exists for this email, a password reset link has been sent. Check your inbox." };
}

const strongPassword = z.string().min(10, "Use at least 10 characters").max(200)
  .refine((p) => /[a-zA-Z]/.test(p) && /[0-9]/.test(p), "Use letters and at least one number");

export async function updatePassword(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = z.object({ password: strongPassword, confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "The passwords do not match", path: ["confirm"] })
    .safeParse({ password: fd.get("password"), confirm: fd.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: "Your reset link has expired. Please request a new one." };
  const { error } = await sb.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message.includes("different") ? "Choose a password you have not used before." : "Could not update the password. Please try again." };
  await sb.rpc("write_audit", { p_action: "auth.password_changed", p_entity_type: "profile", p_entity_id: user.id, p_details: {} });
  redirect("/admin");
}
