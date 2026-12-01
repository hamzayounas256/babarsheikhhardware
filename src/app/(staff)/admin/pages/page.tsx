import Link from "next/link";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { NewPageForm } from "./new-page";

export default async function PagesAdmin() {
  await requirePermission("cms.manage");
  const sb = await createClient();
  const { data } = await sb.from("pages").select("id, title, slug, status, is_home, is_legal, legal_approved, has_unpublished_changes, published_at, updated_at").order("is_home", { ascending: false }).order("title");
  return (
    <AdminPage title="Pages & homepage" description="Build the homepage and pages like About Us or policies from ready-made sections. Changes stay in a draft until you publish.">
      <NewPageForm hasHome={(data ?? []).some((p) => p.is_home)} />
      <DataTable head={["Page", "Address", "Status", "Last published", ""]} empty={!data?.length ? <p className="p-8 text-center text-muted">No pages yet. Start by creating your homepage.</p> : null}>
        {(data ?? []).map((p) => (
          <tr key={p.id}>
            <td className="px-4 py-3">
              <Link href={`/admin/pages/${p.id}`} className="font-semibold text-navy hover:underline">{p.title}</Link>
              {p.is_home && <span className="ms-2 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-bold text-orange-strong">Homepage</span>}
              {p.is_legal && !p.legal_approved && <span className="ms-2 text-xs text-warning">Policy: pending review</span>}
            </td>
            <td className="px-4 py-3 font-mono text-xs">{p.is_home ? "/" : `/${p.slug}`}</td>
            <td className="px-4 py-3"><StatusBadge value={p.status} />{p.has_unpublished_changes && p.status === "published" && <span className="ms-2 text-xs text-warning">unpublished changes</span>}</td>
            <td className="px-4 py-3 text-xs text-muted">{formatDateTime(p.published_at) || "Never"}</td>
            <td className="px-4 py-3 text-end"><Link href={`/admin/pages/${p.id}`} className="text-sm font-semibold text-orange-strong hover:underline">Edit</Link></td>
          </tr>
        ))}
      </DataTable>
    </AdminPage>
  );
}
