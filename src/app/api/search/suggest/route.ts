import { NextResponse, type NextRequest } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Autocomplete. Anonymous client + RLS => only published products/categories/brands.
 * Short public cache; no personal data involved.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ items: [] });
  const { data, error } = await createPublicClient().rpc("search_suggestions", { p_query: q, p_limit: 8 });
  if (error) return NextResponse.json({ items: [] }, { status: 200 });
  return NextResponse.json(
    { items: (data ?? []).map((r: { kind: string; label: string; label_ur: string | null; slug: string }) => ({ kind: r.kind, label: r.label, label_ur: r.label_ur, slug: r.slug })) },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
