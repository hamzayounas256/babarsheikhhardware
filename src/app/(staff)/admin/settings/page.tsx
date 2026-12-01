import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseBusiness, parseSite } from "@/lib/settings/schema";
import { MEDIA_COLUMNS } from "@/lib/media";
import { AdminPage } from "@/components/admin/page";
import type { PickedMedia } from "@/components/admin/fields";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  await requirePermission("settings.manage");
  const sb = await createClient();
  const { data } = await sb.from("site_settings").select("key, value").in("key", ["business", "site"]);
  const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  const business = parseBusiness(map.business);
  const site = parseSite(map.site);
  const ids = [business.logo_media_id, business.favicon_media_id, site.seo_og_media_id].filter(Boolean) as string[];
  const { data: media } = ids.length ? await sb.from("media").select(`${MEDIA_COLUMNS}, kind`).in("id", ids) : { data: [] };
  const previews = Object.fromEntries((media ?? []).map((m) => [m.id, m as PickedMedia]));
  return (
    <AdminPage title="Business settings" description="Contact details, hours, logo and website options.">
      <SettingsForm business={business} site={site} previews={previews} />
    </AdminPage>
  );
}
