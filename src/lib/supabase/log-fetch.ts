import "server-only";

/**
 * fetch wrapper for Supabase clients that logs FAILED database/API requests (status >= 400) to the
 * server log with the error code and message only — never request bodies, row data, tokens or cookies.
 * Pages often treat an empty result as "nothing found"; this makes broken queries visible in
 * `next dev`/`next start` output and in Vercel's function logs instead of failing silently.
 */
export const loggingFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.status >= 400) {
    try {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      // auth "not signed in" and expected 401/404 on optional lookups are noise; log everything else
      if (!url.pathname.startsWith("/auth/")) {
        const body = await res.clone().text();
        let detail = body.slice(0, 300);
        try {
          const j = JSON.parse(body) as { code?: string; message?: string; hint?: string };
          detail = [j.code, j.message, j.hint].filter(Boolean).join(" | ");
        } catch { /* not JSON */ }
        const target = url.pathname.replace(/^\/rest\/v1\//, "").replace(/^\/storage\/v1\//, "storage:");
        console.error(`[supabase] ${init?.method ?? "GET"} ${target} -> ${res.status} ${detail}`);
      }
    } catch { /* never let logging break a request */ }
  }
  return res;
};
