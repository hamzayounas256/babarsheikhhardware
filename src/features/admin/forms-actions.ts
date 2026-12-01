"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { TAG } from "@/lib/data/tags";
import { friendlyDbError } from "./actions";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function saveForm(id: string | null, input: { key: string; name: string; description?: string; success_message: string; is_active: boolean }): Promise<R<{ id: string }>> {
  const auth = await authorize("forms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ key: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{1,60}$/, "Key: lowercase letters, numbers, hyphens"), name: z.string().trim().min(1).max(120), description: z.string().max(1000).optional(), success_message: z.string().trim().min(1).max(500), is_active: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { data, error } = id
    ? await sb.from("forms").update({ name: p.data.name, description: p.data.description || null, success_message: p.data.success_message, is_active: p.data.is_active }).eq("id", id).select("id").single()
    : await sb.from("forms").insert(p.data).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.forms);
  return { ok: true, id: data.id };
}

const fieldSchema = z.object({
  key: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{0,60}$/, "Field key: lowercase letters, numbers, underscores"),
  type: z.enum(["text", "email", "phone", "number", "textarea", "select", "radio", "checkbox", "date", "consent"]),
  label: z.string().trim().min(1).max(200), label_ur: z.string().max(200).optional().nullable(), description: z.string().max(500).optional().nullable(),
  placeholder: z.string().max(200).optional().nullable(), is_required: z.boolean(), is_visible: z.boolean(),
  options: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
});

export async function saveFormField(formId: string, id: string | null, input: unknown): Promise<R> {
  const auth = await authorize("forms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = fieldSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (["select", "radio", "checkbox"].includes(p.data.type) && !p.data.options.length) return { ok: false, error: "Add at least one choice." };
  const row = { ...p.data, options: p.data.options.map((o) => ({ value: o, label: o })) };
  const sb = await createClient();
  const { error } = id ? await sb.from("form_fields").update(row).eq("id", id) : await sb.from("form_fields").insert({ ...row, form_id: formId, sort_order: 999 });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.forms);
  return { ok: true };
}

export async function deleteFormField(id: string): Promise<R> {
  const auth = await authorize("forms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("form_fields").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  updateTag(TAG.forms);
  return { ok: true };
}

export async function setSubmissionStatus(id: string, status: "new" | "read" | "archived"): Promise<R> {
  const auth = await authorize("forms.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("form_submissions").update({ status }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}
