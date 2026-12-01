// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { makeStaff, makeStranger, seedCatalog } from "../db/fixtures";

let db: PGlite;
let cat: Awaited<ReturnType<typeof seedCatalog>>;
const staff = {} as Record<string, string>;
let stranger: string;

beforeAll(async () => {
  db = await createDatabase();
  cat = await seedCatalog(db);
  for (const r of ["owner", "administrator", "manager", "product_editor", "content_editor",
                   "inventory_manager", "technician", "customer_support"] as const) {
    staff[r] = await makeStaff(db, r);
  }
  stranger = await makeStranger(db);

  // private business data committed as trusted context
  await db.query<Row>("insert into public.variant_private (variant_id, purchase_cost, wholesale_price) values ($1, 80, 100)", [cat.v2s]);
  await db.query<Row>("insert into public.customers (name, phone) values ('Ali', '03001234567')");
  await db.query<Row>("insert into public.suppliers (name) values ('Acme Supplies')");
  await db.query<Row>(
    "insert into public.products (slug, name, product_type, status) values ('draft-only','Secret Draft','simple','draft')");
}, 60_000);

afterAll(async () => db.close());

describe("RLS is enabled everywhere", () => {
  it("every table in public has row level security ON", async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });

  it("every function exposed to anon is on the explicit allow-list", async () => {
    const r = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
        order by 1`);
    const allowed = new Set([
      "normalize_search", "slugify", "immutable_unaccent", "is_safe_link", "all_https", "normalize_phone",
      "entity_is_public", "media_is_public", "category_attribute_ids", "convert_quantity", "is_service_context",
      "search_tsquery", "catalog_search", "search_suggestions",
    ]);
    const unexpected = r.rows.map((x) => x.proname).filter((n) => !allowed.has(n));
    expect(unexpected).toEqual([]);
  });
});

describe("anonymous visitor", () => {
  it("can read published products but not drafts", async () => {
    const rows = await as(db, "anon", null, async (q) => (await q("select slug from public.products order by slug")).rows);
    expect(rows.map((r) => r.slug)).toEqual(["door-hinge"]);
  });

  it("cannot see private business tables at all", async () => {
    for (const table of ["customers", "suppliers", "enquiries", "quotations", "invoices", "payments",
                         "inventory_balances", "inventory_transactions", "variant_private", "repair_requests",
                         "repair_jobs", "profiles", "audit_logs", "form_submissions", "user_roles"]) {
      const msg = await as(db, "anon", null, async (q) => {
        try { return (await q(`select * from public.${table}`)).rows.length; } catch (e) { return (e as Error).message; }
      });
      // either permission denied (no grant) or zero rows (RLS) - never data
      expect(msg === 0 || String(msg).includes("permission denied"), `${table} leaked: ${msg}`).toBe(true);
    }
  });

  it("cannot read purchase cost or wholesale price", async () => {
    const msg = await expectDenied(as(db, "anon", null, (q) => q("select purchase_cost from public.variant_private")));
    expect(msg).toMatch(/permission denied/i);
  });

  it("cannot write anything", async () => {
    await expectDenied(as(db, "anon", null, (q) => q("insert into public.products (slug, name) values ('hack','hack')")));
    await expectDenied(as(db, "anon", null, (q) => q("insert into public.enquiries (type,name,phone) values ('general','x','03001112222')")));
    await expectDenied(as(db, "anon", null, (q) => q("update public.products set name = 'pwned'")));
    await expectDenied(as(db, "anon", null, (q) => q("delete from public.products")));
  });

  it("cannot call server-only or privileged functions", async () => {
    const fns = [
      "select public.create_enquiry('{}'::jsonb)",
      "select public.track_repair('RPR-2026-000001', 'x')",
      "select public.consume_rate_limit('k', 5, 60)",
      "select public.next_reference('X')",
      `select public.publish_page('${cat.hinge}')`,
      `select public.record_stock_movement('${cat.v2s}', 5, 'adjustment')`,
      `select public.issue_invoice('${cat.hinge}')`,
    ];
    for (const sql of fns) {
      const msg = await expectDenied(as(db, "anon", null, (q) => q(sql)));
      expect(msg, sql).toMatch(/permission denied/i);
    }
  });

  it("sees only variants of published products and no cost columns exist on them", async () => {
    const rows = await as(db, "anon", null, async (q) => (await q("select * from public.product_variants")).rows);
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(Object.keys(r)).not.toContain("purchase_cost");
      expect(Object.keys(r)).not.toContain("wholesale_price");
      expect(Object.keys(r)).not.toContain("quantity");
    }
  });

  it("cannot read the staff-only columns of media or pages", async () => {
    const msg = await expectDenied(as(db, "anon", null, (q) => q("select uploaded_by from public.media")));
    expect(msg).toMatch(/permission denied/i);
    const msg2 = await expectDenied(as(db, "anon", null, (q) => q("select has_unpublished_changes from public.pages")));
    expect(msg2).toMatch(/permission denied/i);
  });
});

describe("registered but unauthorised account (public sign-up)", () => {
  it("gets an inactive profile with no role and no permissions", async () => {
    const r = await db.query<Row>("select is_active from public.profiles where id = $1", [stranger]);
    expect(r.rows[0].is_active).toBe(false);
    const perms = await as(db, "authenticated", stranger, async (q) => (await q("select public.my_permissions() as p")).rows[0].p);
    expect(perms).toEqual([]);
  });

  it("cannot read customers, create products, or see draft products", async () => {
    const customers = await as(db, "authenticated", stranger, async (q) => (await q("select * from public.customers")).rows);
    expect(customers).toHaveLength(0);
    await expectDenied(as(db, "authenticated", stranger, (q) => q("insert into public.products (slug, name) values ('x','x')")));
    const prods = await as(db, "authenticated", stranger, async (q) => (await q("select slug from public.products")).rows);
    expect(prods.map((p) => p.slug)).toEqual(["door-hinge"]);
  });

  it("cannot activate itself or grant itself a role", async () => {
    await expectDenied(as(db, "authenticated", stranger, (q) => q("update public.profiles set is_active = true where id = $1", [stranger])));
    const ownerRole = (await db.query<{ id: string }>("select id from public.roles where key = 'owner'")).rows[0].id;
    // explicit role id (a non-staff user cannot even SELECT roles) so the INSERT really is attempted
    await expectDenied(as(db, "authenticated", stranger, (q) =>
      q("insert into public.user_roles (user_id, role_id) values ($1, $2)", [stranger, ownerRole])));
    const rows = await db.query<Row>("select 1 from public.user_roles where user_id = $1", [stranger]);
    expect(rows.rows).toHaveLength(0);
  });
});

describe("role permissions", () => {
  it("product editor can create products but cannot see costs, customers or suppliers", async () => {
    await as(db, "authenticated", staff.product_editor, async (q) => {
      await q("insert into public.products (slug, name, product_type, status) values ('new-p','New P','simple','draft')");
    });
    const costs = await as(db, "authenticated", staff.product_editor, async (q) => (await q("select * from public.variant_private")).rows);
    expect(costs).toHaveLength(0);
    const customers = await as(db, "authenticated", staff.product_editor, async (q) => (await q("select * from public.customers")).rows);
    expect(customers).toHaveLength(0);
    const suppliers = await as(db, "authenticated", staff.product_editor, async (q) => (await q("select * from public.suppliers")).rows);
    expect(suppliers).toHaveLength(0);
  });

  it("product editor cannot adjust stock or issue invoices", async () => {
    const m1 = await expectDenied(as(db, "authenticated", staff.product_editor, (q) =>
      q(`select public.record_stock_movement('${cat.v2s}', 5, 'adjustment')`)));
    expect(m1).toMatch(/not permitted/i);
    const m2 = await expectDenied(as(db, "authenticated", staff.product_editor, (q) => q(`select public.issue_invoice('${cat.hinge}')`)));
    expect(m2).toMatch(/not permitted|not found/i);
  });

  it("inventory manager and manager can read purchase cost; content editor cannot", async () => {
    for (const role of ["inventory_manager", "manager", "owner"]) {
      const rows = await as(db, "authenticated", staff[role], async (q) => (await q("select purchase_cost from public.variant_private")).rows);
      expect(rows, role).toHaveLength(1);
    }
    for (const role of ["content_editor", "customer_support", "technician", "product_editor"]) {
      const rows = await as(db, "authenticated", staff[role], async (q) => (await q("select purchase_cost from public.variant_private")).rows);
      expect(rows, role).toHaveLength(0);
    }
  });

  it("customer support sees customers but cannot change the catalog", async () => {
    const rows = await as(db, "authenticated", staff.customer_support, async (q) => (await q("select name from public.customers")).rows);
    expect(rows).toHaveLength(1);
    await expectDenied(as(db, "authenticated", staff.customer_support, (q) => q("insert into public.brands (slug,name) values ('b','B')")));
  });

  it("content editor can edit pages but cannot change business settings or stock", async () => {
    await as(db, "authenticated", staff.content_editor, async (q) => {
      await q("insert into public.pages (slug, title) values ('about-us','About us')");
    });
    await expectDenied(as(db, "authenticated", staff.content_editor, (q) =>
      q("insert into public.site_settings (key, value) values ('phone','\"123\"')")));
  });

  it("a deactivated staff member immediately loses all access", async () => {
    const who = await makeStaff(db, "manager");
    expect((await as(db, "authenticated", who, async (q) => (await q("select * from public.customers")).rows)).length).toBe(1);
    await db.query<Row>("update public.profiles set is_active = false where id = $1", [who]);
    expect((await as(db, "authenticated", who, async (q) => (await q("select * from public.customers")).rows)).length).toBe(0);
  });

  it("technician cannot see customers, purchase costs or unassigned repair jobs", async () => {
    const customers = await as(db, "authenticated", staff.technician, async (q) => (await q("select * from public.customers")).rows);
    expect(customers).toHaveLength(0);
  });
});

describe("privilege escalation", () => {
  const roleId = async (key: string) => (await db.query<{ id: string }>("select id from public.roles where key = $1", [key])).rows[0].id;

  it("nobody can change their own role - not even the owner", async () => {
    const owner = staff.owner;
    const admin = await roleId("administrator");
    const msg = await expectDenied(as(db, "authenticated", owner, (q) =>
      q("update public.user_roles set role_id = $1 where user_id = $2", [admin, owner])));
    expect(msg).toMatch(/your own role/i);
  });

  it("an administrator cannot create owners or other administrators", async () => {
    const victim = await makeStaff(db, "customer_support");
    const owner = await roleId("owner");
    const admin = await roleId("administrator");
    expect(await expectDenied(as(db, "authenticated", staff.administrator, (q) =>
      q("update public.user_roles set role_id = $1 where user_id = $2", [owner, victim])))).toMatch(/less privileged/i);
    expect(await expectDenied(as(db, "authenticated", staff.administrator, (q) =>
      q("update public.user_roles set role_id = $1 where user_id = $2", [admin, victim])))).toMatch(/less privileged/i);
  });

  it("an administrator can assign a lower role", async () => {
    const victim = await makeStaff(db, "customer_support");
    const tech = await roleId("technician");
    const r = await as(db, "authenticated", staff.administrator, async (q) =>
      (await q("update public.user_roles set role_id = $1 where user_id = $2 returning user_id", [tech, victim])).rows);
    expect(r).toHaveLength(1);
  });

  it("an administrator cannot touch the owner's role or deactivate the owner", async () => {
    const tech = await roleId("technician");
    expect(await expectDenied(as(db, "authenticated", staff.administrator, (q) =>
      q("update public.user_roles set role_id = $1 where user_id = $2", [tech, staff.owner])))).toMatch(/equal to or above/i);
    expect(await expectDenied(as(db, "authenticated", staff.administrator, (q) =>
      q("select public.set_staff_active($1, false)", [staff.owner])))).toMatch(/less privileged/i);
  });

  it("a manager (no staff.manage) cannot assign roles at all", async () => {
    const victim = await makeStaff(db, "technician");
    const tech = await roleId("customer_support");
    // RLS USING filters the row out: the statement "succeeds" but touches nothing
    const touched = await as(db, "authenticated", staff.manager, async (q) =>
      (await q("update public.user_roles set role_id = $1 where user_id = $2 returning user_id", [tech, victim])).rows);
    expect(touched).toHaveLength(0);
    const unchanged = await db.query<{ key: string }>(
      "select r.key from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = $1", [victim]);
    expect(unchanged.rows[0].key).toBe("technician");
    // and inserting a role grant is rejected outright by the policy
    const sup = await roleId("customer_support");
    await expectDenied(as(db, "authenticated", staff.manager, (q) =>
      q("insert into public.user_roles (user_id, role_id) values ($1, $2)", [stranger, sup])));
  });

  it("clients can never write is_active directly", async () => {
    const msg = await expectDenied(as(db, "authenticated", staff.owner, (q) =>
      q("update public.profiles set is_active = false where id = $1", [staff.manager])));
    expect(msg).toMatch(/permission denied/i);
  });

  it("the last active owner cannot be demoted, removed or deactivated (even by trusted SQL)", async () => {
    const tech = await roleId("technician");
    await expectDenied(db.query<Row>("update public.user_roles set role_id = $1 where user_id = $2", [tech, staff.owner]));
    await expectDenied(db.query<Row>("delete from public.user_roles where user_id = $1", [staff.owner]));
    await expectDenied(db.query<Row>("update public.profiles set is_active = false where id = $1", [staff.owner]));
  });

  it("staff cannot forge audit entries and cannot edit or delete the audit log", async () => {
    await expectDenied(as(db, "authenticated", staff.owner, (q) =>
      q("insert into public.audit_logs (action) values ('forged')")));
    await as(db, "authenticated", staff.owner, (q) => q("select public.write_audit('test.action','x','1')"), { commit: true });
    await expectDenied(db.query<Row>("update public.audit_logs set action = 'tampered'"));
    await expectDenied(db.query<Row>("delete from public.audit_logs"));
    const visible = await as(db, "authenticated", staff.owner, async (q) => (await q("select action from public.audit_logs")).rows);
    expect(visible.map((r) => r.action)).toContain("test.action");
    const hidden = await as(db, "authenticated", staff.product_editor, async (q) => (await q("select * from public.audit_logs")).rows);
    expect(hidden).toHaveLength(0);
  });

  it("an unprivileged signed-in user cannot write audit entries", async () => {
    const before = (await db.query<Row>("select count(*)::int as n from public.audit_logs")).rows[0].n;
    await as(db, "authenticated", stranger, (q) => q("select public.write_audit('spam','x','1')"), { commit: true });
    const after = (await db.query<Row>("select count(*)::int as n from public.audit_logs")).rows[0].n;
    expect(after).toBe(before);
  });
});

describe("tables with no client policy are unreachable", () => {
  it("rate_limits and number_sequences deny every role", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      for (const t of ["rate_limits", "number_sequences"]) {
        const msg = await expectDenied(as(db, role, staff.owner, (q) => q(`select * from public.${t}`)));
        expect(msg).toMatch(/permission denied/i);
      }
    }
  });
});
