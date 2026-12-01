// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { makeStaff, seedCatalog } from "../db/fixtures";

let db: PGlite;
let c: Awaited<ReturnType<typeof seedCatalog>>;
const staff = {} as Record<string, string>;

const one = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id;
const stock = async (variant: string) =>
  Number((await db.query<Row>("select coalesce(sum(quantity),0) q from public.inventory_balances where variant_id = $1", [variant])).rows[0].q);
const availability = async (variant: string) =>
  (await db.query<Row>("select availability from public.product_variants where id = $1", [variant])).rows[0].availability as string;
const svc = <T>(fn: Parameters<typeof as<T>>[3]) => as(db, "service_role", null, fn, { commit: true });
const asStaff = <T>(role: string, fn: Parameters<typeof as<T>>[3], commit = true) =>
  as(db, "authenticated", staff[role], fn, { commit });

beforeAll(async () => {
  db = await createDatabase();
  c = await seedCatalog(db);
  for (const r of ["owner", "manager", "inventory_manager", "customer_support", "product_editor", "technician"] as const) {
    staff[r] = await makeStaff(db, r);
  }
}, 60_000);
afterAll(async () => db.close());

describe("inventory ledger", () => {
  it("records stock through the ledger and derives public availability (no quantities exposed)", async () => {
    expect(await availability(c.v2s)).toBe("out_of_stock");
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', 10, 'opening')`));
    expect(await stock(c.v2s)).toBe(10);
    expect(await availability(c.v2s)).toBe("in_stock");
    const tx = (await db.query<Row>("select quantity_delta, balance_after, movement_type from public.inventory_transactions where variant_id = $1", [c.v2s])).rows;
    expect(tx).toHaveLength(1);
    expect(Number(tx[0].balance_after)).toBe(10);
  });

  it("flips to low_stock at the reorder threshold and out_of_stock at zero", async () => {
    await asStaff("inventory_manager", (q) => q("update public.inventory_balances set reorder_threshold = 4 where variant_id = $1", [c.v2s]));
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -6, 'adjustment')`));
    expect(await availability(c.v2s)).toBe("low_stock");
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -4, 'adjustment')`));
    expect(await availability(c.v2s)).toBe("out_of_stock");
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', 10, 'adjustment')`));
    expect(await stock(c.v2s)).toBe(10);
  });

  it("can never go negative", async () => {
    const msg = await expectDenied(asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -11, 'adjustment')`)));
    expect(msg).toMatch(/insufficient stock/i);
    expect(await stock(c.v2s)).toBe(10);
  });

  it("a retried request with the same idempotency key applies only once", async () => {
    for (let i = 0; i < 3; i++) {
      await asStaff("inventory_manager", (q) =>
        q(`select public.record_stock_movement('${c.v3s}', 5, 'opening', null, null, 'opening-v3s-retry')`));
    }
    expect(await stock(c.v3s)).toBe(5);
    const n = (await db.query<Row>("select count(*)::int n from public.inventory_transactions where idempotency_key = 'opening-v3s-retry'")).rows[0].n;
    expect(n).toBe(1);
  });

  it("many sequential withdrawals stop exactly at zero (never oversell)", async () => {
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v3b}', 10, 'opening')`));
    let ok = 0, denied = 0;
    for (let i = 0; i < 5; i++) {
      try {
        await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v3b}', -3, 'adjustment')`));
        ok++;
      } catch { denied++; }
    }
    expect({ ok, denied }).toEqual({ ok: 3, denied: 2 });
    expect(await stock(c.v3b)).toBe(1);
  });

  it("movement direction must match its type (damage cannot add stock)", async () => {
    const msg = await expectDenied(asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', 3, 'damage')`)));
    expect(msg).toMatch(/does not match/i);
    // sales/purchases cannot be fabricated manually
    await expectDenied(asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -1, 'sale')`)));
  });

  it("the ledger is immutable and balances cannot be edited directly by any client", async () => {
    await expectDenied(db.query<Row>("update public.inventory_transactions set quantity_delta = 999"));
    await expectDenied(db.query<Row>("delete from public.inventory_transactions"));
    for (const sql of [
      "update public.inventory_balances set quantity = 9999",
      "insert into public.inventory_transactions (variant_id, location_id, quantity_delta, balance_after, movement_type) values (gen_random_uuid(), gen_random_uuid(), 1, 1, 'adjustment')",
      "delete from public.inventory_balances",
    ]) {
      const msg = await expectDenied(asStaff("owner", (q) => q(sql), false));
      expect(msg, sql).toMatch(/permission denied/i);
    }
  });

  it("reservations hold stock back from sale and release restores it", async () => {
    const before = await stock(c.v2s);
    const resId = (await asStaff("inventory_manager", async (q) => (await q(`select public.reserve_stock('${c.v2s}', 4) as id`)).rows[0].id)) as string;
    // 10 on hand, 4 reserved: only 6 can leave
    const msg = await expectDenied(asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -7, 'adjustment')`)));
    expect(msg).toMatch(/unreserved/i);
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', -6, 'adjustment')`));
    await asStaff("inventory_manager", (q) => q(`select public.release_reservation('${resId}')`));
    await asStaff("inventory_manager", (q) => q(`select public.release_reservation('${resId}')`)); // idempotent
    await asStaff("inventory_manager", (q) => q(`select public.record_stock_movement('${c.v2s}', 6, 'adjustment')`));
    expect(await stock(c.v2s)).toBe(before);
    await expectDenied(asStaff("inventory_manager", (q) => q(`select public.reserve_stock('${c.v2s}', 9999)`)));
  });
});

