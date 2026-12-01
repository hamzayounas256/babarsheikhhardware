import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { RenderSections } from "@/components/cms/render";
import { SiteFooter, SiteHeader, ThemeStyle } from "@/components/layout/site-chrome";
import type { PageSection } from "@/lib/data/public";

export const metadata = { title: "Draft preview", robots: { index: false, follow: false } };

/** Staff-only preview of a page's DRAFT sections (not what visitors see until it is published). */
async function Preview({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("cms.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: sections } = await sb.from("page_sections").select("id, type, config, is_visible").eq("page_id", id).order("sort_order");
  const visible = ((sections ?? []) as PageSection[]).filter((s) => s.is_visible);
  return (
    <>
      <ThemeStyle />
      <div className="sticky top-0 z-[80] bg-amber-400 px-4 py-1.5 text-center text-sm font-bold text-black">DRAFT PREVIEW — not visible to customers until published</div>
      <SiteHeader lang="en" />
      <main className="flex flex-col">{visible.length ? <RenderSections sections={visible} lang="en" /> : <p className="p-16 text-center text-muted">No visible sections.</p>}</main>
      <SiteFooter lang="en" />
    </>
  );
}

export default function PreviewPage({ params }: PageProps<"/preview/pages/[id]">) {
  return <Suspense fallback={<p className="p-10 text-center">Loading preview…</p>}><Preview params={params} /></Suspense>;
}
