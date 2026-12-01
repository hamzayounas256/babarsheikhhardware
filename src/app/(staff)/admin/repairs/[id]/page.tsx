import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import {
  addRepairPart, addRepairQuotationItem, consumeRepairPart, createInvoiceForRepair, createRepairJob, createRepairQuotation,
  removeRepairPart, removeRepairQuotationItem, updateRepairQuotation, updateRepairRequestStatus,
} from "@/features/admin/ops-actions";
import { formatDate, formatDateTime, formatPKR, formatQty } from "@/lib/utils/format";
import { telHref, whatsappUrl } from "@/lib/utils/links";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { ActionButton, LinesEditor, type Line } from "@/components/admin/ops";
import { Alert, buttonClass } from "@/components/ui";
import { GoTo } from "../../quotations/goto";
import { ApproveQuote, CreateJob, JobFields, PartPicker, PhotoUpload, StatusChanger } from "./repair-client";

export default async function RepairPage({ params }: PageProps<"/admin/repairs/[id]">) {
  const staff = await requirePermission("repairs.view", "repairs.manage", "repairs.work_assigned");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: r } = await sb.from("repair_requests")
    .select("*, service:services(name), repair_status_history(id, from_status, to_status, note, customer_visible, created_at, by:profiles(full_name)), repair_attachments(storage_path, source, created_at)")
    .eq("id", id).maybeSingle();
  if (!r) notFound();
  const { data: job } = await sb.from("repair_jobs")
    .select("*, technician:profiles!repair_jobs_technician_id_fkey(full_name), repair_quotations(id, version, status, labour_amount, parts_amount, total, approved_at, approval_method, approval_note, repair_quotation_items(id, description, quantity, unit_price, line_total)), repair_job_parts(id, quantity, unit_price, status, consumed_at, variant:product_variants(sku, product:products(name))), invoices(id, number, status, total, amount_paid)")
    .eq("request_id", id).maybeSingle();

  const manage = can(staff, "repairs.manage");
  const isTech = job?.technician_id === staff.id;
  const canWork = manage || (isTech && can(staff, "repairs.work_assigned"));
  const [{ data: techs }, { data: transitions }, { data: statuses }] = await Promise.all([
    manage ? sb.from("user_roles").select("user_id, role:roles(key), profile:profiles!user_roles_user_id_fkey(full_name, is_active)") : Promise.resolve({ data: [] }),
    sb.from("repair_status_transitions").select("from_status, to_status"),
    sb.from("repair_statuses").select("key, label"),
  ]);
  const technicianOptions = ((techs ?? []) as unknown as { user_id: string; role: { key: string }; profile: { full_name: string | null; is_active: boolean } }[])
    .filter((t) => t.profile?.is_active && ["technician", "manager", "owner", "administrator"].includes(t.role.key))
    .map((t) => ({ id: t.user_id, name: `${t.profile.full_name ?? "Staff"} (${t.role.key})` }));
  const labelOf = Object.fromEntries((statuses ?? []).map((s) => [s.key, s.label]));
  const next = (transitions ?? []).filter((t) => t.from_status === (job?.status ?? r.status)).map((t) => ({ key: t.to_status, label: labelOf[t.to_status] ?? t.to_status }));
  const paths = (r.repair_attachments as { storage_path: string; source: string }[]).map((a) => a.storage_path);
  const { data: signed } = paths.length ? await sb.storage.from("private-uploads").createSignedUrls(paths, 300) : { data: [] };
  const wa = whatsappUrl(r.whatsapp || r.phone, `Assalam-o-Alaikum ${r.name}, this is Babar Sheikh Hardware about your repair ${r.reference}.`);
  const tel = telHref(r.phone);

  type Q = { id: string; version: number; status: string; labour_amount: number; parts_amount: number; total: number; approved_at: string | null; approval_method: string | null; approval_note: string | null; repair_quotation_items: Line[] };
  const quotes = ((job?.repair_quotations ?? []) as Q[]).sort((a, b) => b.version - a.version);
  type P = { id: string; quantity: number; unit_price: number | null; status: string; consumed_at: string | null; variant: { sku: string; product: { name: string } } };
  const parts = (job?.repair_job_parts ?? []) as unknown as P[];
  const invoices = (job?.invoices ?? []) as { id: string; number: string | null; status: string; total: number; amount_paid: number }[];
  const history = (r.repair_status_history as { id: number; to_status: string; note: string | null; customer_visible: boolean; created_at: string; by: { full_name: string | null } | null }[]).sort((a, b) => a.id - b.id);

  return (
    <AdminPage title={`Repair ${r.reference}`} back={{ href: "/admin/repairs", label: "Repair jobs" }} actions={<StatusBadge value={job?.status ?? r.status} />}
      description={`${[r.appliance_type, r.brand, r.model].filter(Boolean).join(" · ")} · received ${formatDateTime(r.created_at)}`}>
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Panel title="Request">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted">Customer</dt><dd className="font-semibold">{r.name}</dd></div>
              <div><dt className="text-muted">Phone</dt><dd dir="ltr">{r.phone}{r.whatsapp ? ` · WA ${r.whatsapp}` : ""}</dd></div>
              {r.email && <div><dt className="text-muted">Email</dt><dd>{r.email}</dd></div>}
              <div><dt className="text-muted">Service</dt><dd>{(r.service as unknown as { name: string } | null)?.name ?? "Not specified"} · {r.service_mode === "home_visit" ? "Home visit" : "At the shop"}</dd></div>
              {r.serial_number && <div><dt className="text-muted">Serial</dt><dd>{r.serial_number}</dd></div>}
              <div><dt className="text-muted">Prefers</dt><dd className="capitalize">{r.preferred_contact ?? "—"}</dd></div>
            </dl>
            <p className="mt-4 whitespace-pre-line rounded-card bg-surface-muted p-3 text-sm">{r.problem_description}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {tel && <a href={tel} className={buttonClass("outline", "sm")}>Call</a>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm")}>WhatsApp</a>}
            </div>
          </Panel>

          {!job && manage && r.status === "new_request" && (
            <Panel title="Start the repair job">
              <CreateJob action={createRepairJob.bind(null, r.id)} technicians={technicianOptions} />
              <div className="mt-4 flex gap-2 border-t border-border pt-4">
                <ActionButton size="sm" variant="ghost" action={updateRepairRequestStatus.bind(null, r.id, "declined")} confirm="Decline this request?">Decline request</ActionButton>
                <ActionButton size="sm" variant="ghost" action={updateRepairRequestStatus.bind(null, r.id, "cancelled")} confirm="Cancel this request?">Cancel request</ActionButton>
              </div>
            </Panel>
          )}

          {job && (
            <>
              <JobFields jobId={job.id} canManage={manage} canWork={canWork} technicians={technicianOptions} initial={{
                technician_id: job.technician_id, existing_condition: job.existing_condition ?? "", inspection_notes: job.inspection_notes ?? "", diagnosis: job.diagnosis ?? "",
                internal_notes: job.internal_notes ?? "", customer_notes: job.customer_notes ?? "", collection_instructions: job.collection_instructions ?? "",
                estimated_completion: job.estimated_completion ?? "", warranty_days: job.warranty_days ?? "", warranty_notes: job.warranty_notes ?? "",
              }} />

              <Panel title="Quotation for the customer" actions={manage && !quotes.some((q) => q.status === "draft") ? <ActionButton size="sm" variant="outline" action={createRepairQuotation.bind(null, job.id, 0)}>{quotes.length ? "New version" : "Prepare quotation"}</ActionButton> : undefined}>
                {!quotes.length && <p className="text-sm text-muted">No quotation yet.</p>}
                <div className="space-y-6">
                  {quotes.map((q) => (
                    <div key={q.id} className="rounded-card border border-border p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">Version {q.version} <StatusBadge value={q.status} /></p>
                        <p className="text-lg font-extrabold text-navy">{formatPKR(q.total)}</p>
                      </div>
                      <LinesEditor lines={q.repair_quotation_items} editable={manage && q.status === "draft"} allowCustom
                        onAdd={addRepairQuotationItem.bind(null, q.id)}
                        onRemove={removeRepairQuotationItem} />
                      <p className="mt-2 text-sm">Labour: <strong>{formatPKR(q.labour_amount)}</strong> · Parts: {formatPKR(q.parts_amount)}</p>
                      {manage && q.status === "draft" && <ApproveQuote mode="labour" quotationId={q.id} labour={Number(q.labour_amount)} />}
                      {manage && q.status === "draft" && (
                        <div className="mt-3"><ActionButton size="sm" action={updateRepairQuotation.bind(null, q.id, { status: "sent" })}>Mark as sent to customer</ActionButton></div>
                      )}
                      {manage && q.status === "sent" && <ApproveQuote mode="approve" quotationId={q.id} labour={Number(q.labour_amount)} />}
                      {q.status === "approved" && <p className="mt-2 text-sm text-success">Approved {formatDateTime(q.approved_at)} via {q.approval_method?.replace("_", " ")}{q.approval_note ? ` — ${q.approval_note}` : ""}</p>}
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel title="Spare parts used">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-border">
                    {parts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2">{p.variant.product.name} <span className="font-mono text-xs text-muted">{p.variant.sku}</span></td>
                        <td className="py-2 text-end">× {formatQty(p.quantity)}</td>
                        <td className="py-2 text-end"><StatusBadge value={p.status} /></td>
                        <td className="py-2 text-end">
                          {p.status === "planned" && canWork && <ActionButton size="sm" action={consumeRepairPart.bind(null, p.id)} confirm="Use this part now? It will be deducted from stock.">Use part</ActionButton>}
                          {p.status === "planned" && manage && <ActionButton size="sm" variant="ghost" action={removeRepairPart.bind(null, p.id)}>Remove</ActionButton>}
                          {p.consumed_at && <span className="text-xs text-muted">{formatDateTime(p.consumed_at)}</span>}
                        </td>
                      </tr>
                    ))}
                    {!parts.length && <tr><td className="py-2 text-muted">No parts recorded.</td></tr>}
                  </tbody>
                </table>
                {canWork && <PartPicker action={addRepairPart.bind(null, job.id)} />}
              </Panel>
            </>
          )}

          <Panel title="Photos (private)">
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(signed ?? []).filter((s) => s.signedUrl).map((s) => <li key={s.path ?? s.signedUrl}><a href={s.signedUrl!} target="_blank" rel="noopener noreferrer"><img src={s.signedUrl!} alt="Repair photo" className="aspect-square w-full rounded-card object-cover" /></a></li>)}
            </ul>
            {!paths.length && <p className="text-sm text-muted">No photos.</p>}
            {canWork && <PhotoUpload requestId={r.id} jobId={job?.id ?? null} />}
          </Panel>
        </div>

        <div className="space-y-4">
          {job && canWork && next.length > 0 && <StatusChanger jobId={job.id} next={next} />}
          {job && next.length === 0 && <Alert tone="info">This repair is {labelOf[job.status]?.toLowerCase()}. No further status changes.</Alert>}
          {job && (
            <Panel title="Invoice & payment">
              {invoices.map((i) => (
                <p key={i.id} className="text-sm"><Link href={`/admin/invoices/${i.id}`} className="font-semibold underline">{i.number ?? "Draft invoice"}</Link> · {formatPKR(i.total)} · paid {formatPKR(i.amount_paid)} <StatusBadge value={i.status} /></p>
              ))}
              {!invoices.length && can(staff, "sales.manage") && (
                quotes.some((q) => q.status === "approved")
                  ? <GoTo base="/admin/invoices"><ActionButton variant="accent" size="sm" action={createInvoiceForRepair.bind(null, job.id)}>Create invoice</ActionButton></GoTo>
                  : <p className="text-sm text-muted">An invoice can be created after the customer approves a quotation.</p>
              )}
            </Panel>
          )}
          {job && <Panel title="Assigned"><p className="text-sm">{(job.technician as unknown as { full_name: string } | null)?.full_name ?? "Nobody yet"}{job.estimated_completion ? ` · due ${formatDate(job.estimated_completion)}` : ""}</p></Panel>}
          <Panel title="Timeline">
            <ol className="space-y-3 border-s-2 border-border ps-4 text-sm">
              {history.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -start-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-navy" aria-hidden />
                  <p className="font-semibold">{labelOf[h.to_status] ?? h.to_status}{!h.customer_visible && <span className="ms-1 text-xs font-normal text-muted">(internal)</span>}</p>
                  {h.note && <p className="text-muted">{h.note}</p>}
                  <p className="text-xs text-muted">{formatDateTime(h.created_at)}{h.by?.full_name ? ` · ${h.by.full_name}` : ""}</p>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-muted">The customer sees only non-internal entries on the tracking page.</p>
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
