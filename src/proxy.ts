import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy (formerly "middleware").
 *
 * Storefront: English URLs are unprefixed (/products). They are rewritten internally to /en/... so the
 * [lang] root layout can render them; Urdu lives at /ur/... . A visit to /en/... is redirected to the
 * canonical unprefixed URL. No database or auth work happens here for public pages (they stay cacheable).
 *
 * Staff area (/admin, /login, ...): refreshes the Supabase session cookies and optimistically redirects
 * signed-out visitors away from /admin. This is NOT the security boundary: every admin page, Server Action
 * and the database (RLS) re-verify the user independently.
 */

const STAFF = /^\/(admin|preview|login|forgot-password|reset-password|auth)(\/|$)/;
const PROTECTED = /^\/(admin|preview)(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (STAFF.test(pathname)) return staff(request);

  if (pathname === "/en" || pathname.startsWith("/en/")) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }
  if (pathname === "/ur" || pathname.startsWith("/ur/")) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/en${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

async function staff(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() verifies the JWT signature (it does not trust the cookie blindly).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (PROTECTED.test(request.nextUrl.pathname) && !signedIn) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(login);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }

  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // everything except API routes, Next internals, metadata routes and files with an extension
  matcher: ["/((?!api|_next/static|_next/image|sitemap.xml|robots.txt|manifest.webmanifest|.*\\.[a-zA-Z0-9]+$).*)"],
};
