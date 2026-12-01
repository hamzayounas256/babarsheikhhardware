/**
 * One-time secure owner provisioning.
 *
 *   npx tsx scripts/create-owner.ts owner@example.com "Owner Name"
 *
 * Creates the auth user WITHOUT a password, activates the profile, assigns the Owner role and prints a
 * single-use password-setup link (valid for a limited time). The owner opens it and chooses a password.
 * No default credentials exist and no password ever passes through this script.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { createClient } from "@supabase/supabase-js";

const [email, fullName = "Owner"] = process.argv.slice(2);
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npx tsx scripts/create-owner.ts owner@example.com "Owner Name"');
  process.exit(1);
}
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  // find or create the user
  let userId: string | undefined;
  for (let page = 1; !userId; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    userId = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) {
    const { data, error } = await sb.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error) throw error;
    userId = data.user.id;
    console.log("Created user", email);
  } else console.log("User already exists:", email);

  const prof = await sb.from("profiles").update({ is_active: true, full_name: fullName }).eq("id", userId).select("id");
  if (prof.error) throw prof.error;
  if (!prof.data.length) throw new Error("Profile row missing — is the auth trigger from migration 0002 installed?");

  const { data: role, error: rErr } = await sb.from("roles").select("id").eq("key", "owner").single();
  if (rErr) throw rErr;
  const { data: has, error: hErr } = await sb.from("user_roles").select("role_id").eq("user_id", userId).eq("role_id", role.id);
  if (hErr) throw hErr;
  if (!has.length) {
    const { error: urErr } = await sb.from("user_roles").insert({ user_id: userId, role_id: role.id });
    if (urErr) throw urErr;
  }
  console.log("Owner role assigned.");

  const { data: link, error: lErr } = await sb.auth.admin.generateLink({ type: "recovery", email });
  if (lErr) throw lErr;
  const url = `${site}/auth/confirm?token_hash=${encodeURIComponent(link.properties.hashed_token)}&type=recovery&next=/reset-password`;
  console.log("\nOne-time password setup link (open it, then choose a new password):\n" + url + "\n");
}

main().catch((e) => { console.error("FAILED:", e.message ?? e); process.exit(1); });
