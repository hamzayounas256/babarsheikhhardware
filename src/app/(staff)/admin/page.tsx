import Link from "next/link";
import { can, requireStaff } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseBusiness, parseSite } from "@/lib/settings/schema";
import { formatDateTime } from "@/lib/utils/format";
import { AdminPage, Panel, StatusBadge } from "@/components/admin/page";

type Stats = Record<string, number>;

export default async function Dashboard() {
  const staff = await requireStaff();
  const sb = await createClient();
  const [{ data: stats }, settingsRes, enquiries, repairs, audit] = await Promise.all([
    sb.rpc("dashboard_stats"),
    sb.from("site_settings").select("key, value").in("key", ["business", "site"]),
    can(staff, "enquiries.view") ? sb.from("enquiries").select("id, reference, type, name, status, created_at").order("created_at", { ascending: false }).limit(6) : Promise.resolve({ data: null }),
    can(staff, "repairs.view", "repairs.manage", "repairs.work_assigned") ? sb.from("repair_requests").select("id, reference, appliance_type, name, status, created_at").order("created_at", { ascending: false }).limit(6) : Promise.resolve({ data: null }),
    can(staff, "audit.view") ? sb.from("audit_logs").select("id, action, entity_type, created_at").order("created_at", { ascending: false }).limit(8) : Promise.resolve({ data: null }),
  ]);
  const s = (stats ?? {}) as Stats;
  const map = Object.fromEntries((settingsRes.data ?? []).map((r) => [r.key, r.value]));
  const business = parseBusiness(map.business);
  const site = parseSite(map.site);

  const cards: { label: string; value: number; href: string; show: boolean; tone?: string }[] = [
    { label: "New enquiries", value: s.new_enquiries ?? 0, href: "/admin/enquiries?status=new", show: can(staff, "enquiries.view"), tone: "text-orange-strong" },
    { label: "New repair requests", value: s.new_repair_requests ?? 0, href: "/admin/repairs", show: can(staff, "repairs.view", "repairs.manage"), tone: "text-orange-strong" },
    { label: "Active repair jobs", value: s.active_repairs ?? 0, href: "/admin/repairs", show: can(staff, "repairs.view", "repairs.manage", "repairs.work_assigned") },
    { label: "Pending quotations", value: s.pending_quotations ?? 0, href: "/admin/quotations", show: can(staff, "quotations.manage", "sales.manage") },
    { label: "Low-stock items", value: s.low_stock ?? 0, href: "/admin/inventory?low=1", show: can(staff, "inventory.view", "inventory.manage"), tone: s.low_stock ? "text-danger" : undefined },
    { label: "Published products", value: s.published_products ?? 0, href: "/admin/products?status=published", show: can(staff, "products.manage") },
    { label: "Draft products", value: s.draft_products ?? 0, href: "/admin/products?status=draft", show: can(staff, "products.manage") },
    { label: "Categories", value: s.categories ?? 0, href: "/admin/categories", show: can(staff, "categories.manage") },
    { label: "Brands", value: s.brands ?? 0, href: "/admin/r/brands", show: can(staff, "categories.manage") },
    { label: "Completed repairs", value: s.completed_repairs ?? 0, href: "/admin/repairs?status=completed", show: can(staff, "repairs.view", "repairs.manage") },
    { label: "Unread form submissions", value: s.unread_submissions ?? 0, href: "/admin/forms", show: can(staff, "forms.manage") },
    { label: "Published pages", value: s.published_pages ?? 0, href: "/admin/pages", show: can(staff, "cms.manage") },
  ].filter((c) => c.show);

  // Onboarding: computed from real data, never assumed.
  const steps = [
    { done: Boolean(business.phone), label: "Add the shop phone number", href: "/admin/settings" },
    { done: Boolean(business.whatsapp), label: "Add the WhatsApp number", href: "/admin/settings" },
    { done: Boolean(business.address), label: "Confirm the shop address", href: "/admin/settings" },
    { done: business.opening_hours.length > 0, label: "Set opening hours", href: "/admin/settings" },
    { done: Boolean(business.logo_media_id), label: "Upload your logo", href: "/admin/settings" },
    { done: (s.categories ?? 0) > 0, label: "Create product categories", href: "/admin/categories" },
    { done: (s.published_products ?? 0) > 0, label: "Add and publish your first real product", href: "/admin/products/new" },
    { done: (s.published_pages ?? 0) > 0, label: "Design and publish the homepage", href: "/admin/pages" },
  ];
  const showOnboarding = can(staff, "settings.manage") && !site.onboarding_completed && steps.some((x) => !x.done);

  return (
    <AdminPage title={`Welcome, ${staff.name.split(" ")[0]}`} description="Live figures from your database.">
      {showOnboarding && (
        <Panel title="Getting started" className="mb-6">
          <p className="mb-3 text-sm text-muted">{steps.filter((x) => x.done).length} of {steps.length} done. Only real information should be published — anything you leave empty stays hidden on the website.</p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {steps.map((x, i) => (
              <li key={i}>
                <Link href={x.href} className="flex min-h-11 items-center gap-3 rounded-card border border-border px-3 hover:bg-surface-muted">
                  <span className={x.done ? "text-success" : "text-muted"} aria-hidden>{x.done ? "✔" : "○"}</span>
                  <span className={x.done ? "text-muted line-through" : "font-semibold"}>{x.label}</span>
                  <span className="sr-only">{x.done ? "(done)" : "(to do)"}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <ul className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {cards.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className="block rounded-card border border-border bg-surface p-4 hover:border-navy">
              <p className="text-sm text-muted">{c.label}</p>
              <p className={`mt-1 text-3xl font-extrabold ${c.tone ?? "text-navy"}`}>{c.value}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        {enquiries.data && (
          <Panel title="Latest enquiries" actions={<Link href="/admin/enquiries" className="text-sm font-semibold text-orange-strong">All →</Link>}>
            {!enquiries.data.length ? <p className="text-sm text-muted">No enquiries yet.</p> : (
              <ul className="divide-y divide-border text-sm">
                {enquiries.data.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/enquiries/${e.id}`} className="min-w-0 truncate font-semibold hover:underline">{e.reference} · {e.name}</Link>
                    <span className="flex shrink-0 items-center gap-2"><StatusBadge value={e.status} /><span className="hidden text-xs text-muted sm:inline">{formatDateTime(e.created_at)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {repairs.data && (
          <Panel title="Latest repair requests" actions={<Link href="/admin/repairs" className="text-sm font-semibold text-orange-strong">All →</Link>}>
            {!repairs.data.length ? <p className="text-sm text-muted">No repair requests yet.</p> : (
              <ul className="divide-y divide-border text-sm">
                {repairs.data.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/repairs/${r.id}`} className="min-w-0 truncate font-semibold hover:underline">{r.reference} · {r.appliance_type}</Link>
                    <StatusBadge value={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {audit.data && (
          <Panel title="Recent activity">
            {!audit.data.length ? <p className="text-sm text-muted">No activity recorded yet.</p> : (
              <ul className="space-y-1 text-sm">
                {audit.data.map((a) => <li key={a.id} className="flex justify-between gap-3"><span className="font-mono text-xs">{a.action}</span><span className="text-xs text-muted">{formatDateTime(a.created_at)}</span></li>)}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </AdminPage>
  );
}
