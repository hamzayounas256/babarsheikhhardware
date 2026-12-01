import "server-only";
import { loggingFetch } from "./log-fetch";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/config/env";

/**
 * Anonymous, cookie-free Supabase client for PUBLIC catalog/CMS reads.
 *
 * Because it never touches cookies or headers it is safe to call inside a
 * `use cache` scope: the cached result can never contain per-user data.
 * It runs with the anon role, so RLS guarantees only published content is returned.
 */
export function createPublicClient() {
  const env = getPublicEnv();
  return createSupabaseClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: { fetch: loggingFetch },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
