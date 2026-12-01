"use server";

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { updateTag } from "next/cache";
import { authorize, type Permission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getResource, type RField } from "./resources";
import { sanitizeHtml } from "@/lib/security/sanitize";
import { isSafeLink } from "@/lib/utils/links";
import { imageSize, sniffFile } from "@/lib/security/request";
import { TAG } from "@/lib/data/tags";
import { MEDIA_COLUMNS, type MediaRef } from "@/lib/media";

export type SaveResult = { ok: true; id: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Map Postgres/PostgREST errors to messages a shop owner understands. Never leak internals. */
export async function friendlyDbError(e: { message: string; code?: string } | null): Promise<string> {
  if (!e) return "Something went wrong.";
  const m = e.message;
  if (e.code === "23505" || /duplicate key/i.test(m)) {
    if (/slug/i.test(m)) return "That URL slug is already used. Choose another.";
    if (/sku/i.test(m)) return "That SKU is already used by another product variant.";
    if (/signature/i.test(m)) return "A variant with exactly these options already exists.";
    return "This value must be unique, and it is already used.";
  }
  if (e.code === "23503") return "This item is still used elsewhere (e.g. by products or pages), so it cannot be removed.";
  if (e.code === "42501" || /permission|row-level security/i.test(m)) return "You do not have permission to do this.";
  if (e.code === "23514" || e.code === "P0001" || e.code === "22023" || e.code === "P0002") return m.replace(/^.*?ERROR:\s*/, "");
  if (/check constraint/i.test(m)) return "One of the values is not allowed. Please review the form.";
  console.error("[admin] database error", e.code, m);
  return "The change could not be saved. Please try again.";
}

function fieldSchema(f: RField): z.ZodTypeAny {
  const opt = (s: z.ZodTypeAny) => s.optional().nullable().or(z.literal("").transform(() => null));
  switch (f.type) {
    case "text": case "textarea": case "phone": {
      const s = z.string().trim().max(f.max ?? (f.type === "textarea" ? 5000 : 300));
      return f.required ? s.min(1, `${f.label} is required`) : opt(s);
    }
    case "html": return f.required ? z.string().min(1, `${f.label} is required`).max(100000) : opt(z.string().max(100000));
    case "email": return opt(z.string().trim().email(`${f.label} must be a valid email`));
    case "url": return opt(z.string().trim().refine(isSafeLink, `${f.label} must be a safe link (/page or https://…)`));
    case "slug": return z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens only").max(100);
    case "number": {
      let s = z.coerce.number().int();
      if (f.min !== undefined) s = s.min(f.min);
      if (f.max !== undefined) s = s.max(f.max);
      return f.required ? s : opt(s);
    }
    case "money": return opt(z.coerce.number().min(0).max(1e10).transform((n) => Math.round(n * 100) / 100));
    case "boolean": return z.boolean().default(Boolean(f.default));
    case "select": return z.enum(f.options!.map((o) => o.value) as [string, ...string[]]);
    case "relation": case "media": return opt(z.string().uuid());
    case "datetime": return opt(z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date"));
    case "steps": return z.array(z.object({ title: z.string().trim().max(200), text: z.string().trim().max(1000).optional() })).max(20).default([]);
    case "media_list": return z.array(z.object({ media_id: z.string().uuid(), caption: z.string().max(300).optional() })).max(200).default([]);
  }
}

export async function saveResource(key: string, id: string | null, values: Record<string, unknown>): Promise<SaveResult> {
  const res = getResource(key);
  if (!res) return { ok: false, error: "Unknown section." };
  const auth = await authorize(res.permission);
  if ("error" in auth) return { ok: false, error: auth.error };

  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of res.fields) {
    shape[f.name] = fieldSchema(f);
    if (f.ur) shape[`${f.name}_ur`] = fieldSchema({ ...f, required: false });
  }
  const parsed = z.object(shape).safeParse(values);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fe };
  }
  const row: Record<string, unknown> = { ...parsed.data };
  let mediaList = null as { media_id: string; caption?: string }[] | null;
  for (const f of res.fields) {
    if (f.type === "html") {
      row[f.name] = row[f.name] ? sanitizeHtml(String(row[f.name])) : row[f.name];
      if (f.ur && row[`${f.name}_ur`]) row[`${f.name}_ur`] = sanitizeHtml(String(row[`${f.name}_ur`]));
    }
    if (f.type === "select" && key === "redirects" && f.name === "status_code") row[f.name] = Number(row[f.name]);
    if (f.type === "media_list") { mediaList = row[f.name] as typeof mediaList; delete row[f.name]; }
  }
  if (key === "faqs" && row.scope === "general") row.scope_id = null;
  if (key === "faqs" && row.scope === "service" && !row.scope_id) return { ok: false, error: "Choose the service this FAQ belongs to.", fieldErrors: { scope_id: "Required" } };
  if (key === "blog_posts" && row.body === null) row.body = "";

  const sb = await createClient();
  const q = id ? sb.from(res.table).update(row).eq("id", id).select("id").single() : sb.from(res.table).insert(row).select("id").single();
  const { data, error } = await q;
  if (error || !data) return { ok: false, error: await friendlyDbError(error) };
  const newId = (data as { id: string }).id;

  if (mediaList) {
    await sb.from("gallery_items").delete().eq("gallery_id", newId);
    if (mediaList.length) {
      const { error: e2 } = await sb.from("gallery_items").insert(mediaList.map((m, i) => ({ gallery_id: newId, media_id: m.media_id, caption: m.caption || null, sort_order: i })));
      if (e2) return { ok: false, error: await friendlyDbError(e2) };
    }
  }

  await sb.rpc("write_audit", { p_action: `${res.table}.${id ? "update" : "create"}`, p_entity_type: res.table, p_entity_id: newId, p_details: {} });
  for (const t of res.tags) updateTag(t);
  return { ok: true, id: newId };
}

