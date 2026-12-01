import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage } from "@/components/admin/page";
import { MenuManager, type MenuItem } from "./menu-manager";

export default async function MenusPage({ searchParams }: PageProps<"/admin/menus">) {
  await requirePermission("cms.manage");
  const sp = await searchParams;
  const sb = await createClient();
  const { data: menus } = await sb.from("menus").select("id, key, name").order("key");
  const current = (menus ?? []).find((m) => m.key === sp.menu) ?? (menus ?? [])[0];
  const { data: items } = current ? await sb.from("menu_items").select("*").eq("menu_id", current.id).order("sort_order") : { data: [] };
  return (
    <AdminPage title="Menus" description="Navigation links for the header, mobile menu and footer columns. Until you add items, the website shows sensible default links.">
      {current && <MenuManager menus={menus ?? []} menu={current} items={(items ?? []) as MenuItem[]} />}
    </AdminPage>
  );
}
