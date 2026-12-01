import { requirePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseTheme } from "@/lib/settings/schema";
import { AdminPage } from "@/components/admin/page";
import { ThemeEditor } from "./theme-editor";

export default async function ThemePage() {
  await requirePermission("settings.manage");
  const sb = await createClient();
  const { data } = await sb.from("theme_settings").select("draft, published, published_at").eq("id", 1).maybeSingle();
  const draft = parseTheme(Object.keys(data?.draft ?? {}).length ? data?.draft : data?.published);
  return (
    <AdminPage title="Theme & branding" description="Colours, fonts and layout. Changes stay in a draft until you publish.">
      <ThemeEditor initial={draft} publishedAt={data?.published_at ?? null} />
    </AdminPage>
  );
}