describe("suppliers and purchases", () => {
  let supplier: string, purchase: string, screw: string, screwVar: string;

  beforeAll(async () => {
    supplier = await one("insert into public.suppliers (name) values ('Lahore Fasteners') returning id");
    screw = await one("insert into public.products (slug,name,status) values ('m6-screw','M6 Screw','draft') returning id");
    screwVar = await one("insert into public.product_variants (product_id, sku, retail_price, selling_unit_id) values ($1,'M6-S',2,$2) returning id", [screw, c.unitPiece]);
    await db.query<Row>("insert into public.unit_conversions (product_id, from_unit_id, to_unit_id, factor) values ($1,$2,$3,100)", [screw, c.unitBox, c.unitPiece]);
  });

  it("receiving a purchase of boxes adds converted pieces exactly once", async () => {
    purchase = await asStaff("manager", async (q) => (await q("insert into public.purchases (supplier_id, supplier_invoice_no) values ($1,'S-77') returning id", [supplier])).rows[0].id);
    await asStaff("manager", (q) => q("insert into public.purchase_items (purchase_id, variant_id, quantity, unit_id, unit_cost) values ($1,$2,3,$3,150.50)", [purchase, screwVar, c.unitBox]));
    const total = (await db.query<Row>("select total from public.purchases where id = $1", [purchase])).rows[0].total;
    expect(Number(total)).toBe(451.5);
    expect((await db.query<Row>("select reference from public.purchases where id = $1", [purchase])).rows[0].reference).toMatch(/^PUR-\d{4}-\d{6}$/);

    await asStaff("manager", (q) => q("select public.receive_purchase($1)", [purchase]));
    await asStaff("manager", (q) => q("select public.receive_purchase($1)", [purchase]));   // retry
    expect(await stock(screwVar)).toBe(300);
    expect((await db.query<Row>("select count(*)::int n from public.inventory_transactions where variant_id = $1", [screwVar])).rows[0].n).toBe(1);
    const sp = (await db.query<Row>("select last_cost from public.supplier_products where supplier_id = $1 and variant_id = $2", [supplier, screwVar])).rows[0];
    expect(Number(sp.last_cost)).toBe(150.5);
  });

  it("a received purchase can no longer be edited", async () => {
    await expectDenied(db.query<Row>("insert into public.purchase_items (purchase_id, variant_id, quantity, unit_cost) values ($1,$2,1,1)", [purchase, screwVar]));
  });

  it("an empty purchase cannot be received, and product editors cannot receive purchases", async () => {
    const empty = await one("insert into public.purchases (supplier_id) values ($1) returning id", [supplier]);
    expect(await expectDenied(asStaff("manager", (q) => q("select public.receive_purchase($1)", [empty]), false))).toMatch(/at least one item/i);
    expect(await expectDenied(asStaff("product_editor", (q) => q("select public.receive_purchase($1)", [empty]), false))).toMatch(/not permitted/i);
    expect(await asStaff("customer_support", async (q) => (await q("select * from public.suppliers")).rows, false)).toHaveLength(0);
  });
});

