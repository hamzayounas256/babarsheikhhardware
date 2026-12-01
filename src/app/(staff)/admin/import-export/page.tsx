import { can, requirePermission } from "@/lib/auth/dal";
import { AdminPage, Panel } from "@/components/admin/page";
import { buttonClass } from "@/components/ui";
import { ImportForm } from "./import-form";

export default async function ImportExportPage() {
  const staff = await requirePermission("products.manage", "data.export");
  const exports = [
    { kind: "products", label: "Products & prices", ok: can(staff, "products.manage", "data.export") },
    { kind: "stock", label: "Stock levels", ok: can(staff, "data.export") && can(staff, "inventory.view", "inventory.manage") },
    { kind: "customers", label: "Customers", ok: can(staff, "data.export") && can(staff, "customers.manage") },
    { kind: "enquiries", label: "Enquiries", ok: can(staff, "data.export") && can(staff, "enquiries.view") },
  ].filter((e) => e.ok);
  return (
    <AdminPage title="Import / export" description="Download your data as spreadsheets (CSV, opens in Excel) or add many products at once.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Export">
          <ul className="space-y-2">{exports.map((e) => <li key={e.kind}><a href={`/admin/export/${e.kind}`} className={buttonClass("outline")}>Download {e.label} (CSV)</a></li>)}</ul>
          <p className="mt-3 text-xs text-muted">Keep exported files private — they may contain customer details or costs.</p>
        </Panel>
        {can(staff, "products.manage") && (
          <Panel title="Import products">
            <p className="mb-2 text-sm text-muted">CSV columns: <code>name, sku</code> (required) and optional <code>slug, price, sale_price, category_path, brand, model_number, description, name_ur</code>. Existing SKUs get their price updated; new products are created as <strong>drafts</strong> so you can add photos and check them before publishing.</p>
            <ImportForm />
          </Panel>
        )}
      </div>
    </AdminPage>
  );
}
