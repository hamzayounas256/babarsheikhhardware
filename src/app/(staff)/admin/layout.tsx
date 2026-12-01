import { Suspense } from "react";
import { requireStaff, can } from "@/lib/auth/dal";
import { adminNav } from "@/features/admin/nav";
import { AdminShell } from "@/components/admin/shell";

async function Shell({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const nav = adminNav
    .map((g) => ({ ...g, items: g.items.filter((i) => i.perms.length === 0 || can(staff, ...i.perms)) }))
    .filter((g) => g.items.length);
  return <AdminShell nav={nav} staff={{ name: staff.name, email: staff.email, role: staff.role }}>{children}</AdminShell>;
}

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center" aria-busy="true">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-navy border-t-transparent" aria-label="Loading" />
    </div>
  );
}

/** Every admin page sits behind requireStaff(); each page and action re-checks its own permission. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
