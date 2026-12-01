"use server";

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, randomToken, sha256Hex, sniffFile } from "@/lib/security/request";

/**
 * Public, anonymous submissions. Each one:
 *   1. validates with Zod (and a honeypot field for bots)
 *   2. applies a DB-backed rate limit keyed by a salted IP hash
 *   3. stores data through a service-role-only database function that re-validates everything
 * The browser never gets the secret key and never writes to the database directly.
 */

export type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const phone = z.string().trim().min(7, "Enter a valid phone number").max(25)
  .refine((v) => v.replace(/\D/g, "").length >= 10, "Enter a valid phone number");
const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
const email = z.string().trim().max(200).optional().transform((v) => (v ? v : undefined))
  .refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email");
const contactBase = {
  name: z.string().trim().min(2, "Please enter your name").max(120),
  phone,
  whatsapp: optional(25),
  email,
  preferred_contact: z.enum(["phone", "whatsapp", "email"]).optional(),
  client_token: z.string().min(16).max(100),
  locale: z.enum(["en", "ur"]).default("en"),
  website: z.string().max(0, "spam").optional(), // honeypot: real users never fill this
};

function fieldErrors(e: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of e.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

const friendly = (msg: string) =>
  /restricted|permission/i.test(msg) ? "This request could not be processed."
    : msg.replace(/^.*?:\s*/, "").slice(0, 200);

function formObject(fd: FormData): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") o[k] = v;
  return o;
}

// ---------------------------------------------------------------------------
// Photo uploads to the PRIVATE bucket
// ---------------------------------------------------------------------------
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

async function readPhotos(fd: FormData): Promise<{ ok: true; files: { buf: Buffer; mime: string; ext: string }[] } | { ok: false; error: string }> {
  const files = fd.getAll("photos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && (f as File).size > 0);
  if (files.length > MAX_PHOTOS) return { ok: false, error: `Please attach at most ${MAX_PHOTOS} photos.` };
  const out = [];
  for (const f of files) {
    if (f.size > MAX_PHOTO_BYTES) return { ok: false, error: "Each photo must be 5 MB or smaller." };
    const buf = Buffer.from(await f.arrayBuffer());
    const type = sniffFile(buf, ["image/jpeg", "image/png", "image/webp"]);
    if (!type) return { ok: false, error: "Photos must be JPEG, PNG or WebP images." };
    out.push({ buf, ...type });
  }
  return { ok: true, files: out };
}

async function uploadPrivate(folder: string, files: { buf: Buffer; mime: string; ext: string }[]) {
  const admin = createAdminClient();
  const stored: { path: string; mime: string; size: number }[] = [];
  for (const f of files) {
    const path = `${folder}/${randomUUID()}.${f.ext}`;
    const { error } = await admin.storage.from("private-uploads").upload(path, f.buf, { contentType: f.mime, upsert: false });
    if (error) {
      if (stored.length) await admin.storage.from("private-uploads").remove(stored.map((s) => s.path));
      throw new Error("Photo upload failed");
    }
    stored.push({ path, mime: f.mime, size: f.buf.length });
  }
  return stored;
}

// ---------------------------------------------------------------------------
// Enquiry basket -> quotation request
// ---------------------------------------------------------------------------
const basketSchema = z.object({
  ...contactBase,
  message: optional(2000),
  items: z.array(z.object({
    variant_id: z.string().uuid(),
    quantity: z.coerce.number().positive().max(100000),
    note: optional(300),
  })).min(1, "Your basket is empty").max(50),
});

export async function submitEnquiryBasket(input: unknown): Promise<ActionResult<{ reference: string; duplicate: boolean }>> {
  const parsed = basketSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form.", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("enquiry", 8, 600))) return { ok: false, error: "rate" };
  const d = parsed.data;
  const { data, error } = await createAdminClient().rpc("create_enquiry", {
    p: {
      type: "product", name: d.name, phone: d.phone, whatsapp: d.whatsapp, email: d.email, message: d.message,
      preferred_contact: d.preferred_contact, client_token: d.client_token, locale: d.locale,
      items: d.items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity, note: i.note })),
    },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, reference: data.reference as string, duplicate: Boolean(data.duplicate) };
}

