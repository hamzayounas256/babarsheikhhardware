import { type NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils/links";

/**
 * Landing point for Supabase email links (password recovery, staff invitations).
 * Supports both the PKCE `code` flow and the `token_hash` flow. Only same-site `next` paths are allowed.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"), "/admin");
  const sb = await createClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ type, token_hash: tokenHash })).error;

  const target = request.nextUrl.clone();
  target.search = "";
  target.pathname = ok ? next : "/forgot-password";
  if (!ok) target.searchParams.set("expired", "1");
  return NextResponse.redirect(target);
}