export async function deleteResource(key: string, id: string): Promise<SaveResult> {
  const res = getResource(key);
  if (!res || !res.deletable) return { ok: false, error: "This item cannot be deleted. Archive or deactivate it instead." };
  const auth = await authorize(res.permission);
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from(res.table).delete({ count: "exact" }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Nothing was deleted (it may already be gone, or you lack permission)." };
  await sb.rpc("write_audit", { p_action: `${res.table}.delete`, p_entity_type: res.table, p_entity_id: id, p_details: {} });
  for (const t of res.tags) updateTag(t);
  return { ok: true, id };
}

// ---------------------------------------------------------------------------
// Relations & media library
// ---------------------------------------------------------------------------
const RELATION_TABLES = new Set(["brands", "service_categories", "services", "blog_categories", "categories", "units", "attribute_groups", "galleries", "suppliers", "customers", "inventory_locations"]);

export async function listRelationOptions(table: string, label: string): Promise<{ value: string; label: string }[]> {
  if (!RELATION_TABLES.has(table) || !/^[a-z_]+$/.test(label)) return [];
  const auth = await authorize();
  if ("error" in auth) return [];
  const sb = await createClient();
  const { data } = await sb.from(table).select(`id, ${label}` as "*").order(label).limit(1000);
  return ((data ?? []) as unknown as Record<string, string>[]).map((r) => ({ value: r.id, label: r[label] }));
}

export type MediaItem = MediaRef & { original_name: string | null; size_bytes: number; created_at: string; kind: string };

export async function listMedia(opts: { q?: string; page?: number; kind?: "image" | "document" | "all" } = {}): Promise<{ items: MediaItem[]; total: number }> {
  const auth = await authorize("media.manage", "products.manage", "cms.manage", "categories.manage", "repairs.manage");
  if ("error" in auth) return { items: [], total: 0 };
  const sb = await createClient();
  const page = Math.max(opts.page ?? 1, 1);
  let q = sb.from("media").select(`${MEDIA_COLUMNS}, original_name, size_bytes, created_at, kind`, { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * 48, page * 48 - 1);
  if (opts.q) q = q.or(`original_name.ilike.%${opts.q.replace(/[%,()]/g, "")}%,alt_text.ilike.%${opts.q.replace(/[%,()]/g, "")}%`);
  if (opts.kind && opts.kind !== "all") q = q.eq("kind", opts.kind);
  const { data, count } = await q;
  return { items: (data ?? []) as unknown as MediaItem[], total: count ?? 0 };
}

const MEDIA_FOLDERS = new Set(["products", "categories", "brands", "banners", "pages", "services", "blog", "gallery", "branding", "documents", "general"]);

export async function uploadMedia(fd: FormData): Promise<{ ok: true; items: MediaItem[] } | { ok: false; error: string }> {
  const auth = await authorize("media.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const folder = MEDIA_FOLDERS.has(String(fd.get("folder"))) ? String(fd.get("folder")) : "general";
  const files = fd.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && (f as File).size > 0);
  if (!files.length) return { ok: false, error: "Choose at least one file." };
  if (files.length > 20) return { ok: false, error: "Upload at most 20 files at a time." };

  const sb = await createClient();
  const out: MediaItem[] = [];
  for (const f of files) {
    if (f.size > 15 * 1024 * 1024) return { ok: false, error: `${f.name}: files must be 15 MB or smaller.` };
    const buf = Buffer.from(await f.arrayBuffer());
    // real type from the bytes; SVG/HTML/executables are rejected
    const type = sniffFile(buf, ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "application/pdf"]);
    if (!type) return { ok: false, error: `${f.name}: only JPEG, PNG, WebP, AVIF, GIF images and PDF documents are allowed.` };
    const path = `${type.mime === "application/pdf" ? "documents" : folder}/${randomUUID()}.${type.ext}`;
    const up = await sb.storage.from("catalog-media").upload(path, buf, { contentType: type.mime, cacheControl: "31536000", upsert: false });
    if (up.error) return { ok: false, error: `${f.name}: upload failed (${up.error.message}).` };
    const dims = type.mime.startsWith("image/") ? imageSize(buf, type.mime) : null;
    const alt = f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 200);
    const { data, error } = await sb.from("media").insert({
      storage_path: path, original_name: f.name.slice(0, 200), mime_type: type.mime, size_bytes: buf.length,
      width: dims?.width ?? null, height: dims?.height ?? null, alt_text: type.mime.startsWith("image/") ? alt : null,
      uploaded_by: auth.staff.id,
    }).select(`${MEDIA_COLUMNS}, original_name, size_bytes, created_at, kind`).single();
    if (error) {
      await sb.storage.from("catalog-media").remove([path]);
      return { ok: false, error: await friendlyDbError(error) };
    }
    out.push(data as unknown as MediaItem);
  }
  updateTag(TAG.media);
  return { ok: true, items: out };
}

