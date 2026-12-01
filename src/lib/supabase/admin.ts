import "server-only";
import { loggingFetch } from "./log-fetch";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, getServerEnv } from "@/config/env";

/**
 * PRIVILEGED client using the Supabase secret key. It BYPASSES Row-Level Security.
 *
 * Use only for narrowly-scoped server-side operations that cannot be expressed
 * with a user session (e.g. persisting an anonymous public form submission after
 * server-side validation and rate limiting, or provisioning staff accounts).
 * Always perform authorization BEFORE calling this, and never import it from
 * client code (the `server-only` import enforces this at build time).
 */
export function createAdminClient() {
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const { SUPABASE_SECRET_KEY } = getServerEnv();
  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    global: { fetch: loggingFetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
