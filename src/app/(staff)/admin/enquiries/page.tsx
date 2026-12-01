import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { buttonClass, Input, Select } from "@/components/ui";

const PER = 50;

export default async function EnquiriesPage({ searchParams }: PageProps<"/admin/enquiries">) {
  await requirePermission("enquiries.view");
  const sp = await searchParams;
  const status = ["new", "contacted", "quoted", "won", "lost", "closed"].includes(String(sp.status)) ? String(sp.status) : "";
  const type = ["product", "spare_part", "general", "contact"].includes(String(sp.type)) ? String(sp.type) : "";
  const q = typeof sp.q === "string" ? sp.q.trim().replace(/[%,()]/g, "").slice(0, 60) : "";
  const page = Math.max(Number(sp.page) || 1, 1);
  const sb = await createClient();
  let query = sb.from("enquiries").select("id, reference, type, name, phone, status, created_at, assigned:profiles!enquiries_assigned_to_fkey(full_name), enquiry_items(id)", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  if (status) query = query.eq("status", status);
  if (type) query = query.eq("type", type);
  if (q) query = query.or(`reference.ilike.%${q}%,name.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data, count } = await query;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER));
  const qs = (p: number) => new URLSearchParams({ ...(status && { status }), ...(type && { type }), ...(q && { q }), page: String(p) }).toString();

  return (
    <AdminPage title="Enquiries" description="Quotation requests, spare-part searches and contact messages from the website.">
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Reference, name or phone" className="max-w-xs" />
        <label htmlFor="status" className="sr-only">Status</label>
        <Select id="status" name="status" defaultValue={status} className="w-40"><option value="">All statuses</option>{["new", "contacted", "quoted", "won", "lost", "closed"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <label htmlFor="type" className="sr-only">Type</label>
        <Select id="type" name="type" defaultValue={type} className="w-44"><option value="">All types</option><option value="product">Quotation request</option><option value="spare_part">Spare-part search</option><option value="contact">Contact message</option><option value="general">General</option></Select>
        <button className={buttonClass("outline")}>Filter</button>
      </form>
      <DataTable head={["Reference", "Type", "Customer", "Items", "Assigned", "Status", "Received"]} empty={!data?.length ? <p className="p-8 text-center text-muted">No enquiries.</p> : null}>
        {(data ?? []).map((e) => (
          <tr key={e.id} className={e.status === "new" ? "font-semibold" : ""}>
            <td className="px-4 py-3"><Link href={`/admin/enquiries/${e.id}`} className="text-navy hover:underline">{e.reference}</Link></td>
            <td className="px-4 py-3 capitalize">{e.type.replace("_", " ")}</td>
            <td className="px-4 py-3">{e.name}<span className="block text-xs font-normal text-muted" dir="ltr">{e.phone}</span></td>
            <td className="px-4 py-3">{e.enquiry_items.length || "—"}</td>
            <td className="px-4 py-3 font-normal">{(e.assigned as unknown as { full_name: string } | null)?.full_name ?? "—"}</td>
            <td className="px-4 py-3"><StatusBadge value={e.status} /></td>
            <td className="px-4 py-3 text-xs font-normal text-muted">{formatDateTime(e.created_at)}</td>
          </tr>
        ))}
      </DataTable>
      <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
        {page > 1 && <Link href={`?${qs(page - 1)}`} className={buttonClass("outline", "sm")}>Previous</Link>}
        <span>Page {page} of {pages} · {count ?? 0} total</span>
        {page < pages && <Link href={`?${qs(page + 1)}`} className={buttonClass("outline", "sm")}>Next</Link>}
      </nav>
    </AdminPage>
  );
}
