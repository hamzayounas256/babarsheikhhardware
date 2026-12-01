import Link from "next/link";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { buttonClass, Input, Select } from "@/components/ui";

export default async function RepairsPage({ searchParams }: PageProps<"/admin/repairs">) {
  const staff = await requirePermission("repairs.view", "repairs.manage", "repairs.work_assigned");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().replace(/[%,()]/g, "").slice(0, 60) : "";
  const view = sp.status === "completed" ? "completed" : sp.status === "closed" ? "closed" : "open";
  const sb = await createClient();
  let query = sb.from("repair_requests")
    .select("id, reference, name, phone, appliance_type, brand, model, status, service_mode, created_at, job:repair_jobs(id, estimated_completion, technician:profiles!repair_jobs_technician_id_fkey(full_name))")
    .order("created_at", { ascending: false }).limit(200);
  if (view === "open") query = query.not("status", "in", "(completed,cancelled,declined)");
  if (view === "completed") query = query.eq("status", "completed");
  if (view === "closed") query = query.in("status", ["cancelled", "declined"]);
  if (q) query = query.or(`reference.ilike.%${q}%,name.ilike.%${q}%,phone.ilike.%${q}%,appliance_type.ilike.%${q}%`);
  const { data } = await query;
  type Row = { id: string; reference: string; name: string; phone: string; appliance_type: string; brand: string | null; model: string | null; status: string; service_mode: string; created_at: string; job: { id: string; estimated_completion: string | null; technician: { full_name: string | null } | null }[] | { id: string; estimated_completion: string | null; technician: { full_name: string | null } | null } | null };
  const jobOf = (r: Row) => (Array.isArray(r.job) ? r.job[0] : r.job) ?? null;
  return (
    <AdminPage title="Repair jobs" description={can(staff, "repairs.view", "repairs.manage") ? "Requests from the website and repairs in progress." : "Repair jobs assigned to you."}>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Reference, name, phone, appliance" className="max-w-xs" />
        <label htmlFor="status" className="sr-only">Show</label>
        <Select id="status" name="status" defaultValue={view === "open" ? "" : view} className="w-44"><option value="">Open</option><option value="completed">Completed</option><option value="closed">Cancelled / declined</option></Select>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <DataTable head={["Reference", "Customer", "Appliance", "Where", "Technician", "Due", "Status", "Received"]} empty={!data?.length ? <p className="p-8 text-center text-muted">Nothing here.</p> : null}>
        {((data ?? []) as unknown as Row[]).map((r) => {
          const job = jobOf(r);
          return (
            <tr key={r.id} className={r.status === "new_request" ? "font-semibold" : ""}>
              <td className="px-4 py-3"><Link href={`/admin/repairs/${r.id}`} className="text-navy hover:underline">{r.reference}</Link></td>
              <td className="px-4 py-3">{r.name}<span className="block text-xs font-normal text-muted" dir="ltr">{r.phone}</span></td>
              <td className="px-4 py-3">{[r.appliance_type, r.brand, r.model].filter(Boolean).join(" · ")}</td>
              <td className="px-4 py-3 font-normal">{r.service_mode === "home_visit" ? "Home visit" : "Shop"}</td>
              <td className="px-4 py-3 font-normal">{job?.technician?.full_name ?? "—"}</td>
              <td className="px-4 py-3 font-normal">{formatDate(job?.estimated_completion)}</td>
              <td className="px-4 py-3"><StatusBadge value={r.status} /></td>
              <td className="px-4 py-3 text-xs font-normal text-muted">{formatDateTime(r.created_at)}</td>
            </tr>
          );
        })}
      </DataTable>
    </AdminPage>
  );
}