// ---------------------------------------------------------------------------
// Contact form & spare-part finder
// ---------------------------------------------------------------------------
const contactSchema = z.object({ ...contactBase, message: z.string().trim().min(5, "Please write a message").max(4000) });

export async function submitContact(_: unknown, fd: FormData): Promise<ActionResult<{ reference: string }>> {
  const parsed = contactSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: "Please check the form.", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("contact", 5, 600))) return { ok: false, error: "rate" };
  const d = parsed.data;
  const { data, error } = await createAdminClient().rpc("create_enquiry", {
    p: { type: "contact", name: d.name, phone: d.phone, whatsapp: d.whatsapp, email: d.email, message: d.message,
      preferred_contact: d.preferred_contact, client_token: d.client_token, locale: d.locale },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, reference: data.reference as string };
}

const sparePartSchema = z.object({
  ...contactBase,
  appliance_type: z.string().trim().min(2, "What kind of appliance is it?").max(80),
  appliance_brand: optional(80),
  model_number: optional(80),
  message: z.string().trim().min(5, "Please describe the part or problem").max(4000),
});

export async function submitSparePart(_: unknown, fd: FormData): Promise<ActionResult<{ reference: string }>> {
  const parsed = sparePartSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: "Please check the form.", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("spare_part", 5, 600))) return { ok: false, error: "rate" };
  const photos = await readPhotos(fd);
  if (!photos.ok) return { ok: false, error: photos.error, fieldErrors: { photos: photos.error } };

  const d = parsed.data;
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_enquiry", {
    p: {
      type: "spare_part", name: d.name, phone: d.phone, whatsapp: d.whatsapp, email: d.email, message: d.message,
      preferred_contact: d.preferred_contact, client_token: d.client_token, locale: d.locale,
      appliance: { type: d.appliance_type, brand: d.appliance_brand, model: d.model_number },
    },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  if (!data.duplicate && photos.files.length) {
    try {
      const stored = await uploadPrivate(`enquiries/${data.id}`, photos.files);
      await admin.from("enquiry_attachments").insert(stored.map((s) => ({
        enquiry_id: data.id, storage_path: s.path, mime_type: s.mime, size_bytes: s.size,
      })));
    } catch (e) {
      console.error("[spare-part] photo upload failed", (e as Error).message);
      return { ok: true, reference: data.reference as string }; // enquiry saved; photos are optional
    }
  }
  return { ok: true, reference: data.reference as string };
}

// ---------------------------------------------------------------------------
// Repair request + tracking
// ---------------------------------------------------------------------------
const repairSchema = z.object({
  ...contactBase,
  appliance_type: z.string().trim().min(2, "What kind of appliance is it?").max(80),
  brand: optional(80),
  model: optional(80),
  serial_number: optional(80),
  problem_description: z.string().trim().min(5, "Please describe the problem").max(4000),
  service_id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || undefined),
  service_mode: z.enum(["shop", "home_visit"]).default("shop"),
  privacy_consent: z.literal("on", { message: "Please accept to continue" }),
});

export async function submitRepairRequest(_: unknown, fd: FormData): Promise<ActionResult<{ reference: string; token: string | null }>> {
  const parsed = repairSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: "Please check the form.", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("repair", 5, 600))) return { ok: false, error: "rate" };
  const photos = await readPhotos(fd);
  if (!photos.ok) return { ok: false, error: photos.error, fieldErrors: { photos: photos.error } };

  const d = parsed.data;
  const token = randomToken();
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_repair_request", {
    p: { ...d, privacy_consent: true, website: undefined },
    p_token_hash: sha256Hex(token),
  });
  if (error) return { ok: false, error: friendly(error.message) };
  if (data.duplicate) return { ok: true, reference: data.reference as string, token: null };

  if (photos.files.length) {
    try {
      const stored = await uploadPrivate(`repairs/${data.id}`, photos.files);
      await admin.from("repair_attachments").insert(stored.map((s) => ({
        request_id: data.id, source: "customer", storage_path: s.path, mime_type: s.mime, size_bytes: s.size,
      })));
    } catch (e) {
      console.error("[repair] photo upload failed", (e as Error).message);
    }
  }
  return { ok: true, reference: data.reference as string, token };
}

