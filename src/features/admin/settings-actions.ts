"use server";

import { updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { businessSchema, siteSchema, themeSchema } from "@/lib/settings/schema";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export async function saveSettings(input: { business: unknown; site: unknown }): Promise<Result> {
  const auth = await authorize("settings.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const b = businessSchema.safeParse(input.business);
  const s = siteSchema.safeParse(input.site);
  if (!b.success || !s.success) {
    const fe: Record<string, string> = {};
    for (const i of [...(b.error?.issues ?? []), ...(s.error?.issues ?? [])]) fe[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fe };
  }
  if (s.data.announcement_link && !/^(\/|https:\/\/)/.test(s.data.announcement_link)) {
    return { ok: false, error: "The announcement link must start with / or https://", fieldErrors: { announcement_link: "Invalid link" } };
  }
  const sb = await createClient();
  const { error } = await sb.from("site_settings").upsert([
    { key: "business", value: b.data, is_public: true, updated_by: auth.staff.id },
    { key: "site", value: s.data, is_public: true, updated_by: auth.staff.id },
  ]);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  await sb.rpc("write_audit", { p_action: "settings.update", p_entity_type: "settings", p_entity_id: "site", p_details: {} });
  updateTag(TAG.settings);
  return { ok: true };
}

export async function saveTheme(draft: unknown, publish: boolean): Promise<Result> {
  const auth = await authorize("settings.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const t = themeSchema.safeParse(draft);
  if (!t.success) return { ok: false, error: t.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  const sb = await createClient();
  const { error } = await sb.from("theme_settings").update({ draft: t.data }).eq("id", 1);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (publish) {
    const { error: e2 } = await sb.rpc("publish_theme");
    if (e2) return { ok: false, error: await friendlyDbError(e2) };
    updateTag(TAG.theme);
  }
  return { ok: true };
}
