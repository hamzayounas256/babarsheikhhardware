import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";
import { AdminPage, DataTable } from "@/components/admin/page";
import { buttonClass } from "@/components/ui";

const PER = 100;

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requirePermission("audit.view");
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const sb = await createClient();
  const { data, count } = await sb.from("audit_logs").select("id, action, entity_type, entity_id, details, created_at, actor:profiles(full_name)", { count: "exact" })
    .order("id", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER));
  return (
    <AdminPage title="Audit log" description="Important actions recorded by the system. Entries cannot be changed or deleted.">
      <DataTable head={["When", "Who", "Action", "Item", "Details"]} empty={!data?.length ? <p className="p-8 text-center text-muted">Nothing recorded yet.</p> : null}>
        {(data ?? []).map((a) => (
          <tr key={a.id}>
            <td className="whitespace-nowrap px-4 py-2 text-xs text-muted">{formatDateTime(a.created_at)}</td>
            <td className="px-4 py-2">{(a.actor as unknown as { full_name: string | null } | null)?.full_name ?? "System"}</td>
            <td className="px-4 py-2 font-mono text-xs">{a.action}</td>
            <td className="px-4 py-2 text-xs">{a.entity_type}{a.entity_id ? ` · ${String(a.entity_id).slice(0, 8)}` : ""}</td>
            <td className="max-w-xs truncate px-4 py-2 font-mono text-xs text-muted">{JSON.stringify(a.details) === "{}" ? "" : JSON.stringify(a.details)}</td>
          </tr>
        ))}
      </DataTable>
      <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
        {page > 1 && <Link href={`?page=${page - 1}`} className={buttonClass("outline", "sm")}>Newer</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link href={`?page=${page + 1}`} className={buttonClass("outline", "sm")}>Older</Link>}
      </nav>
    </AdminPage>
  );
}
