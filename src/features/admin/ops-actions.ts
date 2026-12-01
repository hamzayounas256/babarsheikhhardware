"use server";

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { authorize } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { imageSize, sniffFile } from "@/lib/security/request";
import { friendlyDbError } from "./actions";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const uuid = z.string().uuid();
const num = (min = 0) => z.coerce.number().min(min).max(1e10);

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------
export async function recordStock(input: { variant_id: string; quantity: number; type: string; note?: string; unit_id?: string | null; location_id?: string | null; key: string }): Promise<R> {
  const auth = await authorize("inventory.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({
    variant_id: uuid, quantity: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 1e7, "Enter a non-zero quantity"),
    type: z.enum(["opening", "adjustment", "damage", "return_in", "return_out", "correction"]), note: z.string().max(300).optional(),
    unit_id: uuid.nullable().optional(), location_id: uuid.nullable().optional(), key: z.string().min(8).max(100),
  }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const d = p.data;
  // damage / returns to supplier always reduce; opening / customer returns always add
  const delta = ["damage", "return_out"].includes(d.type) ? -Math.abs(d.quantity) : ["opening", "return_in"].includes(d.type) ? Math.abs(d.quantity) : d.quantity;
  const sb = await createClient();
  const { error } = await sb.rpc("record_stock_movement", {
    p_variant: d.variant_id, p_delta: delta, p_type: d.type, p_location: d.location_id ?? null, p_note: d.note || null,
    p_idempotency_key: `ui:${d.key}`, p_unit: d.unit_id ?? null,
  });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function setReorderThreshold(variantId: string, locationId: string, threshold: number): Promise<R> {
  const auth = await authorize("inventory.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!Number.isFinite(threshold) || threshold < 0) return { ok: false, error: "Threshold must be zero or more." };
  const sb = await createClient();
  const { data: existing } = await sb.from("inventory_balances").select("variant_id").eq("variant_id", variantId).eq("location_id", locationId).maybeSingle();
  if (!existing) return { ok: false, error: "Record some stock for this item first." };
  const { error } = await sb.from("inventory_balances").update({ reorder_threshold: threshold }).eq("variant_id", variantId).eq("location_id", locationId);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  await sb.rpc("refresh_variant_availability", { p_variant: variantId });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Purchases
// ---------------------------------------------------------------------------
export async function createPurchase(input: { supplier_id: string | null; supplier_invoice_no?: string; purchased_at?: string; notes?: string }): Promise<R<{ id: string }>> {
  const auth = await authorize("suppliers.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data, error } = await sb.from("purchases").insert({
    supplier_id: input.supplier_id || null, supplier_invoice_no: input.supplier_invoice_no?.slice(0, 80) || null,
    purchased_at: input.purchased_at || new Date().toISOString().slice(0, 10), notes: input.notes?.slice(0, 2000) || null, created_by: auth.staff.id,
  }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

export async function addPurchaseItem(purchaseId: string, input: { variant_id: string; quantity: number; unit_id?: string | null; unit_cost: number }): Promise<R> {
  const auth = await authorize("suppliers.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ variant_id: uuid, quantity: num(0.001), unit_id: uuid.nullable().optional(), unit_cost: num(0) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("purchase_items").insert({ purchase_id: purchaseId, ...p.data, unit_id: p.data.unit_id || null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function removePurchaseItem(id: string): Promise<R> {
  const auth = await authorize("suppliers.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("purchase_items").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function receivePurchase(id: string): Promise<R> {
  const auth = await authorize("suppliers.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("receive_purchase", { p_purchase: id, p_location: null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function cancelPurchase(id: string): Promise<R> {
  const auth = await authorize("suppliers.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from("purchases").update({ status: "cancelled" }, { count: "exact" }).eq("id", id).eq("status", "draft");
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Only draft purchases can be cancelled." };
  return { ok: true };
}

/** Variant picker for purchases, quotations, invoices and repair parts. */
export async function searchVariants(q: string): Promise<{ id: string; sku: string; label: string; price: number | null }[]> {
  const auth = await authorize("inventory.view", "inventory.manage", "suppliers.manage", "quotations.manage", "sales.manage", "repairs.manage", "repairs.work_assigned", "products.manage");
  if ("error" in auth) return [];
  const term = q.trim().replace(/[%,()]/g, "").slice(0, 60);
  if (term.length < 2) return [];
  const sb = await createClient();
  const { data: byName } = await sb.from("products").select("id").ilike("name", `%${term}%`).limit(30);
  const ids = (byName ?? []).map((p) => p.id);
  let query = sb.from("product_variants").select("id, sku, name, retail_price, discount_price, product:products(name), variant_attribute_values(option:attribute_options(value))")
    .is("archived_at", null).limit(20);
  query = ids.length ? query.or(`sku.ilike.%${term}%,product_id.in.(${ids.join(",")})`) : query.ilike("sku", `%${term}%`);
  const { data } = await query;
  return ((data ?? []) as unknown as { id: string; sku: string; name: string | null; retail_price: string | null; discount_price: string | null; product: { name: string }; variant_attribute_values: { option: { value: string } | null }[] }[])
    .map((v) => {
      const opts = v.variant_attribute_values.map((a) => a.option?.value).filter(Boolean).join(", ");
      const price = v.discount_price ?? v.retail_price;
      return { id: v.id, sku: v.sku, label: `${v.product.name}${opts ? ` (${opts})` : v.name ? ` (${v.name})` : ""}`, price: price === null ? null : Number(price) };
    });
}

// ---------------------------------------------------------------------------
// Enquiries
// ---------------------------------------------------------------------------
export async function updateEnquiry(id: string, patch: { status?: string; assigned_to?: string | null }): Promise<R> {
  const auth = await authorize("enquiries.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ status: z.enum(["new", "contacted", "quoted", "won", "lost", "closed"]).optional(), assigned_to: uuid.nullable().optional() }).safeParse(patch);
  if (!p.success) return { ok: false, error: "Invalid change." };
  const sb = await createClient();
  const { error } = await sb.from("enquiries").update(p.data).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function addEnquiryNote(id: string, body: string): Promise<R> {
  const auth = await authorize("enquiries.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const text = body.trim().slice(0, 4000);
  if (!text) return { ok: false, error: "Write a note first." };
  const sb = await createClient();
  const { error } = await sb.from("enquiry_notes").insert({ enquiry_id: id, author_id: auth.staff.id, body: text });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

/** Short-lived signed URLs for PRIVATE customer photos (never public). */
export async function signedAttachmentUrls(paths: string[]): Promise<Record<string, string>> {
  const auth = await authorize("enquiries.view", "repairs.view", "repairs.manage", "repairs.work_assigned");
  if ("error" in auth || !paths.length) return {};
  const sb = await createClient();
  const { data } = await sb.storage.from("private-uploads").createSignedUrls(paths.slice(0, 20), 300);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------
export async function createQuotationFromEnquiry(enquiryId: string): Promise<R<{ id: string }>> {
  const auth = await authorize("quotations.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: e } = await sb.from("enquiries").select("id, customer_id, enquiry_items(variant_id, product_name, variant_label, sku, quantity, unit_name, quoted_unit_price)").eq("id", enquiryId).maybeSingle();
  if (!e) return { ok: false, error: "Enquiry not found." };
  const { data: q, error } = await sb.from("quotations").insert({ enquiry_id: e.id, customer_id: e.customer_id, created_by: auth.staff.id, valid_until: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (e.enquiry_items.length) {
    // current DB price at quotation time (the enquiry's snapshot is used only if the product has no price now)
    const vids = e.enquiry_items.map((i) => i.variant_id).filter(Boolean) as string[];
    const { data: vs } = vids.length ? await sb.from("product_variants").select("id, retail_price, discount_price").in("id", vids) : { data: [] };
    const priceOf = (id: string | null, fallback: string | null) => {
      const v = vs?.find((x) => x.id === id);
      return Number(v?.discount_price ?? v?.retail_price ?? fallback ?? 0);
    };
    const { error: e2 } = await sb.from("quotation_items").insert(e.enquiry_items.map((i, k) => ({
      quotation_id: q.id, variant_id: i.variant_id, description: `${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ""}`,
      sku: i.sku, quantity: i.quantity, unit_name: i.unit_name, unit_price: priceOf(i.variant_id, i.quoted_unit_price), sort_order: k,
    })));
    if (e2) return { ok: false, error: await friendlyDbError(e2) };
  }
  await sb.from("enquiries").update({ status: "quoted" }).eq("id", e.id);
  return { ok: true, id: q.id };
}

export async function createBlankQuotation(customerId: string | null): Promise<R<{ id: string }>> {
  const auth = await authorize("quotations.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data, error } = await sb.from("quotations").insert({ customer_id: customerId, created_by: auth.staff.id }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

const lineSchema = z.object({ variant_id: uuid.nullable().optional(), description: z.string().trim().min(1, "Description required").max(300), sku: z.string().max(60).nullable().optional(), quantity: num(0.001), unit_name: z.string().max(40).nullable().optional(), unit_price: num(0) });

export async function addDocumentLine(kind: "quotation" | "invoice", docId: string, input: unknown): Promise<R> {
  const auth = await authorize(kind === "quotation" ? "quotations.manage" : "sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = lineSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const table = kind === "quotation" ? "quotation_items" : "invoice_items";
  const { error } = await sb.from(table).insert({ [`${kind}_id`]: docId, ...p.data, variant_id: p.data.variant_id ?? null, sort_order: 999 });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function updateDocumentLine(kind: "quotation" | "invoice", lineId: string, patch: { quantity?: number; unit_price?: number; description?: string }): Promise<R> {
  const auth = await authorize(kind === "quotation" ? "quotations.manage" : "sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ quantity: num(0.001).optional(), unit_price: num(0).optional(), description: z.string().trim().min(1).max(300).optional() }).safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from(kind === "quotation" ? "quotation_items" : "invoice_items").update(p.data).eq("id", lineId);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function removeDocumentLine(kind: "quotation" | "invoice", lineId: string): Promise<R> {
  const auth = await authorize(kind === "quotation" ? "quotations.manage" : "sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from(kind === "quotation" ? "quotation_items" : "invoice_items").delete().eq("id", lineId);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function updateQuotation(id: string, patch: { status?: string; discount_amount?: number; valid_until?: string | null; notes?: string; customer_notes?: string }): Promise<R> {
  const auth = await authorize("quotations.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({
    status: z.enum(["draft", "sent", "accepted", "declined", "expired", "cancelled"]).optional(), discount_amount: num(0).optional(),
    valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), notes: z.string().max(3000).optional(), customer_notes: z.string().max(3000).optional(),
  }).safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("quotations").update(p.data).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (p.data.status === "accepted") {
    const { data: q } = await sb.from("quotations").select("enquiry_id").eq("id", id).maybeSingle();
    if (q?.enquiry_id) await sb.from("enquiries").update({ status: "won" }).eq("id", q.enquiry_id);
  }
  return { ok: true };
}

/** Optionally hold stock for an accepted quotation (released automatically when the invoice is issued). */
export async function reserveQuotationStock(id: string): Promise<R<{ reserved: number }>> {
  const auth = await authorize("inventory.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: items } = await sb.from("quotation_items").select("variant_id, quantity, variant:product_variants(track_inventory)").eq("quotation_id", id);
  let reserved = 0;
  for (const i of (items ?? []) as unknown as { variant_id: string | null; quantity: number; variant: { track_inventory: boolean } | null }[]) {
    if (!i.variant_id || !i.variant?.track_inventory) continue;
    const { error } = await sb.rpc("reserve_stock", { p_variant: i.variant_id, p_quantity: i.quantity, p_ref_type: "quotation", p_ref_id: id, p_location: null });
    if (error) return { ok: false, error: await friendlyDbError(error) };
    reserved++;
  }
  return { ok: true, reserved };
}

export async function createInvoiceFromQuotation(id: string): Promise<R<{ id: string }>> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: q } = await sb.from("quotations").select("id, status, customer_id, discount_amount, quotation_items(variant_id, description, sku, quantity, unit_name, unit_price, sort_order)").eq("id", id).maybeSingle();
  if (!q) return { ok: false, error: "Quotation not found." };
  if (q.status !== "accepted") return { ok: false, error: "Mark the quotation as accepted before creating an invoice." };
  const { data: existing } = await sb.from("invoices").select("id").eq("quotation_id", id).neq("status", "void").maybeSingle();
  if (existing) return { ok: true, id: existing.id };
  const { data: inv, error } = await sb.from("invoices").insert({ quotation_id: q.id, customer_id: q.customer_id, created_by: auth.staff.id }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (q.quotation_items.length) {
    const { error: e2 } = await sb.from("invoice_items").insert(q.quotation_items.map((i) => ({ invoice_id: inv.id, variant_id: i.variant_id, description: i.description, sku: i.sku, quantity: i.quantity, unit_name: i.unit_name, unit_price: i.unit_price, sort_order: i.sort_order })));
    if (e2) return { ok: false, error: await friendlyDbError(e2) };
  }
  if (Number(q.discount_amount) > 0) await sb.from("invoices").update({ discount_amount: q.discount_amount }).eq("id", inv.id);
  return { ok: true, id: inv.id };
}

// ---------------------------------------------------------------------------
// Invoices & payments
// ---------------------------------------------------------------------------
export async function createBlankInvoice(customerId: string | null, repairJobId: string | null = null): Promise<R<{ id: string }>> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data, error } = await sb.from("invoices").insert({ customer_id: customerId, repair_job_id: repairJobId, created_by: auth.staff.id }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

export async function updateInvoice(id: string, patch: { discount_amount?: number; due_date?: string | null; notes?: string; customer_id?: string | null }): Promise<R> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ discount_amount: num(0).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), notes: z.string().max(3000).optional(), customer_id: uuid.nullable().optional() }).safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("invoices").update(p.data).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function issueInvoice(id: string): Promise<R<{ number: string }>> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data, error } = await sb.rpc("issue_invoice", { p_invoice: id, p_location: null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, number: data as string };
}

export async function recordPayment(invoiceId: string, input: { amount: number; method: string; reference?: string; note?: string }): Promise<R> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ amount: num(0.01), method: z.enum(["cash", "bank_transfer", "easypaisa", "jazzcash", "cheque", "other"]), reference: z.string().max(100).optional(), note: z.string().max(500).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("payments").insert({ invoice_id: invoiceId, amount: Math.round(p.data.amount * 100) / 100, method: p.data.method, reference: p.data.reference || null, note: p.data.note || null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function voidInvoice(id: string): Promise<R> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from("invoices").update({ status: "void" }, { count: "exact" }).eq("id", id).eq("status", "draft");
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Only draft invoices can be voided here. Issued invoices are permanent financial records." };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Repairs
// ---------------------------------------------------------------------------
export async function createRepairJob(requestId: string, technicianId: string | null): Promise<R<{ id: string }>> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: existing } = await sb.from("repair_jobs").select("id").eq("request_id", requestId).maybeSingle();
  if (existing) return { ok: true, id: existing.id };
  const { data: settings } = await sb.from("site_settings").select("value").eq("key", "site").maybeSingle();
  const { data, error } = await sb.from("repair_jobs").insert({
    request_id: requestId, technician_id: technicianId, created_by: auth.staff.id,
    collection_instructions: (settings?.value as { repair_collection_instructions?: string } | null)?.repair_collection_instructions ?? null,
  }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

export async function updateRepairJob(id: string, patch: Record<string, unknown>): Promise<R> {
  const auth = await authorize("repairs.manage", "repairs.work_assigned");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({
    technician_id: uuid.nullable().optional(), existing_condition: z.string().max(3000).optional(), inspection_notes: z.string().max(5000).optional(),
    diagnosis: z.string().max(5000).optional(), internal_notes: z.string().max(5000).optional(), customer_notes: z.string().max(3000).optional(),
    collection_instructions: z.string().max(1000).optional(), estimated_completion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    warranty_days: z.coerce.number().int().min(0).max(3650).nullable().optional(), warranty_notes: z.string().max(1000).optional(),
  }).safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error, count } = await sb.from("repair_jobs").update(p.data, { count: "exact" }).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "You cannot edit this job." };
  return { ok: true };
}

export async function changeRepairStatus(jobId: string, to: string, note: string, customerVisible: boolean): Promise<R> {
  const auth = await authorize("repairs.manage", "repairs.work_assigned");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("change_repair_status", { p_job: jobId, p_to: to, p_note: note.trim().slice(0, 1000) || null, p_customer_visible: customerVisible });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function updateRepairRequestStatus(requestId: string, status: "cancelled" | "declined"): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from("repair_requests").update({ status }, { count: "exact" }).eq("id", requestId).eq("status", "new_request");
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Only new requests (without a job) can be closed here." };
  return { ok: true };
}

export async function createRepairQuotation(jobId: string, labour: number): Promise<R<{ id: string }>> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: last } = await sb.from("repair_quotations").select("version").eq("job_id", jobId).order("version", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb.from("repair_quotations").insert({ job_id: jobId, version: (last?.version ?? 0) + 1, labour_amount: Math.max(0, labour || 0), created_by: auth.staff.id }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true, id: data.id };
}

export async function updateRepairQuotation(id: string, patch: { labour_amount?: number; notes?: string; valid_until?: string | null; status?: "sent" | "rejected" }): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("repair_quotations").update(patch).eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function addRepairQuotationItem(quotationId: string, input: { description: string; variant_id?: string | null; quantity: number; unit_price: number }): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ description: z.string().trim().min(1).max(300), variant_id: uuid.nullable().optional(), quantity: num(0.001), unit_price: num(0) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("repair_quotation_items").insert({ quotation_id: quotationId, ...p.data, variant_id: p.data.variant_id ?? null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function removeRepairQuotationItem(id: string): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.from("repair_quotation_items").delete().eq("id", id);
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function approveRepairQuotation(id: string, method: string, note: string): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  if (!["phone", "whatsapp", "in_person", "other"].includes(method)) return { ok: false, error: "Choose how the customer approved." };
  const sb = await createClient();
  const { error } = await sb.rpc("approve_repair_quotation", { p_quotation: id, p_method: method, p_note: note.slice(0, 500) || null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function addRepairPart(jobId: string, input: { variant_id: string; quantity: number; unit_price?: number | null }): Promise<R> {
  const auth = await authorize("repairs.manage", "repairs.work_assigned");
  if ("error" in auth) return { ok: false, error: auth.error };
  const p = z.object({ variant_id: uuid, quantity: num(0.001), unit_price: num(0).nullable().optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("repair_job_parts").insert({ job_id: jobId, ...p.data, created_by: auth.staff.id });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function consumeRepairPart(partId: string): Promise<R> {
  const auth = await authorize("repairs.manage", "repairs.work_assigned");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error } = await sb.rpc("consume_repair_part", { p_part: partId, p_location: null });
  if (error) return { ok: false, error: await friendlyDbError(error) };
  return { ok: true };
}

export async function removeRepairPart(partId: string): Promise<R> {
  const auth = await authorize("repairs.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { error, count } = await sb.from("repair_job_parts").delete({ count: "exact" }).eq("id", partId).eq("status", "planned");
  if (error) return { ok: false, error: await friendlyDbError(error) };
  if (!count) return { ok: false, error: "Consumed parts cannot be removed (stock was already deducted)." };
  return { ok: true };
}

/** Staff photo uploads for a repair job (private bucket). */
export async function uploadRepairPhotos(requestId: string, jobId: string | null, fd: FormData): Promise<R> {
  const auth = await authorize("repairs.manage", "repairs.work_assigned");
  if ("error" in auth) return { ok: false, error: auth.error };
  const files = fd.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && (f as File).size > 0);
  if (!files.length || files.length > 10) return { ok: false, error: "Choose 1–10 photos." };
  const sb = await createClient();
  for (const f of files) {
    if (f.size > 8 * 1024 * 1024) return { ok: false, error: "Each photo must be 8 MB or smaller." };
    const buf = Buffer.from(await f.arrayBuffer());
    const t = sniffFile(buf, ["image/jpeg", "image/png", "image/webp"]);
    if (!t) return { ok: false, error: "Only JPEG, PNG or WebP photos." };
    void imageSize;
    const path = `repairs/${requestId}/${randomUUID()}.${t.ext}`;
    const up = await sb.storage.from("private-uploads").upload(path, buf, { contentType: t.mime });
    if (up.error) return { ok: false, error: `Upload failed: ${up.error.message}` };
    const { error } = await sb.from("repair_attachments").insert({ request_id: requestId, job_id: jobId, source: "staff", storage_path: path, mime_type: t.mime, size_bytes: buf.length, uploaded_by: auth.staff.id });
    if (error) { await sb.storage.from("private-uploads").remove([path]); return { ok: false, error: await friendlyDbError(error) }; }
  }
  return { ok: true };
}

export async function createInvoiceForRepair(jobId: string): Promise<R<{ id: string }>> {
  const auth = await authorize("sales.manage");
  if ("error" in auth) return { ok: false, error: auth.error };
  const sb = await createClient();
  const { data: existing } = await sb.from("invoices").select("id").eq("repair_job_id", jobId).neq("status", "void").maybeSingle();
  if (existing) return { ok: true, id: existing.id };
  const { data: job } = await sb.from("repair_jobs").select("id, request:repair_requests(customer_id, reference, appliance_type)").eq("id", jobId).maybeSingle();
  if (!job) return { ok: false, error: "Job not found." };
  const { data: q } = await sb.from("repair_quotations").select("labour_amount, repair_quotation_items(description, quantity, unit_price)").eq("job_id", jobId).eq("status", "approved").maybeSingle();
  if (!q) return { ok: false, error: "There is no approved quotation for this job yet." };
  const req = job.request as unknown as { customer_id: string | null; reference: string; appliance_type: string };
  const { data: inv, error } = await sb.from("invoices").insert({ customer_id: req.customer_id, repair_job_id: jobId, created_by: auth.staff.id, notes: `Repair ${req.reference}` }).select("id").single();
  if (error) return { ok: false, error: await friendlyDbError(error) };
  // Parts lines carry NO variant_id: their stock was already deducted when consumed on the job.
  const lines = [
    ...(Number(q.labour_amount) > 0 ? [{ description: `Repair labour — ${req.appliance_type}`, quantity: 1, unit_price: Number(q.labour_amount) }] : []),
    ...q.repair_quotation_items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unit_price: Number(i.unit_price) })),
  ];
  if (lines.length) {
    const { error: e2 } = await sb.from("invoice_items").insert(lines.map((l, k) => ({ invoice_id: inv.id, ...l, sort_order: k })));
    if (e2) return { ok: false, error: await friendlyDbError(e2) };
  }
  return { ok: true, id: inv.id };
}
