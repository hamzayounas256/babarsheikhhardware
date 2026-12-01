import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createQuotationFromEnquiry } from "@/features/admin/ops-actions";
import { formatDateTime, formatPKR, formatQty } from "@/lib/utils/format";
import { telHref, whatsappUrl } from "@/lib/utils/links";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";
import { ActionButton } from "@/components/admin/ops";
import { buttonClass } from "@/components/ui";
import { EnquiryControls, NoteForm } from "./enquiry-client";

export default async function EnquiryPage({ params }: PageProps<"/admin/enquiries/[id]">) {
  const staff = await requirePermission("enquiries.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: e } = await sb.from("enquiries")
    .select("*, enquiry_items(*), enquiry_notes(id, body, created_at, author:profiles(full_name)), enquiry_attachments(storage_path, mime_type), quotations(id, reference, status, total)")
    .eq("id", id).maybeSingle();
  if (!e) notFound();
  const { data: staffList } = await sb.from("profiles").select("id, full_name").eq("is_active", true).order("full_name");
  const paths = (e.enquiry_attachments as { storage_path: string }[]).map((a) => a.storage_path);
  const { data: signed } = paths.length ? await sb.storage.from("private-uploads").createSignedUrls(paths, 300) : { data: [] };
  const canManage = can(staff, "enquiries.manage");
  const appliance = e.appliance as { type?: string; brand?: string; model?: string };
  type Item = { id: string; product_name: string; variant_label: string | null; sku: string | null; quantity: number; unit_name: string | null; quoted_unit_price: number | null; note: string | null };
  const items = e.enquiry_items as Item[];
  const wa = whatsappUrl(e.whatsapp || e.phone, `Assalam-o-Alaikum ${e.name}, regarding your enquiry ${e.reference} at Babar Sheikh Hardware:`);
  const tel = telHref(e.phone);
  const estimate = items.reduce((s, i) => (i.quoted_unit_price === null ? s : s + Number(i.quoted_unit_price) * Number(i.quantity)), 0);

  return (
    <AdminPage title={`Enquiry ${e.reference}`} back={{ href: "/admin/enquiries", label: "Enquiries" }}
      description={`${e.type.replace("_", " ")} · received ${formatDateTime(e.created_at)}`} actions={<StatusBadge value={e.status} />}>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Panel title="Customer">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted">Name</dt><dd className="font-semibold">{e.name}</dd></div>
              <div><dt className="text-muted">Phone</dt><dd dir="ltr">{e.phone}</dd></div>
              {e.whatsapp && <div><dt className="text-muted">WhatsApp</dt><dd dir="ltr">{e.whatsapp}</dd></div>}
              {e.email && <div><dt className="text-muted">Email</dt><dd>{e.email}</dd></div>}
              <div><dt className="text-muted">Prefers</dt><dd className="capitalize">{e.preferred_contact ?? "—"}</dd></div>
              <div><dt className="text-muted">Language</dt><dd>{e.locale === "ur" ? "Urdu" : "English"}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {tel && <a href={tel} className={buttonClass("outline", "sm")}>Call</a>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm")}>WhatsApp</a>}
              {e.email && <a href={`mailto:${e.email}?subject=${encodeURIComponent(`Your enquiry ${e.reference}`)}`} className={buttonClass("outline", "sm")}>Email</a>}
            </div>
          </Panel>
          {e.message && <Panel title="Message"><p className="whitespace-pre-line">{e.message}</p></Panel>}
          {(appliance.type || appliance.brand || appliance.model) && (
            <Panel title="Appliance"><p>{[appliance.type, appliance.brand, appliance.model].filter(Boolean).join(" · ")}</p></Panel>
          )}
          {items.length > 0 && (
            <Panel title="Requested items">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-muted"><tr><th className="py-2 text-start">Item</th><th className="py-2 text-end">Qty</th><th className="py-2 text-end">Price at enquiry</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {items.map((i) => (
                    <tr key={i.id}><td className="py-2">{i.product_name}{i.variant_label && <span className="text-muted"> ({i.variant_label})</span>} <span className="font-mono text-xs text-muted">{i.sku}</span></td>
                      <td className="py-2 text-end">{formatQty(i.quantity)} {i.unit_name ?? ""}</td><td className="py-2 text-end">{i.quoted_unit_price === null ? "On request" : formatPKR(i.quoted_unit_price)}</td></tr>
                  ))}
                </tbody>
              </table>
              {estimate > 0 && <p className="mt-3 text-end text-sm">Estimate: <strong>{formatPKR(estimate)}</strong></p>}
            </Panel>
          )}
          {(signed ?? []).length > 0 && (
            <Panel title="Customer photos (private)">
              <ul className="grid grid-cols-3 gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {(signed ?? []).filter((s) => s.signedUrl).map((s) => <li key={s.path ?? s.signedUrl}><a href={s.signedUrl!} target="_blank" rel="noopener noreferrer"><img src={s.signedUrl!} alt="Customer photo" className="aspect-square w-full rounded-card object-cover" /></a></li>)}
              </ul>
              <p className="mt-2 text-xs text-muted">Links expire after 5 minutes.</p>
            </Panel>
          )}
          <Panel title="Internal notes">
            <ul className="mb-4 space-y-3 text-sm">
              {(e.enquiry_notes as { id: string; body: string; created_at: string; author: { full_name: string | null } | null }[]).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((n) => (
                <li key={n.id} className="rounded-card bg-surface-muted p-3"><p className="whitespace-pre-line">{n.body}</p><p className="mt-1 text-xs text-muted">{n.author?.full_name ?? "Staff"} · {formatDateTime(n.created_at)}</p></li>
              ))}
              {!(e.enquiry_notes as unknown[]).length && <li className="text-muted">No notes yet.</li>}
            </ul>
            {canManage && <NoteForm enquiryId={e.id} />}
          </Panel>
        </div>
        <div className="space-y-4">
          {canManage && <EnquiryControls id={e.id} status={e.status} assignedTo={e.assigned_to} staff={staffList ?? []} />}
          <Panel title="Quotations">
            <ul className="mb-3 space-y-2 text-sm">
              {(e.quotations as { id: string; reference: string; status: string; total: number }[]).map((q) => (
                <li key={q.id} className="flex items-center justify-between"><Link href={`/admin/quotations/${q.id}`} className="font-semibold text-navy hover:underline">{q.reference}</Link><span>{formatPKR(q.total)} <StatusBadge value={q.status} /></span></li>
              ))}
            </ul>
            {can(staff, "quotations.manage") && <ActionButton action={createQuotationFromEnquiry.bind(null, e.id)} variant="accent" size="sm">Create quotation</ActionButton>}
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
