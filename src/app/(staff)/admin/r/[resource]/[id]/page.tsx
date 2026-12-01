import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getResource } from "@/features/admin/resources";
import { MEDIA_COLUMNS } from "@/lib/media";
import { AdminPage } from "@/components/admin/page";
import { ResourceForm } from "@/components/admin/resource-form";
import type { PickedMedia } from "@/components/admin/fields";
import { Alert } from "@/components/ui";

/** Create (`/new`) and edit (`/<uuid>`) for any declarative resource. */
export default async function ResourceEditPage({ params, searchParams }: PageProps<"/admin/r/[resource]/[id]">) {
  const { resource, id } = await params;
  const res = getResource(resource);
  if (!res) notFound();
  await requirePermission(res.permission);
  const sp = await searchParams;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const sb = await createClient();
  let row: Record<string, unknown> | null = null;
  if (!isNew) {
    const { data } = await sb.from(res.table).select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    row = data as Record<string, unknown>;
    if (res.fields.some((f) => f.type === "media_list")) {
      const { data: items } = await sb.from("gallery_items").select("media_id, caption, sort_order").eq("gallery_id", id).order("sort_order");
      row.items = (items ?? []).map((i) => ({ media_id: i.media_id, caption: i.caption ?? "" }));
    }
  }

  const mediaIds = new Set<string>();
  for (const f of res.fields) {
    if (f.type === "media" && row?.[f.name]) mediaIds.add(String(row[f.name]));
    if (f.type === "media_list") for (const i of (row?.items as { media_id: string }[]) ?? []) mediaIds.add(i.media_id);
  }
  let previews: Record<string, PickedMedia> = {};
  if (mediaIds.size) {
    const { data } = await sb.from("media").select(`${MEDIA_COLUMNS}, kind`).in("id", [...mediaIds]);
    previews = Object.fromEntries((data ?? []).map((m) => [m.id, m as PickedMedia]));
  }
  const publicPath = row && res.publicPath ? res.publicPath(row) : null;
  const title = isNew ? `New ${res.singular.toLowerCase()}` : String(row?.name ?? row?.title ?? row?.author_name ?? row?.question ?? row?.from_path ?? row?.model_number ?? res.singular);

  return (
    <AdminPage title={title} back={{ href: `/admin/r/${res.key}`, label: res.title }}
      actions={publicPath ? <Link href={publicPath} target="_blank" className="text-sm font-semibold text-orange-strong hover:underline">View on website ↗</Link> : undefined}>
      {sp.saved && <Alert tone="success" className="mb-4">Created successfully.</Alert>}
      <ResourceForm resourceKey={res.key} fields={res.fields} row={row} mediaPreviews={previews} listHref={`/admin/r/${res.key}`}
        singular={res.singular} deletable={res.deletable} />
    </AdminPage>
  );
}
