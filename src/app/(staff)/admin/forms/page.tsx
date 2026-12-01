import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { FormEditor } from "./form-editor";

export default async function FormsPage() {
  await requirePermission("forms.manage");
  const sb = await createClient();
  const { data } = await sb.from("forms").select("id, key, name, is_active, is_system, form_submissions(status)").order("name");
  return (
    <AdminPage title="Forms & submissions" description="Extra forms you can place on a page. A form with key “bulk-order” appears on a published page with the address forms/bulk-order. Quotation, spare-part, repair and contact forms are built in (see Enquiries and Repairs).">
      <FormEditor form={null} />
      <DataTable head={["Form", "Key", "Status", "New submissions"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No custom forms yet.</p> : null}>
        {(data ?? []).map((f) => (
          <tr key={f.id}>
            <td className="px-4 py-3"><Link href={`/admin/forms/${f.id}`} className="font-semibold text-navy hover:underline">{f.name}</Link></td>
            <td className="px-4 py-3 font-mono text-xs">{f.key}</td>
            <td className="px-4 py-3"><StatusBadge value={f.is_active ? "active" : "disabled"} /></td>
            <td className="px-4 py-3">{(f.form_submissions as { status: string }[]).filter((s) => s.status === "new").length}</td>
          </tr>
        ))}
      </DataTable>
    </AdminPage>
  );
}
