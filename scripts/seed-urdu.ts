/**
 * Adds Urdu versions of the starter content to the live database (About page, policy pages, guides,
 * footer titles, Urdu page titles). Safe to re-run; only fills Urdu fields that are still empty,
 * so anything the owner already wrote in Urdu is kept.
 *
 *   npx tsx scripts/seed-urdu.ts
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { createClient } from "@supabase/supabase-js";
import { aboutBodyUr, aboutHighlightsUr, blogUr, footerColumnTitlesUr, legalBodiesUr, pageTitlesUr } from "./seed/urdu-content";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local");
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const log = (...a: unknown[]) => console.log("•", ...a);

function must<R extends { data: unknown; error: { message: string } | null }>(r: R, ctx: string): NonNullable<R["data"]> {
  if (r.error) throw new Error(`${ctx}: ${r.error.message}`);
  return r.data as NonNullable<R["data"]>;
}

async function main() {
  const pages = must(await sb.from("pages").select("id, slug"), "pages");
  const changed = new Set<string>();

  // 1) Urdu page titles (stored as the Urdu SEO row)
  for (const p of pages) {
    const title = pageTitlesUr[p.slug];
    if (!title) continue;
    const ex = must(await sb.from("seo_metadata").select("id, title").eq("entity_type", "page").eq("entity_id", p.id).eq("locale", "ur").maybeSingle(), "seo lookup");
    if (ex?.title) continue;
    must(await sb.from("seo_metadata").upsert({ entity_type: "page", entity_id: p.id, locale: "ur", title }, { onConflict: "entity_type,entity_id,locale" }), `seo ${p.slug}`);
    log("urdu title:", p.slug);
  }

  // 2) Page sections
  for (const p of pages) {
    const sections = must(await sb.from("page_sections").select("id, type, config").eq("page_id", p.id), "sections");
    for (const s of sections) {
      const c = { ...(s.config as Record<string, unknown>) };
      let dirty = false;
      const fill = (k: string, v: unknown) => { if (c[k] === undefined || c[k] === null || c[k] === "") { c[k] = v; dirty = true; } };
      if (s.type === "image_text" && p.slug === "about") fill("body_ur", aboutBodyUr);
      if (s.type === "image_text" && p.slug === "home") fill("body_ur", aboutBodyUr);
      if (s.type === "rich_text" && legalBodiesUr[p.slug]) fill("body_ur", legalBodiesUr[p.slug]);
      if (s.type === "business_highlights" && p.slug === "about" && Array.isArray(c.items)) {
        c.items = (c.items as Record<string, unknown>[]).map((it, i) => {
          const u = aboutHighlightsUr[i];
          if (!u || it.title_ur) return it;
          dirty = true;
          return { ...it, ...u };
        });
      }
      if (dirty) {
        must(await sb.from("page_sections").update({ config: c }).eq("id", s.id), `section ${s.id}`);
        changed.add(p.id);
      }
    }
  }
  for (const id of changed) must(await sb.rpc("publish_page", { p_page: id, p_note: "Urdu content" }), `publish ${id}`);
  log(`pages updated & republished: ${changed.size}`);

  // 3) Guides
  for (const [slug, v] of Object.entries(blogUr)) {
    const ex = must(await sb.from("blog_posts").select("id, excerpt_ur, body_ur").eq("slug", slug).maybeSingle(), `blog ${slug}`);
    if (!ex) continue;
    const patch: Record<string, string> = {};
    if (!ex.excerpt_ur) patch.excerpt_ur = v.excerpt_ur;
    if (!ex.body_ur) patch.body_ur = v.body_ur;
    if (Object.keys(patch).length) { must(await sb.from("blog_posts").update(patch).eq("id", ex.id), `blog ${slug}`); log("guide:", slug); }
  }

  // 4) Footer column titles
  const row = must(await sb.from("site_settings").select("value").eq("key", "site").maybeSingle(), "site settings");
  if (row) {
    const v = row.value as Record<string, unknown>;
    if (!Array.isArray(v.footer_column_titles_ur) || !v.footer_column_titles_ur.length) {
      must(await sb.from("site_settings").update({ value: { ...v, footer_column_titles_ur: footerColumnTitlesUr } }).eq("key", "site"), "footer titles");
      log("footer column titles (Urdu) set");
    }
  }
  console.log("Done. Restart the dev server (or revalidate) so cached pages pick up the new Urdu text.");
}

main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
