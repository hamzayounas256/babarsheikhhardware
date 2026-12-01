import "server-only";
import { loggingFetch } from "./log-fetch";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getPublicEnv } from "@/config/env";

/**
 * User-scoped Supabase client for Server Components, Server Actions and Route Handlers.
 * Reads the session from cookies, so it MUST be called at request time (inside <Suspense>
 * when used from a page) and MUST NOT be used inside a `use cache` scope.
 * All queries run as the signed-in user and are therefore subject to RLS.
 */
export async function createClient() {
  // Signed-in work must only run for a real request. Without this, Partial Prefetching prerenders admin
  // pages with cookies available and Supabase Auth's session-expiry checks call Date.now() mid-prerender.
  await connection();
  const env = getPublicEnv();
  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: { fetch: loggingFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component where cookies are read-only.
            // Session refresh is handled by proxy.ts, so this is safe to ignore.
          }
        },
      },
    },
  );
}
