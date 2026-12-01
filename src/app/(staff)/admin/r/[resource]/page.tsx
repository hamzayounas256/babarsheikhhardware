import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getResource } from "@/features/admin/resources";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { AdminPage, DataTable, StatusBadge } from "@/components/admin/page";
import { buttonClass, Input } from "@/components/ui";

const PER_PAGE = 50;

export default async function ResourceListPage({ params, searchParams }: PageProps<"/admin/r/[resource]">) {
  const { resource } = await params;
  const res = getResource(resource);
  if (!res) notFound();
  await requirePermission(res.permission);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const page = Math.max(Number(sp.page) || 1, 1);

  const sb = await createClient();
  let query = sb.from(res.table).select("*", { count: "exact" });
  for (const o of res.orderBy) query = query.order(o.column, { ascending: o.ascending ?? true });
  if (q && res.search?.length) {
    const term = q.replace(/[%,()]/g, "");
    query = query.or(res.search.map((c) => `${c}.ilike.%${term}%`).join(","));
  }
  const { data, count, error } = await query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  const rows = (data ?? []) as Record<string, unknown>[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER_PAGE));
  const base = `/admin/r/${res.key}`;

  const cell = (row: Record<string, unknown>, c: (typeof res.list)[number]) => {
    const v = row[c.name];
    if (c.type === "badge") return <StatusBadge value={String(v ?? "")} />;
    if (c.type === "boolean") return v ? "Yes" : "No";
    if (c.type === "date") return formatDate(v as string);
    if (c.type === "money") return formatPKR(v as string);
    return String(v ?? "—");
  };

  return (
    <AdminPage title={res.title} description={res.description}
      actions={<Link href={`${base}/new`} className={buttonClass("accent")}>Add {res.singular.toLowerCase()}</Link>}>
      {res.search?.length ? (
        <form className="mb-4 flex max-w-md gap-2" role="search">
          <label htmlFor="q" className="sr-only">Search</label>
          <Input id="q" name="q" defaultValue={q} placeholder={`Search ${res.title.toLowerCase()}…`} />
          <button className={buttonClass("outline")}>Search</button>
        </form>
      ) : null}
      {error && <p role="alert" className="mb-4 text-sm text-danger">Could not load this list.</p>}
      <DataTable head={[...res.list.map((c) => c.label), ""]}
        empty={!rows.length ? <p className="p-8 text-center text-muted">{q ? "Nothing matches your search." : `No ${res.title.toLowerCase()} yet.`}</p> : null}>
        {rows.map((r) => (
          <tr key={String(r.id)} className="hover:bg-surface-muted/60">
            {res.list.map((c, i) => (
              <td key={c.name} className="px-4 py-3">
                {i === 0 ? <Link href={`${base}/${r.id}`} className="font-semibold text-navy hover:underline">{cell(r, c)}</Link> : cell(r, c)}
              </td>
            ))}
            <td className="px-4 py-3 text-end"><Link href={`${base}/${r.id}`} className="text-sm font-semibold text-orange-strong hover:underline">Edit</Link></td>
          </tr>
        ))}
      </DataTable>
      {pages > 1 && (
        <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
          {page > 1 && <Link href={`${base}?page=${page - 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={buttonClass("outline", "sm")}>Previous</Link>}
          <span>Page {page} of {pages} · {count} total</span>
          {page < pages && <Link href={`${base}?page=${page + 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={buttonClass("outline", "sm")}>Next</Link>}
        </nav>
      )}
    </AdminPage>
  );
}