describe("enquiries: the server never trusts the browser", () => {
  const payload = (items: unknown[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ type: "product", name: "Bilal", phone: "0300-1234567", client_token: "tok-" + Math.random().toString(36).slice(2, 12) + "xxxxxxxx",
      locale: "en", items, ...extra });
  const create = (json: string) => svc(async (q) => (await q("select public.create_enquiry($1::jsonb) as r", [json])).rows[0].r as Record<string, unknown>);

  it("stores the enquiry with prices/SKU/name read from the database, ignoring browser-supplied ones", async () => {
    const r = await create(payload([{ variant_id: c.v3s, quantity: 2, unit_price: 1, price: 1, sku: "HACKED", product_name: "HACKED" }]));
    expect(r.reference).toMatch(/^ENQ-\d{4}-\d{6}$/);
    const item = (await db.query<Row>("select * from public.enquiry_items where enquiry_id = $1", [r.id])).rows[0];
    expect(item.sku).toBe("DH-3-SIL");
    expect(item.product_name).toBe("Stainless Steel Door Hinge");
    expect(Number(item.quoted_unit_price)).toBe(180);
    expect(item.variant_label).toMatch(/3 inch.*Silver/);
    expect(Number(item.quantity)).toBe(2);
  });

  it("uses the discounted price when one is configured and no price for request-quote products", async () => {
    await db.query<Row>("update public.product_variants set discount_price = 150 where id = $1", [c.v3s]);
    const r = await create(payload([{ variant_id: c.v3s, quantity: 1 }]));
    expect(Number((await db.query<Row>("select quoted_unit_price p from public.enquiry_items where enquiry_id = $1", [r.id])).rows[0].p)).toBe(150);
    await db.query<Row>("update public.product_variants set discount_price = null where id = $1", [c.v3s]);

    const qp = await one("insert into public.products (slug,name,price_mode,status) values ('quote-only','Quote Only','request_quote','draft') returning id");
    const qv = await one("insert into public.product_variants (product_id, sku) values ($1,'QO-1') returning id", [qp]);
    await db.query<Row>("update public.products set status = 'published' where id = $1", [qp]);
    const r2 = await create(payload([{ variant_id: qv, quantity: 1 }]));
    expect((await db.query<Row>("select quoted_unit_price p from public.enquiry_items where enquiry_id = $1", [r2.id])).rows[0].p).toBeNull();
  });

  it("a double submission (same client token) returns the same enquiry, no duplicate", async () => {
    const json = payload([{ variant_id: c.v2s, quantity: 1 }]);
    const a = await create(json), b = await create(json);
    expect(b.duplicate).toBe(true);
    expect(b.reference).toBe(a.reference);
    expect((await db.query<Row>("select count(*)::int n from public.enquiries where id = $1", [a.id])).rows[0].n).toBe(1);
  });

  it("rejects unpublished, archived and unknown products", async () => {
    const draft = await one("insert into public.products (slug,name,status) values ('hidden-d','Hidden','draft') returning id");
    const dv = await one("insert into public.product_variants (product_id, sku, retail_price) values ($1,'HID-1',5) returning id", [draft]);
    await expectDenied(create(payload([{ variant_id: dv, quantity: 1 }])));
    await db.query<Row>("update public.product_variants set archived_at = now() where id = $1", [c.v3b]);
    await expectDenied(create(payload([{ variant_id: c.v3b, quantity: 1 }])));
    await db.query<Row>("update public.product_variants set archived_at = null, is_active = true where id = $1", [c.v3b]);
    await db.query<Row>("select public.refresh_variant_signature($1)", [c.v3b]);
    await expectDenied(create(payload([{ variant_id: "00000000-0000-0000-0000-000000000000", quantity: 1 }])));
  });

  it("rejects bad quantities, bad phones, bad types and empty product enquiries", async () => {
    for (const bad of [0, -3, 100001, null, "abc"]) {
      await expectDenied(create(payload([{ variant_id: c.v2s, quantity: bad }])));
    }
    await expectDenied(create(payload([{ variant_id: c.v2s, quantity: 1 }], { phone: "123" })));
    await expectDenied(create(payload([{ variant_id: c.v2s, quantity: 1 }], { type: "hack" })));
    await expectDenied(create(payload([{ variant_id: c.v2s, quantity: 1 }], { email: "not-an-email" })));
    await expectDenied(create(payload([])));
  });

  it("does not reserve or deduct stock merely because an enquiry exists", async () => {
    const before = await stock(c.v3s);
    await create(payload([{ variant_id: c.v3s, quantity: 3 }]));
    expect(await stock(c.v3s)).toBe(before);
    expect((await db.query<Row>("select count(*)::int n from public.stock_reservations where status = 'active'")).rows[0].n).toBe(0);
  });

  it("general / spare-part enquiries need no items, and links one customer per phone number", async () => {
    const a = await create(payload([], { type: "spare_part", appliance: { type: "Gas stove", brand: "Sunrise", model: "SR-2" } }));
    const b = await create(payload([], { type: "general", phone: "+92 300 1234567" }));
    expect(a.id).not.toBe(b.id);
    const cust = (await db.query<Row>("select count(*)::int n from public.customers where phone_normalized = '923001234567'")).rows[0].n;
    expect(cust).toBe(1);
  });

  it("is callable only by the server, not by visitors or signed-in staff", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      const msg = await expectDenied(as(db, role, staff.owner, (q) => q("select public.create_enquiry($1::jsonb)", [payload([])])));
      expect(msg).toMatch(/permission denied|restricted/i);
    }
  });
});