export async function updateMedia(id: string, v: { alt_text?: string; alt_text_ur?: string; caption?: string }) {
  const auth = await authorize("media.manage");
  if ("error" in auth) return { ok: false as const, error: auth.error };
  const clean = (s?: string) => (s ? s.trim().slice(0, 300) : null);
  const sb = await createClient();
  const { error } = await sb.from("media").update({ alt_text: clean(v.alt_text), alt_text_ur: clean(v.alt_text_ur), caption: clean(v.caption) }).eq("id", id);
  if (error) return { ok: false as const, error: await friendlyDbError(error) };
  updateTag(TAG.media);
  return { ok: true as const };
}

export async function mediaUsage(id: string): Promise<{ type: string; label: string }[]> {
  const auth = await authorize("media.manage");
  if ("error" in auth) return [];
  const sb = await createClient();
  const { data } = await sb.rpc("media_usage", { p_media: id });
  return (data ?? []) as { type: string; label: string }[];
}

/** Safe deletion: refuses while the file is referenced anywhere (incl. page drafts and settings). */
export async function deleteMedia(id: string) {
  const auth = await authorize("media.manage");
  if ("error" in auth) return { ok: false as const, error: auth.error };
  const usage = await mediaUsage(id);
  if (usage.length) return { ok: false as const, error: `Still used by: ${usage.slice(0, 5).map((u) => `${u.type} "${u.label}"`).join(", ")}${usage.length > 5 ? "…" : ""}. Remove it there first.` };
  const sb = await createClient();
  const { data: m } = await sb.from("media").select("storage_path").eq("id", id).maybeSingle();
  if (!m) return { ok: false as const, error: "File not found." };
  const { error } = await sb.from("media").delete().eq("id", id);
  if (error) return { ok: false as const, error: await friendlyDbError(error) };
  await sb.storage.from("catalog-media").remove([m.storage_path]);
  await sb.rpc("write_audit", { p_action: "media.delete", p_entity_type: "media", p_entity_id: id, p_details: { path: m.storage_path } });
  updateTag(TAG.media);
  return { ok: true as const };
}

/** Shared by bespoke modules: invalidate public caches after a change. */
export async function invalidate(...tags: string[]) {
  const auth = await authorize();
  if ("error" in auth) return;
  for (const t of tags) updateTag(t);
}

export async function reorder(table: string, ids: string[], perm: Permission, tags: string[]) {
  const auth = await authorize(perm);
  if ("error" in auth) return { ok: false as const, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("reorder_rows", { p_table: table, p_ids: ids });
  if (error) return { ok: false as const, error: await friendlyDbError(error) };
  for (const t of tags) updateTag(t);
  return { ok: true as const };
}