const trackSchema = z.object({
  reference: z.string().trim().toUpperCase().regex(/^RPR-\d{4}-\d{6}$/, "Reference looks like RPR-2026-000123"),
  code: z.string().trim().min(20).max(100),
});

export type TrackingResult = {
  reference: string; appliance_type: string; brand: string | null; model: string | null; status: string;
  status_label: string; submitted_at: string; estimated_completion: string | null; customer_notes: string | null;
  collection_instructions: string | null;
  quotation: { total: number; labour: number; parts: number; status: string; valid_until: string | null;
    items: { description: string; quantity: number; unit_price: number; line_total: number }[] } | null;
  history: { status: string; label: string; note: string | null; at: string }[];
};

export async function trackRepair(input: { reference: string; code: string }): Promise<ActionResult<{ result: TrackingResult }>> {
  const parsed = trackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "notfound", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("track", 20, 600))) return { ok: false, error: "rate" };
  const { data, error } = await createAdminClient().rpc("track_repair", {
    p_reference: parsed.data.reference,
    p_token_hash: sha256Hex(parsed.data.code),
  });
  if (error) return { ok: false, error: "generic" };
  if (!data) return { ok: false, error: "notfound" };
  return { ok: true, result: data as TrackingResult };
}

// ---------------------------------------------------------------------------
// Owner-defined custom forms (validated against the published form definition)
// ---------------------------------------------------------------------------
export async function submitCustomForm(formKey: string, _: unknown, fd: FormData): Promise<ActionResult> {
  if (fd.get("website")) return { ok: false, error: "spam" };
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms").select("id, is_active, success_message, form_fields(key, type, is_required, is_visible, options, label)")
    .eq("key", formKey).maybeSingle();
  if (!form || !form.is_active) return { ok: false, error: "This form is not available." };
  if (!(await rateLimit(`form:${formKey}`, 6, 600))) return { ok: false, error: "rate" };

  const errors: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  for (const f of form.form_fields.filter((x: { is_visible: boolean }) => x.is_visible)) {
    if (f.type === "file") continue;
    const raw = f.type === "checkbox" ? fd.getAll(f.key).map(String) : String(fd.get(f.key) ?? "").trim();
    const empty = Array.isArray(raw) ? raw.length === 0 : raw === "";
    if (f.is_required && empty) { errors[f.key] = `${f.label} is required`; continue; }
    if (empty) continue;
    const opts = (f.options as { value: string }[] | string[]).map((o) => (typeof o === "string" ? o : o.value));
    const str = Array.isArray(raw) ? raw.join(",") : raw;
    if (str.length > 4000) errors[f.key] = "Too long";
    else if (f.type === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str)) errors[f.key] = "Invalid email";
    else if (f.type === "phone" && str.replace(/\D/g, "").length < 10) errors[f.key] = "Invalid phone";
    else if (f.type === "number" && !Number.isFinite(Number(str))) errors[f.key] = "Must be a number";
    else if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(str)) errors[f.key] = "Invalid date";
    else if ((f.type === "select" || f.type === "radio") && !opts.includes(str)) errors[f.key] = "Invalid choice";
    else if (f.type === "checkbox" && Array.isArray(raw) && raw.some((r) => !opts.includes(r))) errors[f.key] = "Invalid choice";
    else values[f.key] = raw;
  }
  if (Object.keys(errors).length) return { ok: false, error: "Please check the form.", fieldErrors: errors };

  const { error } = await admin.from("form_submissions").insert({
    form_id: form.id, data: values, client_token: String(fd.get("client_token") ?? "") || null,
    locale: String(fd.get("locale") ?? "en"),
  });
  if (error && !/duplicate key/i.test(error.message)) return { ok: false, error: "Could not save your submission." };
  return { ok: true, message: form.success_message };
}
