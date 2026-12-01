import { requirePermission } from "@/lib/auth/dal";
import { AdminPage } from "@/components/admin/page";
import { MediaLibrary } from "./media-library";

export default async function MediaPage() {
  await requirePermission("media.manage");
  return (
    <AdminPage title="Media library" description="Product photos, banners, logos and PDF documents. Files are checked and renamed safely on upload; SVG and HTML files are refused. A file that is still used cannot be deleted.">
      <MediaLibrary />
    </AdminPage>
  );
}
