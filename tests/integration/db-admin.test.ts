// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { makeStaff, seedCatalog } from "../db/fixtures";

let db: PGlite;
let c: Awaited<ReturnType<typeof seedCatalog>>;
const staff = {} as Record<string, string>;
const asStaff = <T,>(role: string, fn: Parameters<typeof as<T>>[3], commit = true) => as(db, "authenticated", staff[role], fn, { commit });

beforeAll(async () => {
  db = await createDatabase();
  c = await seedCatalog(db);
  for (const r of ["owner", "product_editor", "content_editor", "manager"] as const) staff[r] = await makeStaff(db, r);
}, 60_000);
afterAll(async () => db.close());

describe("save_variant", () => {
  it("creates a variant with its combination atomically and sets the single default", async () => {
    const id = await asStaff("product_editor", async (q) => (await q("select public.save_variant($1::jsonb) as id", [JSON.stringify({
      product_id: c.hinge, sku: "DH-2-BLK", retail_price: "150", is_default: true,
      attributes: [{ attribute_id: c.size, option_id: c.s2 }, { attribute_id: c.finish, option_id: c.black }],
    })])).rows[0].id as string);
    const defaults = await db.query<Row>("select id from public.product_variants where product_id = $1 and is_default", [c.hinge]);
    expect(defaults.rows.map((r) => r.id)).toEqual([id]);
    const sig = await db.query<Row>("select variant_signature from public.product_variants where id = $1", [id]);
    expect(sig.rows[0].variant_signature).toBeTruthy();
  });

  it("rejects a duplicate combination with nothing left behind", async () => {
    const before = (await db.query<Row>("select count(*)::int n from public.product_variants")).rows[0].n;
    await expectDenied(asStaff("product_editor", (q) => q("select public.save_variant($1::jsonb)", [JSON.stringify({
      product_id: c.hinge, sku: "DH-DUP", retail_price: "1",
      attributes: [{ attribute_id: c.size, option_id: c.s3 }, { attribute_id: c.finish, option_id: c.silver }],
    })])));
    expect((await db.query<Row>("select count(*)::int n from public.product_variants")).rows[0].n).toBe(before);
  });

  it("only writes purchase cost for staff who may see costs", async () => {
    await asStaff("product_editor", (q) => q("select public.save_variant($1::jsonb)", [JSON.stringify({
      id: c.v2s, product_id: c.hinge, sku: "DH-2-SIL", retail_price: "120", purchase_cost: "999",
      attributes: [{ attribute_id: c.size, option_id: c.s2 }, { attribute_id: c.finish, option_id: c.silver }],
    })]));
    expect((await db.query<Row>("select * from public.variant_private where variant_id = $1", [c.v2s])).rows).toHaveLength(0);
    await asStaff("manager", (q) => q("select public.save_variant($1::jsonb)", [JSON.stringify({
      id: c.v2s, product_id: c.hinge, sku: "DH-2-SIL", retail_price: "120", purchase_cost: "80",
      attributes: [{ attribute_id: c.size, option_id: c.s2 }, { attribute_id: c.finish, option_id: c.silver }],
    })]));
    expect(Number((await db.query<Row>("select purchase_cost from public.variant_private where variant_id = $1", [c.v2s])).rows[0].purchase_cost)).toBe(80);
  });

  it("is denied to staff without products.manage", async () => {
    const msg = await expectDenied(asStaff("content_editor", (q) => q("select public.save_variant($1::jsonb)", [JSON.stringify({ product_id: c.hinge, sku: "X-1" })]), false));
    expect(msg).toMatch(/not permitted/i);
  });
});

describe("duplicate_product", () => {
  it("copies a product as an unpublished draft with variants and categories", async () => {
    const id = await asStaff("product_editor", async (q) => (await q("select public.duplicate_product($1) as id", [c.hinge])).rows[0].id as string);
    const p = (await db.query<Row>("select status, name, slug from public.products where id = $1", [id])).rows[0];
    expect(p.status).toBe("draft");
    expect(p.name).toMatch(/\(copy\)$/);
    expect((await db.query<Row>("select count(*)::int n from public.product_variants where product_id = $1", [id])).rows[0].n).toBeGreaterThanOrEqual(3);
    expect((await db.query<Row>("select count(*)::int n from public.product_categories where product_id = $1", [id])).rows[0].n).toBe(1);
    const visible = await as(db, "anon", null, async (q) => (await q("select id from public.products where id = $1", [id])).rows);
    expect(visible).toHaveLength(0);
  });
});

