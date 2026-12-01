"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { isSafeLink } from "@/lib/utils/links";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

type R = { ok: true } | { ok: false; error: string };

const itemSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(80), label_ur: z.string().trim().max(80).optional().nullable().transform((v) => v || null),
  link_type: z.enum(["page", "category", "product", "brand", "service", "blog_post", "external", "custom"]),
  target_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  url: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  parent_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  is_visible: z.boolean().default(true), open_in_new_tab: z.boolean().default(false), is_mega: z.boolean().default(false),
}).superRefine((v, ctx) => {
  if (["external", "custom"].includes(v.link_type)) {
    if (!v.url || !isSafeLink(v.url)) ctx.addIssue({ code: "custom", path: ["url"], message: "Enter a safe link: /page, https://…, tel: or mailto:" });
  } else if (!v.target_id) ctx.addIssue({ code: "custom", path: ["target_id"], message: "Choose what this links to" });
});

export async function saveMenuItem(menuId: string, id: string | null, input: unknown): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = itemSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const row = { ...p.data, menu_id: menuId, target_id: ["external", "custom"].includes(p.data.link_type) ? null : p.data.target_id, url: ["external", "custom"].includes(p.data.link_type) ? p.data.url : null };
  const sb = await createClient();
  const { error } = id ? await sb.from("menu_items").update(row).eq("id", id) : await sb.from("menu_items").insert({ ...row, sort_order: 999 });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.menus);
  return { ok: true };
}

export async function deleteMenuItem(id: string): Promise<R> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("menu_items").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.menus);
  return { ok: true };
}

export async function menuTargets(type: string, q = ""): Promise<{ value: string; label: string }[]> {
  const auth = await authorize("cms.manage");
  if ("error" in auth) return [];
  const sb = await createClient();
  const term = q.trim().replace(/[%,()]/g, "").slice(0, 60);
  const map: Record<string, { table: string; label: string; order: string }> = {
    page: { table: "pages", label: "title", order: "title" }, category: { table: "categories", label: "path", order: "path" },
    product: { table: "products", label: "name", order: "name" }, brand: { table: "brands", label: "name", order: "name" },
    service: { table: "services", label: "name", order: "name" }, blog_post: { table: "blog_posts", label: "title", order: "title" },
  };
  const m = map[type];
  if (!m) return [];
  let query = sb.from(m.table).select(`id, ${m.label}, status` as "*").order(m.order).limit(type === "product" ? 30 : 500);
  if (term) query = query.ilike(m.label, `%${term}%`);
  const { data } = await query;
  return ((data ?? []) as unknown as Record<string, string>[]).map((r) => ({ value: r.id, label: `${r[m.label]}${r.status && r.status !== "published" ? ` (${r.status})` : ""}` }));
}
