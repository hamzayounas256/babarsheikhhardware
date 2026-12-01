/**
 * Read-only smoke test against the configured Supabase project (from .env.local).
 * Verifies the security model through the REAL PostgREST API with real keys.
 * Writes nothing except one rate-limit counter row.
 *
 * Usage: npx tsx scripts/live-check.ts
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const sec = process.env.SUPABASE_SECRET_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(url, pub, opts);
const admin = createClient(url, sec, opts);

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

async function main() {
  // anon: public tables readable (may be empty)
  const units = await anon.from("units").select("code");
  check("anon can read units", !units.error && (units.data?.length ?? 0) >= 17, units.error?.message);

  // anon: private tables never return data
  for (const t of ["customers", "enquiries", "variant_private", "inventory_balances", "profiles", "audit_logs", "repair_requests", "suppliers"]) {
    const r = await anon.from(t).select("*").limit(1);
    check(`anon blocked from ${t}`, !!r.error || (r.data?.length ?? 0) === 0, r.error ? r.error.code : `${r.data?.length} rows`);
  }

  // anon: privileged RPCs denied
  for (const [fn, args] of [
    ["create_enquiry", { p: {} }],
    ["consume_rate_limit", { p_key: "x", p_limit: 1, p_window_seconds: 60 }],
    ["track_repair", { p_reference: "x", p_token_hash: "x" }],
  ] as const) {
    const r = await anon.rpc(fn, args as never);
    check(`anon cannot call ${fn}`, !!r.error, r.error?.code ?? "ALLOWED!");
  }

  // anon: public search works
  const s = await anon.rpc("catalog_search", { p_query: "stove" });
  check("anon can call catalog_search", !s.error, s.error?.message);

  // anon: cannot write
  const w = await anon.from("products").insert({ slug: "hack", name: "hack" });
  check("anon cannot insert products", !!w.error, w.error?.code);

  // service role: server-only RPC works
  const rl = await admin.rpc("consume_rate_limit", { p_key: "live-check", p_limit: 1000, p_window_seconds: 60 });
  check("server (secret key) can call consume_rate_limit", !rl.error && rl.data === true, rl.error?.message);

  // storage buckets
  const b = await admin.storage.listBuckets();
  const ids = (b.data ?? []).map((x) => `${x.id}:${x.public ? "public" : "private"}`).sort();
  check("storage buckets configured", ids.join(",") === "catalog-media:public,private-uploads:private", ids.join(","));

  // anon cannot list private bucket
  const pl = await anon.storage.from("private-uploads").list();
  check("anon cannot list private-uploads", !!pl.error || (pl.data?.length ?? 0) === 0, pl.error?.message ?? `${pl.data?.length} objects`);

  console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll live checks passed");
  process.exit(failures ? 1 : 0);
}
main();
