import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLUMNS } from "@/lib/media";
import { AdminPage, StatusBadge } from "@/components/admin/page";
import type { PickedMedia } from "@/components/admin/fields";
import { PageBuilder } from "./page-builder";

export default async function PageEditor({ params }: PageProps<"/admin/pages/[id]">) {
  const staff = await requirePermission("cms.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const [{ data: page }, { data: sections }, { data: revisions }] = await Promise.all([
    sb.from("pages").select("*").eq("id", id).maybeSingle(),
    sb.from("page_sections").select("id, type, config, sort_order, is_visible").eq("page_id", id).order("sort_order"),
    sb.from("page_revisions").select("id, version, note, created_at, author:profiles(full_name)").eq("page_id", id).order("version", { ascending: false }).limit(30),
  ]);
  if (!page) notFound();
  // previews for every media id referenced anywhere in the draft
  const ids = [...new Set(JSON.stringify(sections ?? []).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [])];
  const { data: media } = ids.length ? await sb.from("media").select(`${MEDIA_COLUMNS}, kind`).in("id", ids) : { data: [] };
  return (
    <AdminPage title={page.title} back={{ href: "/admin/pages", label: "Pages" }}
      actions={<div className="flex items-center gap-2"><StatusBadge value={page.status} />{page.has_unpublished_changes && page.status === "published" && <span className="text-xs font-semibold text-warning">Unpublished changes</span>}</div>}>
      <PageBuilder
        page={{ id: page.id, title: page.title, slug: page.slug, template: page.template, status: page.status, is_home: page.is_home, is_legal: page.is_legal, legal_approved: page.legal_approved, published_revision_id: page.published_revision_id }}
        sections={(sections ?? []) as { id: string; type: string; config: Record<string, unknown>; sort_order: number; is_visible: boolean }[]}
        revisions={((revisions ?? []) as unknown as { id: string; version: number; note: string | null; created_at: string; author: { full_name: string | null } | null }[])}
        previews={Object.fromEntries((media ?? []).map((m) => [m.id, m as PickedMedia]))}
        canPublish={can(staff, "cms.publish")}
      />
    </AdminPage>
  );
}