describe("dashboard_stats", () => {
  it("counts only what the caller is allowed to see", async () => {
    await db.query("insert into public.enquiries (type, name, phone) values ('general','A','03001234567')");
    const owner = await asStaff("owner", async (q) => (await q("select public.dashboard_stats() as s")).rows[0].s, false);
    const editor = await asStaff("content_editor", async (q) => (await q("select public.dashboard_stats() as s")).rows[0].s, false);
    expect(owner.new_enquiries).toBe(1);
    expect(editor.new_enquiries).toBe(0);
    expect(owner.published_products).toBeGreaterThanOrEqual(1);
  });
  it("is not available to anonymous visitors", async () => {
    await expectDenied(as(db, "anon", null, (q) => q("select public.dashboard_stats()")));
  });
});

describe("reorder_rows and media_usage", () => {
  it("reorders whitelisted tables and rejects others", async () => {
    const ids = (await db.query<Row>("select id from public.attribute_options where attribute_id = $1 order by value", [c.size])).rows.map((r) => r.id);
    await asStaff("owner", (q) => q("select public.reorder_rows('attribute_options', $1::uuid[])", [[...ids].reverse()]));
    const after = (await db.query<Row>("select id from public.attribute_options where attribute_id = $1 order by sort_order", [c.size])).rows.map((r) => r.id);
    expect(after).toEqual([...ids].reverse());
    await expectDenied(asStaff("owner", (q) => q("select public.reorder_rows('profiles', '{}')"), false));
    await expectDenied(asStaff("owner", (q) => q("select public.reorder_rows('products; drop table x', '{}')"), false));
  });

  it("finds where media is used, including inside page drafts", async () => {
    const m = (await db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ('products/x-0001.jpg','image/jpeg',10) returning id")).rows[0].id;
    await db.query("insert into public.product_media (product_id, media_id) values ($1,$2)", [c.hinge, m]);
    const pg = (await db.query<Row>("insert into public.pages (slug,title) values ('p1','P1') returning id")).rows[0].id;
    await db.query("insert into public.page_sections (page_id, type, config) values ($1,'hero_banner',$2)", [pg, JSON.stringify({ image: m })]);
    const usage = await asStaff("owner", async (q) => (await q("select public.media_usage($1) as u", [m])).rows[0].u, false);
    expect(usage.map((u: { type: string }) => u.type).sort()).toEqual(["page draft", "product"]);
    const hidden = await asStaff("content_editor", async (q) => (await q("select public.media_usage($1) as u", [m])).rows[0].u, false);
    expect(hidden).toEqual(usage); // content editors have media.manage
  });
});

describe("save_product", () => {
  it("saves a product with categories, aliases, attributes and compatibility atomically", async () => {
    const model = (await db.query<Row>("insert into public.appliance_models (appliance_type, model_number) values ('Gas stove','SR-4') returning id")).rows[0].id;
    const id = await asStaff("product_editor", async (q) => (await q("select public.save_product($1::jsonb) as id", [JSON.stringify({
      slug: "burner-cap", name: "Burner Cap", product_type: "spare_part", category_ids: [c.sub], aliases: [{ alias: "burner topi" }, { alias: "Burner Topi" }],
      specifications: [{ label: "Material", value: "Brass" }], compatibility: [{ appliance_model_id: model, is_verified: true }],
      attribute_values: [{ attribute_id: c.size, option_ids: [c.s2] }], status: "draft",
    })])).rows[0].id as string);
    expect((await db.query<Row>("select count(*)::int n from public.product_aliases where product_id = $1", [id])).rows[0].n).toBe(1); // de-duplicated
    expect((await db.query<Row>("select is_primary from public.product_categories where product_id = $1", [id])).rows[0].is_primary).toBe(true);
    expect((await db.query<Row>("select search_text from public.products where id = $1", [id])).rows[0].search_text).toContain("burner topi");
  });

  it("publishing without a variant is rejected and nothing is half-saved", async () => {
    const msg = await expectDenied(asStaff("product_editor", (q) => q("select public.save_product($1::jsonb)", [JSON.stringify({ slug: "no-variant", name: "No Variant", status: "published", category_ids: [c.sub] })]), false));
    expect(msg).toMatch(/at least one active variant/i);
    expect((await db.query<Row>("select 1 from public.products where slug = 'no-variant'")).rows).toHaveLength(0);
  });

  it("is denied without products.manage", async () => {
    await expectDenied(asStaff("content_editor", (q) => q("select public.save_product($1::jsonb)", [JSON.stringify({ slug: "x", name: "x" })]), false));
  });
});
