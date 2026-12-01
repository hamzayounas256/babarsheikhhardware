/**
 * Creates (or deletes with --delete) the dedicated END-TO-END TEST staff accounts.
 * Emails use the reserved .test domain (never deliverable). Random passwords are written ONLY to
 * .env.test.local (git-ignored) and never printed.
 *
 *   npx tsx scripts/e2e-users.ts           # create / reset
 *   npx tsx scripts/e2e-users.ts --delete  # remove
 */
import { config } from "dotenv";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

const users = [
  { key: "ADMIN", email: "e2e-admin@babarsheikhhardware.test", name: "E2E Administrator", role: "administrator" },
  { key: "TECH", email: "e2e-technician@babarsheikhhardware.test", name: "E2E Technician", role: "technician" },
  { key: "EDITOR", email: "e2e-editor@babarsheikhhardware.test", name: "E2E Content Editor", role: "content_editor" },
];

async function findUser(email: string) {
  for (let page = 1; page < 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const u = data.users.find((x) => x.email === email);
    if (u || data.users.length < 200) return u ?? null;
  }
  return null;
}

async function main() {
  if (process.argv.includes("--delete")) {
    for (const u of users) {
      const existing = await findUser(u.email);
      if (existing) {
        await admin.from("user_roles").delete().eq("user_id", existing.id);
        const { error } = await admin.auth.admin.deleteUser(existing.id);
        if (!error) { console.log(`${u.email}: deleted`); continue; }
        // Audit-log history can block deletion: make the account inert instead (no role, inactive, banned).
        await admin.from("profiles").update({ is_active: false }).eq("id", existing.id);
        const ban = await admin.auth.admin.updateUserById(existing.id, { ban_duration: "876000h" });
        console.log(`${u.email}: kept for audit history — ${ban.error ? "ban failed: " + ban.error.message : "deactivated and banned"}`);
      }
    }
    return;
  }
  const lines = ["# End-to-end test accounts (git-ignored). Delete with: npx tsx scripts/e2e-users.ts --delete"];
  for (const u of users) {
    const password = randomBytes(18).toString("base64url") + "9a";
    let user = await findUser(u.email);
    if (user) {
      await admin.auth.admin.updateUserById(user.id, { password, ban_duration: "none" });
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email: u.email, password, email_confirm: true, user_metadata: { full_name: u.name } });
      if (error) throw new Error(`${u.email}: ${error.message}`);
      user = data.user;
    }
    const { data: role } = await admin.from("roles").select("id").eq("key", u.role).single();
    await admin.from("user_roles").upsert({ user_id: user!.id, role_id: role!.id });
    await admin.from("profiles").update({ full_name: u.name, is_active: true }).eq("id", user!.id);
    lines.push(`E2E_${u.key}_EMAIL=${u.email}`, `E2E_${u.key}_PASSWORD=${password}`);
    console.log(`${u.email}: ready (${u.role})`);
  }
  writeFileSync(".env.test.local", lines.join("\n") + "\n", { encoding: "utf8" });
  console.log("Credentials written to .env.test.local (not printed).");
}
main().catch((e) => { console.error(e.message); process.exit(1); });
