import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { AdminPage } from "@/components/admin/page";
import { AttributeManager, type AdminAttribute } from "./attribute-manager";

export default async function AttributesPage() {
  await requirePermission("categories.manage");
  const sb = await createClient();
  const [{ data: attrs }, { data: units }, { data: groups }] = await Promise.all([
    sb.from("attributes").select("*, attribute_options(id, value, label, label_ur, color_hex, sort_order)").order("sort_order").order("name"),
    sb.from("units").select("id, name, code").order("sort_order"),
    sb.from("attribute_groups").select("id, name").order("sort_order"),
  ]);
  return (
    <AdminPage title="Attributes & sizes" description="Define product properties such as Size, Finish, Material or Burner count. Attributes marked 'defines variants' create selectable options on products.">
      <AttributeManager attributes={(attrs ?? []) as AdminAttribute[]} units={units ?? []} groups={groups ?? []} />
    </AdminPage>
  );
}
