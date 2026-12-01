import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLUMNS } from "@/lib/media";
import { AdminPage } from "@/components/admin/page";
import type { PickedMedia } from "@/components/admin/fields";
import { CategoryManager, type AdminCategory } from "./category-manager";

export default async function CategoriesAdminPage() {
  await requirePermission("categories.manage");
  const sb = await createClient();
  const [{ data: cats }, { data: attrs }, { data: links }, { data: counts }] = await Promise.all([
    sb.from("categories").select("id, parent_id, slug, path, depth, name, name_ur, description, description_ur, image_media_id, banner_media_id, status, sort_order").order("depth").order("sort_order").order("name"),
    sb.from("attributes").select("id, name, input_type, is_variant_axis").order("sort_order").order("name"),
    sb.from("category_attributes").select("category_id, attribute_id"),
    sb.from("product_categories").select("category_id"),
  ]);
  const mediaIds = (cats ?? []).flatMap((c) => [c.image_media_id, c.banner_media_id]).filter(Boolean) as string[];
  const { data: media } = mediaIds.length ? await sb.from("media").select(`${MEDIA_COLUMNS}, kind`).in("id", mediaIds) : { data: [] };
  const productCount: Record<string, number> = {};
  for (const r of counts ?? []) productCount[r.category_id] = (productCount[r.category_id] ?? 0) + 1;

  return (
    <AdminPage title="Categories" description="Departments, categories and subcategories (any depth). Archiving a category hides it and everything inside it.">
      <CategoryManager
        categories={(cats ?? []) as AdminCategory[]}
        attributes={attrs ?? []}
        assigned={(links ?? []).reduce<Record<string, string[]>>((m, l) => ((m[l.category_id] ??= []).push(l.attribute_id), m), {})}
        productCount={productCount}
        previews={Object.fromEntries((media ?? []).map((m) => [m.id, m as PickedMedia]))}
      />
    </AdminPage>
  );
}
