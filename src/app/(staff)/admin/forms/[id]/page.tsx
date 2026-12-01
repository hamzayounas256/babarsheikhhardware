import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage } from "@/components/admin/page";
import { FieldsEditor, FormEditor, Submissions, type FormField } from "../form-editor";

export default async function FormPage({ params }: PageProps<"/admin/forms/[id]">) {
  await requirePermission("forms.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const [{ data: form }, { data: fields }, { data: subs }] = await Promise.all([
    sb.from("forms").select("*").eq("id", id).maybeSingle(),
    sb.from("form_fields").select("*").eq("form_id", id).order("sort_order"),
    sb.from("form_submissions").select("id, data, status, created_at").eq("form_id", id).neq("status", "archived").order("created_at", { ascending: false }).limit(200),
  ]);
  if (!form) notFound();
  return (
    <AdminPage title={form.name} back={{ href: "/admin/forms", label: "Forms" }} description={`Shown on the page with address /forms/${form.key} (create it under Pages).`}>
      <div className="space-y-6">
        <FormEditor form={form} />
        <FieldsEditor formId={form.id} fields={(fields ?? []) as FormField[]} />
        <Submissions rows={(subs ?? []) as { id: string; data: Record<string, unknown>; status: string; created_at: string }[]} fields={(fields ?? []) as FormField[]} />
      </div>
    </AdminPage>
  );
}