describe("quotations, invoices and payments", () => {
  let enquiry: string, quote: string, invoice: string, customer: string;

  beforeAll(async () => {
    customer = await one("insert into public.customers (name, phone) values ('Sana','03111111111') returning id");
    enquiry = await one("insert into public.enquiries (type,name,phone,customer_id) values ('product','Sana','03111111111',$1) returning id", [customer]);
  });

  it("builds a quotation with exact decimal totals and records history", async () => {
    quote = await asStaff("customer_support", async (q) => (await q("insert into public.quotations (enquiry_id, customer_id, discount_amount) values ($1,$2,0) returning id", [enquiry, customer])).rows[0].id);
    await asStaff("customer_support", (q) => q("insert into public.quotation_items (quotation_id, variant_id, description, quantity, unit_price) values ($1,$2,'Hinge 3in',3,0.10),($1,$2,'Hinge 3in b',3,0.20)", [quote, c.v3s]));
    const row = (await db.query<Row>("select subtotal, total from public.quotations where id = $1", [quote])).rows[0];
    expect(Number(row.subtotal)).toBe(0.9);          // 0.3 + 0.6 with no floating point drift
    expect(Number(row.total)).toBe(0.9);
    await asStaff("customer_support", (q) => q("update public.quotations set discount_amount = 0.4 where id = $1", [quote]));
    expect(Number((await db.query<Row>("select total from public.quotations where id = $1", [quote])).rows[0].total)).toBe(0.5);
  });

  it("enforces valid status transitions and freezes items once sent", async () => {
    expect(await expectDenied(asStaff("customer_support", (q) => q("update public.quotations set status = 'accepted' where id = $1", [quote]), false))).toMatch(/cannot move/i);
    await asStaff("customer_support", (q) => q("update public.quotations set status = 'sent' where id = $1", [quote]));
    expect(await expectDenied(db.query<Row>("insert into public.quotation_items (quotation_id, description, quantity, unit_price) values ($1,'late',1,1)", [quote]))).toMatch(/draft/i);
    await asStaff("customer_support", (q) => q("update public.quotations set status = 'accepted' where id = $1", [quote]));
    const hist = (await db.query<Row>("select to_status from public.quotation_status_history where quotation_id = $1 order by id", [quote])).rows.map((r) => r.to_status);
    expect(hist).toEqual(["draft", "sent", "accepted"]);
  });

  it("support staff cannot issue invoices; sales roles can, and stock is deducted atomically", async () => {
    invoice = await asStaff("manager", async (q) => (await q("insert into public.invoices (quotation_id, customer_id) values ($1,$2) returning id", [quote, customer])).rows[0].id);
    await asStaff("manager", (q) => q("insert into public.invoice_items (invoice_id, variant_id, description, quantity, unit_price) values ($1,$2,'Hinge 3in',2,180.00)", [invoice, c.v3s]));
    expect(await expectDenied(asStaff("customer_support", (q) => q("select public.issue_invoice($1)", [invoice]), false))).toMatch(/not permitted/i);

    const before = await stock(c.v3s);
    const num = await asStaff("manager", async (q) => (await q("select public.issue_invoice($1) as n", [invoice])).rows[0].n as string);
    expect(num).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(await stock(c.v3s)).toBe(before - 2);
    // idempotent: issuing again deducts nothing more
    await asStaff("manager", (q) => q("select public.issue_invoice($1)", [invoice]));
    expect(await stock(c.v3s)).toBe(before - 2);
    const inv = (await db.query<Row>("select status, total, is_tax_invoice from public.invoices where id = $1", [invoice])).rows[0];
    expect(inv.status).toBe("issued");
    expect(Number(inv.total)).toBe(360);
    expect(inv.is_tax_invoice).toBe(false);
  });

  it("an issued invoice is frozen: items cannot change and prices are preserved even if the catalog changes", async () => {
    await expectDenied(db.query<Row>("update public.invoice_items set unit_price = 1 where invoice_id = $1", [invoice]));
    await expectDenied(db.query<Row>("insert into public.invoice_items (invoice_id, description, quantity, unit_price) values ($1,'x',1,1)", [invoice]));
    await db.query<Row>("update public.product_variants set retail_price = 9999 where id = $1", [c.v3s]);
    expect(Number((await db.query<Row>("select unit_price from public.invoice_items where invoice_id = $1", [invoice])).rows[0].unit_price)).toBe(180);
    await db.query<Row>("update public.product_variants set retail_price = 180 where id = $1", [c.v3s]);
  });

  it("insufficient stock fails the whole issue and leaves the invoice a clean draft", async () => {
    const inv2 = await one("insert into public.invoices (customer_id) values ($1) returning id", [customer]);
    await db.query<Row>("insert into public.invoice_items (invoice_id, variant_id, description, quantity, unit_price) values ($1,$2,'ok',1,10),($1,$3,'too many',999,10)", [inv2, c.v2s, c.v3s]);
    const v2before = await stock(c.v2s);
    await expectDenied(asStaff("manager", (q) => q("select public.issue_invoice($1)", [inv2]), false));
    const row = (await db.query<Row>("select status, number from public.invoices where id = $1", [inv2])).rows[0];
    expect(row).toEqual({ status: "draft", number: null });
    expect(await stock(c.v2s)).toBe(v2before);      // the first item was NOT deducted
  });

  it("records offline payments, flags partial/paid, and rejects overpayment", async () => {
    await asStaff("manager", (q) => q("insert into public.payments (invoice_id, amount, method) values ($1,100,'cash')", [invoice]));
    let row = (await db.query<Row>("select status, amount_paid from public.invoices where id = $1", [invoice])).rows[0];
    expect(row.status).toBe("partially_paid");
    expect(Number(row.amount_paid)).toBe(100);
    expect(await expectDenied(asStaff("manager", (q) => q("insert into public.payments (invoice_id, amount, method) values ($1,300,'cash')", [invoice]), false))).toMatch(/exceeds/i);
    await asStaff("manager", (q) => q("insert into public.payments (invoice_id, amount, method, reference) values ($1,260,'bank_transfer','TRX-1')", [invoice]));
    row = (await db.query<Row>("select status, amount_paid from public.invoices where id = $1", [invoice])).rows[0];
    expect(row.status).toBe("paid");
    expect(Number(row.amount_paid)).toBe(360);
  });

  it("payments are an immutable ledger, and cannot be recorded against drafts", async () => {
    await expectDenied(db.query<Row>("update public.payments set amount = 1"));
    await expectDenied(db.query<Row>("delete from public.payments"));
    const draft = await one("insert into public.invoices default values returning id");
    await expectDenied(db.query<Row>("insert into public.payments (invoice_id, amount, method) values ($1,5,'cash')", [draft]));
    await expectDenied(asStaff("customer_support", (q) => q("insert into public.payments (invoice_id, amount, method) values ($1,5,'cash')", [invoice]), false));
  });
});
