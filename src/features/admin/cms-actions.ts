"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { defaultConfig, isSectionType, sectionDefs, validateSection, type Field } from "@/lib/cms/sections";
import { sanitizeHtml } from "@/lib/security/sanitize";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const pageSlug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/, "Use lowercase words with hyphens, e.g. about-us or legal/privacy-policy").max(120);

async function invalidatePage(slug?: string) {
  updateTag(TAG.pages); updateTag(TAG.media); updateTag(TAG.menus);
  updateTag(TAG.page("__home__"));
  if (slug) {
    updateTag(TAG.page(slug));
    // Also drop any cached copy of this exact URL (e.g. a "not found" cached because someone opened the
    // address before the page existed). English pages are served from /en internally.
    for (const path of [`/en/${slug}`, `/ur/${slug}`]) revalidatePath(path); // internal (rewritten) paths
  }
}

export async function createPage(input: { title: string; slug: string; template?: string; is_legal?: boolean }): Promise<R<{ id: string }>> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ title: z.string().trim().min(1, "Title is required").max(160), slug: pageSlug, template: z.enum(["default", "landing", "contact", "legal", "blank"]).default("default"), is_legal: z.boolean().default(false) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { data, error } = await sb.from("pages").insert({ ...p.data, created_by: auth.staff.id, updated_by: auth.staff.id }).select("id").single();
  if (error) return { ok: false, error: /reserved/.test(error.message) ? "That address is used by the website itself. Choose another slug." : await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

export async function updatePageMeta(id: string, input: { title?: string; slug?: string; template?: string; is_legal?: boolean; legal_approved?: boolean; status?: "draft" | "archived" }): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ title: z.string().trim().min(1).max(160).optional(), slug: pageSlug.optional(), template: z.enum(["default", "landing", "contact", "legal", "blank"]).optional(), is_legal: z.boolean().optional(), legal_approved: z.boolean().optional(), status: z.enum(["draft", "archived"]).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (p.data.legal_approved !== undefined) {
    const a2 = await authorize("cms.publish");
    if ("error" in a2) return { ok: false, error: "Only staff who can publish may approve a policy." };
  }
  const sb = await createClient();
  const { data: old } = await sb.from("pages").select("slug").eq("id", id).maybeSingle();
  const { error } = await sb.from("pages").update({ ...p.data, updated_by: auth.staff.id }).eq("id", id);
  if (error) return { ok: false, error: /reserved/.test(error.message) ? "That address is used by the website itself." : await friendlyDbError(error) };
  if (old?.slug && p.data.slug && old.slug !== p.data.slug) {
    // keep the old address working (same as products/categories)
    await sb.from("redirects").delete().eq("from_path", `/${p.data.slug}`);
    await sb.from("redirects").upsert({ from_path: `/${old.slug}`, to_path: `/${p.data.slug}`, status_code: 301, is_active: true }, { onConflict: "from_path" });
    updateTag(TAG.redirects);
  }
  await invalidatePage(old?.slug);
  if (p.data.slug) await invalidatePage(p.data.slug);
  return { ok: true };
}

export async function setHomePage(id: string): Promise<R> {
  const auth = await authorize("cms.publish");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  await sb.from("pages").update({ is_home: false }).eq("is_home", true);
  const { error } = await sb.from("pages").update({ is_home: true }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  await invalidatePage();
  return { ok: true };
}

export async function addSection(pageId: string, type: string): Promise<R<{ id: string }>> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!isSectionType(type)) return { ok: false, error: "Unknown section type." };
  const sb = await createClient();
  const { data: last } = await sb.from("page_sections").select("sort_order").eq("page_id", pageId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb.from("page_sections").insert({ page_id: pageId, type, config: defaultConfig(type), sort_order: (last?.sort_order ?? -1) + 1 }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

/** Sanitize every html field (incl. Urdu variants and list items) before storing. */
function sanitizeConfig(fields: Field[], config: Record<string, unknown>): Record<string, unknown> {
  const out = { ...config };
  for (const f of fields) {
    for (const key of [f.name, `${f.name}_ur`]) {
      if (f.type === "html" && typeof out[key] === "string") out[key] = sanitizeHtml(out[key] as string);
      if (f.type === "list" && Array.isArray(out[key]) && f.fields) out[key] = (out[key] as Record<string, unknown>[]).map((item) => sanitizeConfig(f.fields!, item));
    }
  }
  return out;
}

export async function updateSection(id: string, type: string, config: unknown): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  let clean: Record<string, unknown>;
  try {
    clean = validateSection(type, config);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!isSectionType(type)) return { ok: false, error: "Unknown section type." };
  clean = sanitizeConfig(sectionDefs[type].fields, clean);
  const sb = await createClient();
  const { error } = await sb.from("page_sections").update({ config: clean }).eq("id", id).eq("type", type);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function setSectionVisible(id: string, visible: boolean): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("page_sections").update({ is_visible: visible }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function duplicateSection(id: string): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: s } = await sb.from("page_sections").select("page_id, type, config, sort_order, is_visible").eq("id", id).maybeSingle();
  if (!s) return { ok: false, error: "Section not found." };
  const { data: all } = await sb.from("page_sections").select("id, sort_order").eq("page_id", s.page_id).order("sort_order");
  const { data: copy, error } = await sb.from("page_sections").insert({ ...s, sort_order: s.sort_order + 1 }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  const ids = (all ?? []).map((x) => x.id);
  ids.splice(ids.indexOf(id) + 1, 0, copy.id);
  await sb.rpc("reorder_rows", { p_table: "page_sections", p_ids: ids });
  return { ok: true };
}

export async function deleteSection(id: string): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("page_sections").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function reorderSections(ids: string[]): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("reorder_rows", { p_table: "page_sections", p_ids: ids });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function publishPage(id: string, note: string): Promise<R> {
  const auth = await authorize("cms.publish");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  // validate every section before publishing
  const { data: secs } = await sb.from("page_sections").select("type, config").eq("page_id", id);
  for (const s of secs ?? []) {
    try { validateSection(s.type, s.config); } catch (e) { return { ok: false, error: `Fix this section before publishing — ${(e as Error).message}` }; }
  }
  const { error } = await sb.rpc("publish_page", { p_page: id, p_note: note.slice(0, 200) || null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  const { data: p } = await sb.from("pages").select("slug").eq("id", id).maybeSingle();
  await invalidatePage(p?.slug);
  return { ok: true };
}

export async function restoreRevision(pageId: string, revisionId: string, publish: boolean): Promise<R> {
  const auth = await authorize("cms.publish");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("restore_page_revision", { p_page: pageId, p_revision: revisionId, p_publish: publish });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  const { data: p } = await sb.from("pages").select("slug").eq("id", pageId).maybeSingle();
  await invalidatePage(p?.slug);
  return { ok: true };
}

export async function deletePage(id: string): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: p } = await sb.from("pages").select("slug, status, is_home").eq("id", id).maybeSingle();
  if (!p) return { ok: false, error: "Page not found." };
  if (p.is_home) return { ok: false, error: "Choose another homepage before deleting this one." };
  if (p.status === "published") return { ok: false, error: "Archive the page first (it is live)." };
  const { error } = await sb.from("pages").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  await invalidatePage(p.slug);
  return { ok: true };
}

/** Pickers inside section forms (content editors may not have product permissions). */
export async function cmsPickerOptions(kind: "products" | "categories" | "brands" | "services" | "gallery", q = ""): Promise<{ value: string; label: string }[]> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return [];
  const sb = await createClient();
  const term = q.trim().replace(/[%,()]/g, "").slice(0, 60);
  switch (kind) {
    case "products": {
      let query = sb.from("products").select("id, name").eq("status", "published").order("name").limit(30);
      if (term) query = query.ilike("name", `%${term}%`);
      const { data } = await query;
      return (data ?? []).map((r) => ({ value: r.id, label: r.name }));
    }
    case "categories": {
      const { data } = await sb.from("categories").select("id, name, path").neq("status", "archived").order("path");
      return (data ?? []).map((r) => ({ value: r.id, label: `${r.path.split("/").length > 1 ? "— ".repeat(r.path.split("/").length - 1) : ""}${r.name}` }));
    }
    case "brands": { const { data } = await sb.from("brands").select("id, name").order("name"); return (data ?? []).map((r) => ({ value: r.id, label: r.name })); }
    case "services": { const { data } = await sb.from("services").select("id, name").order("name"); return (data ?? []).map((r) => ({ value: r.id, label: r.name })); }
    case "gallery": { const { data } = await sb.from("galleries").select("id, title").order("title"); return (data ?? []).map((r) => ({ value: r.id, label: r.title })); }
  }
}

export async function productLabels(ids: string[]): Promise<Record<string, string>> {
  const auth = await authorize("cms.manage");
  if ("error" in auth || !ids.length) return {};
  const sb = await createClient();
  const { data } = await sb.from("products").select("id, name").in("id", ids.slice(0, 60));
  return Object.fromEntries((data ?? []).map((r) => [r.id, r.name]));
}
