// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { seedCatalog } from "../db/fixtures";

let db: PGlite;
let c: Awaited<ReturnType<typeof seedCatalog>>;

const one = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id;
const norm = async (t: string) => (await db.query<{ n: string }>("select public.normalize_search($1) as n", [t])).rows[0].n;
const search = async (q: string, extra: Record<string, unknown> = {}) => {
  const args = { p_query: q, ...extra };
  const keys = Object.keys(args);
  const sql = `select product_id, total_count from public.catalog_search(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
  return as(db, "anon", null, async (qq) => (await qq(sql, Object.values(args))).rows);
};

beforeAll(async () => {
  db = await createDatabase();
  c = await seedCatalog(db);
}, 60_000);
afterAll(async () => db.close());

describe("categories", () => {
  it("builds materialized paths and depth for nested categories", async () => {
    const r = await db.query<Row>("select path, depth from public.categories order by depth");
    expect(r.rows).toEqual([{ path: "stoves", depth: 0 }, { path: "stoves/gas-stoves", depth: 1 }]);
  });

  it("supports arbitrary depth without schema changes", async () => {
    let parent = c.sub;
    for (let i = 0; i < 8; i++) {
      parent = await one("insert into public.categories (parent_id, slug, name) values ($1,$2,$3) returning id", [parent, `lvl-${i}`, `Level ${i}`]);
    }
    const deepest = (await db.query<Row>("select depth, path from public.categories where id = $1", [parent])).rows[0];
    expect(deepest.depth).toBe(9);
    expect(deepest.path).toMatch(/^stoves\/gas-stoves\/lvl-0/);
  });

  it("forbids a category being its own parent", async () => {
    await expectDenied(db.query<Row>("update public.categories set parent_id = id where id = $1", [c.cat]));
  });

  it("forbids moving a category under its own descendant (cycle)", async () => {
    const msg = await expectDenied(db.query<Row>("update public.categories set parent_id = $1 where id = $2", [c.sub, c.cat]));
    expect(msg).toMatch(/circular/i);
  });

  it("rewrites descendant paths and keeps the old URL via a redirect when moved/renamed", async () => {
    const a = await one("insert into public.categories (slug, name) values ('tools','Tools') returning id");
    const b = await one("insert into public.categories (parent_id, slug, name) values ($1,'hand-tools','Hand Tools') returning id", [a]);
    const cc = await one("insert into public.categories (parent_id, slug, name) values ($1,'hammers','Hammers') returning id", [b]);
    await db.query<Row>("update public.categories set slug = 'hardware-tools' where id = $1", [a]);
    expect((await db.query<Row>("select path from public.categories where id = $1", [cc])).rows[0].path).toBe("hardware-tools/hand-tools/hammers");
    const red = await db.query<Row>("select from_path, to_path from public.redirects where to_path like '/categories/hardware-tools%' order by from_path");
    expect(red.rows.map((r) => r.from_path)).toContain("/categories/tools");
    expect(red.rows.map((r) => r.from_path)).toContain("/categories/tools/hand-tools/hammers");
  });

  it("moving a category back does not create a redirect loop", async () => {
    await db.query<Row>("update public.categories set slug = 'tools' where slug = 'hardware-tools'");
    const loops = await db.query<Row>("select 1 from public.redirects r1 join public.redirects r2 on r1.to_path = r2.from_path and r2.to_path = r1.from_path");
    expect(loops.rows).toHaveLength(0);
  });

  it("rejects duplicate sibling slugs but allows the same slug under another parent", async () => {
    await expectDenied(db.query<Row>("insert into public.categories (parent_id, slug, name) values ($1,'gas-stoves','dup')", [c.cat]));
    await db.query<Row>("insert into public.categories (parent_id, slug, name) values ($1,'gas-stoves','ok')", [c.brand === c.cat ? null : (await one("insert into public.categories (slug,name) values ('other','Other') returning id"))]);
  });

  it("archiving a category archives its whole subtree", async () => {
    const p = await one("insert into public.categories (slug,name,status) values ('arch','Arch','published') returning id");
    const k = await one("insert into public.categories (parent_id,slug,name,status) values ($1,'kid','Kid','published') returning id", [p]);
    await db.query<Row>("update public.categories set status = 'archived' where id = $1", [p]);
    expect((await db.query<Row>("select status from public.categories where id = $1", [k])).rows[0].status).toBe("archived");
    const visible = await as(db, "anon", null, async (q) => (await q("select slug from public.categories where slug in ('arch','kid')")).rows);
    expect(visible).toHaveLength(0);
  });
});

describe("products and variants", () => {
  it("a product cannot be published without an active variant", async () => {
    const p = await one("insert into public.products (slug,name,status) values ('empty-p','Empty','draft') returning id");
    const msg = await expectDenied(db.query<Row>("update public.products set status = 'published' where id = $1", [p]));
    expect(msg).toMatch(/at least one active variant/i);
  });

  it("SKUs are unique, case-insensitively", async () => {
    const msg = await expectDenied(db.query<Row>("insert into public.product_variants (product_id, sku, retail_price) values ($1,'dh-2-sil',10)", [c.hinge]));
    expect(msg).toMatch(/duplicate|unique/i);
  });

  it("the same attribute combination cannot exist twice for one product", async () => {
    // Inside ONE transaction (as a real save does): insert variant + the same size/finish as DH-2-SIL.
    // The deferred unique constraint must reject the commit.
    const msg = await expectDenied(db.transaction(async (tx) => {
      const dup = (await tx.query<{ id: string }>(
        "insert into public.product_variants (product_id, sku, retail_price) values ($1,'DH-2-SIL-COPY',10) returning id", [c.hinge])).rows[0].id;
      await tx.query<Row>("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3),($1,$4,$5)",
        [dup, c.size, c.s2, c.finish, c.silver]);
    }));
    expect(msg).toMatch(/duplicate key|product_variants_signature_key/i);
    // nothing was left behind
    expect((await db.query<Row>("select 1 from public.product_variants where sku = 'DH-2-SIL-COPY'")).rows).toHaveLength(0);
  });

  it("a different combination in the same transaction is accepted", async () => {
    await db.transaction(async (tx) => {
      const v = (await tx.query<{ id: string }>(
        "insert into public.product_variants (product_id, sku, retail_price) values ($1,'DH-2-BLK',150) returning id", [c.hinge])).rows[0].id;
      await tx.query<Row>("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3),($1,$4,$5)",
        [v, c.size, c.s2, c.finish, c.black]);
    });
    expect((await db.query<Row>("select 1 from public.product_variants where sku = 'DH-2-BLK'")).rows).toHaveLength(1);
  });

  it("a variable product cannot be published with an attribute-less or inconsistent variant", async () => {
    const p = await one("insert into public.products (slug,name,product_type,status) values ('var-bad','Var Bad','variable','draft') returning id");
    await db.query<Row>("insert into public.product_variants (product_id, sku, retail_price) values ($1,'VB-1',10)", [p]);
    const msg = await expectDenied(db.query<Row>("update public.products set status = 'published' where id = $1", [p]));
    expect(msg).toMatch(/same size\/option attributes/i);
  });

  it("discount must be lower than retail price", async () => {
    await expectDenied(db.query<Row>("update public.product_variants set discount_price = 500 where id = $1", [c.v2s]));
    await expectDenied(db.query<Row>("update public.product_variants set retail_price = -1 where id = $1", [c.v2s]));
    await db.query<Row>("update public.product_variants set discount_price = 100 where id = $1", [c.v2s]);
  });

  it("an attribute that is not variant-defining cannot be used on a variant", async () => {
    const colour = await one("insert into public.attributes (key,name,input_type) values ('note','Note','text') returning id");
    const opt = await one("insert into public.attribute_options (attribute_id,value) values ($1,'x') returning id", [colour]);
    const msg = await expectDenied(db.query<Row>("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3)", [c.v2s, colour, opt]));
    expect(msg).toMatch(/not marked as a variant/i);
  });

  it("an option must belong to its attribute (no cross-attribute option)", async () => {
    await expectDenied(db.query<Row>("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3)", [c.v3b, c.size, c.black]));
  });

  it("request-quote products never store a price (it would leak through the public API)", async () => {
    const p = await one("insert into public.products (slug,name,price_mode,status) values ('quote-me','Quote Me','request_quote','draft') returning id");
    const v = await one("insert into public.product_variants (product_id, sku, retail_price) values ($1,'Q-1',999) returning id", [p]);
    expect((await db.query<Row>("select retail_price from public.product_variants where id = $1", [v])).rows[0].retail_price).toBeNull();
    // switching an existing priced product to quote mode wipes its prices
    await db.query<Row>("update public.products set price_mode = 'request_quote' where id = $1", [c.hinge]);
    const prices = await db.query<Row>("select retail_price from public.product_variants where product_id = $1", [c.hinge]);
    expect(prices.rows.every((r) => r.retail_price === null)).toBe(true);
    await db.query<Row>("update public.products set price_mode = 'fixed' where id = $1", [c.hinge]);
    await db.query<Row>("update public.product_variants set retail_price = 120 where id = $1", [c.v2s]);
    await db.query<Row>("update public.product_variants set discount_price = null where id = $1", [c.v2s]);
    await db.query<Row>("update public.product_variants set retail_price = 180 where id = $1", [c.v3s]);
    await db.query<Row>("update public.product_variants set retail_price = 200 where id = $1", [c.v3b]);
  });

  it("archiving a variant frees its combination and hides it from visitors", async () => {
    await db.query<Row>("update public.product_variants set archived_at = now() where id = $1", [c.v3b]);
    const sig = (await db.query<Row>("select variant_signature from public.product_variants where id = $1", [c.v3b])).rows[0].variant_signature;
    expect(sig).toBeNull();
    const pub = await as(db, "anon", null, async (q) => (await q("select sku from public.product_variants where product_id = $1 order by sku", [c.hinge])).rows);
    expect(pub.map((r) => r.sku)).not.toContain("DH-3-BLK");
    expect(pub.map((r) => r.sku)).toEqual(expect.arrayContaining(["DH-2-SIL", "DH-3-SIL"]));
    await db.query<Row>("update public.product_variants set archived_at = null, is_active = true where id = $1", [c.v3b]);
    await db.query<Row>("select public.refresh_variant_signature($1)", [c.v3b]);
  });

  it("changing a product slug keeps the old URL working", async () => {
    await db.query<Row>("update public.products set slug = 'steel-door-hinge' where id = $1", [c.hinge]);
    const r = await db.query<Row>("select to_path from public.redirects where from_path = '/products/door-hinge'");
    expect(r.rows[0].to_path).toBe("/products/steel-door-hinge");
    await db.query<Row>("update public.products set slug = 'door-hinge' where id = $1", [c.hinge]);
  });

  it("converts units with product-specific factors (box of 100 screws)", async () => {
    const screw = await one("insert into public.products (slug,name,status) values ('screw','Screw','draft') returning id");
    await db.query<Row>("insert into public.unit_conversions (product_id, from_unit_id, to_unit_id, factor) values ($1,$2,$3,100)", [screw, c.unitBox, c.unitPiece]);
    const qty = (await db.query<Row>("select public.convert_quantity($1, 3, $2, $3) as q", [screw, c.unitBox, c.unitPiece])).rows[0].q;
    expect(Number(qty)).toBe(300);
    const inv = (await db.query<Row>("select public.convert_quantity($1, 250, $2, $3) as q", [screw, c.unitPiece, c.unitBox])).rows[0].q;
    expect(Number(inv)).toBe(2.5);
    await expectDenied(db.query<Row>("select public.convert_quantity($1, 1, $2, $3)", [c.hinge, c.unitBox, c.unitPiece]));
  });
});

describe("search normalization", () => {
  it("folds measurement phrasing so equivalent sizes meet", async () => {
    const forms = ["1/2 inch", "0.5 inch", "half inch", "0.5inch", '1/2"', "1/2 in"];
    const normalized = await Promise.all(forms.map(norm));
    expect(new Set(normalized).size).toBe(1);
    expect(normalized[0]).toBe("0.5 inch");
    expect(await norm("12 mm")).toBe(await norm("12mm"));
    expect(await norm("12 millimeters")).toBe("12 mm");
  });

  it("folds Arabic/Urdu letter variants and strips diacritics", async () => {
    expect(await norm("چولہا")).toBe(await norm("چولها"));
    expect(await norm("قبضہ")).toBe(await norm("قبضه"));
    expect(await norm("گیزر")).toBe("گیزر");
  });

  it("is case/punctuation insensitive and strips accents", async () => {
    expect(await norm("  Gas-Stove!!  ")).toBe("gas stove");
    expect(await norm("Café")).toBe("cafe");
  });
});

describe("catalog_search", () => {
  beforeAll(async () => {
    // a second published product to test ranking/filters
    const brand2 = await one("insert into public.brands (slug,name,status) values ('flame','Flame','published') returning id");
    const stove = await one(
      `insert into public.products (slug,name,name_ur,product_type,brand_id,status,is_featured)
       values ('glass-top-stove','Glass Top Gas Stove','شیشے کا چولہا','simple',$1,'draft',true) returning id`, [brand2]);
    await db.query<Row>("insert into public.product_categories (product_id, category_id, is_primary) values ($1,$2,true)", [stove, c.sub]);
    await db.query<Row>("insert into public.product_aliases (product_id, alias, kind) values ($1,'chulha','roman_urdu'),($1,'chula','roman_urdu'),($1,'چولہا','urdu')", [stove]);
    await db.query<Row>("insert into public.product_variants (product_id, sku, retail_price, selling_unit_id, availability) values ($1,'GT-4B',24999,$2,'in_stock')", [stove, c.unitPiece]);
    await db.query<Row>("update public.products set status = 'published' where id = $1", [stove]);
    // 3rd: screw with measurements in the name
    const screw = await one("insert into public.products (slug,name,status) values ('wood-screw-half-inch','Wood Screw 1/2 inch','draft') returning id");
    await db.query<Row>("insert into public.product_aliases (product_id, alias) values ($1,'pech')", [screw]);
    await db.query<Row>("insert into public.product_variants (product_id, sku, retail_price) values ($1,'WS-05',5)", [screw]);
    await db.query<Row>("update public.products set status = 'published' where id = $1", [screw]);
    // geyser (Urdu-only spelling)
    const gz = await one("insert into public.products (slug,name,name_ur,status) values ('instant-geyser','Instant Geyser','گیزر','draft') returning id");
    await db.query<Row>("insert into public.product_variants (product_id, sku, retail_price) values ($1,'GZ-1',18000)", [gz]);
    await db.query<Row>("update public.products set status = 'published' where id = $1", [gz]);
  });

  const slugs = async (q: string, extra: Record<string, unknown> = {}) => {
    const rows = await search(q, extra);
    const ids = rows.map((r) => r.product_id);
    if (!ids.length) return [];
    const r = await db.query<{ slug: string; id: string }>("select id, slug from public.products where id = any($1::uuid[])", [ids]);
    return ids.map((id) => r.rows.find((x) => x.id === id)!.slug);
  };

  it("finds by English name, partial word, SKU, model number and brand", async () => {
    expect(await slugs("gas stove")).toContain("glass-top-stove");
    expect(await slugs("stov")).toContain("glass-top-stove");
    expect(await slugs("GT-4B")).toContain("glass-top-stove");
    expect(await slugs("DH-100")).toContain("door-hinge");
    expect(await slugs("flame")).toContain("glass-top-stove");
  });

  it("finds by Roman Urdu aliases (chulha / chula / kabza / pech)", async () => {
    expect(await slugs("chulha")).toContain("glass-top-stove");
    expect(await slugs("chula")).toContain("glass-top-stove");
    expect(await slugs("kabza")).toContain("door-hinge");
    expect(await slugs("pech")).toContain("wood-screw-half-inch");
  });

  it("finds by Urdu script (چولہا / قبضہ / گیزر)", async () => {
    expect(await slugs("چولہا")).toContain("glass-top-stove");
    expect(await slugs("قبضہ")).toContain("door-hinge");
    expect(await slugs("گیزر")).toContain("instant-geyser");
  });

  it("matches equivalent measurements: 1/2 inch = 0.5 inch = half inch", async () => {
    for (const q of ["1/2 inch", "0.5 inch", "half inch", "0.5inch"]) {
      expect(await slugs(q), q).toContain("wood-screw-half-inch");
    }
  });

  it("tolerates a misspelling via trigram similarity", async () => {
    expect(await slugs("hinje")).toContain("door-hinge");
  });

  it("returns nothing (not everything) for nonsense, and everything for an empty query", async () => {
    expect(await slugs("zzzzqqqq")).toEqual([]);
    expect((await slugs("")).length).toBeGreaterThanOrEqual(4);
  });

  it("never returns drafts or archived products", async () => {
    await db.query<Row>("insert into public.products (slug,name,status) values ('secret-stove','Secret Gas Stove','draft')");
    expect(await slugs("secret")).toEqual([]);
  });

  it("filters by category subtree, brand, price range, availability and featured", async () => {
    expect(await slugs("", { p_category_path: "stoves" })).toEqual(expect.arrayContaining(["door-hinge", "glass-top-stove"]));
    expect(await slugs("", { p_brand_ids: [c.brand] })).toEqual(["door-hinge"]);
    expect(await slugs("", { p_min_price: 10000 })).toEqual(expect.arrayContaining(["glass-top-stove", "instant-geyser"]));
    expect(await slugs("", { p_max_price: 10 })).toEqual(["wood-screw-half-inch"]);
    expect(await slugs("", { p_featured: true })).toEqual(["glass-top-stove"]);
    expect(await slugs("", { p_availability: ["in_stock"] })).toEqual(["glass-top-stove"]);
  });

  it("filters by dynamic variant attributes (size + finish) with AND across attributes", async () => {
    const f = JSON.stringify({ [c.size]: [c.s3], [c.finish]: [c.silver] });
    expect(await slugs("", { p_attr_filters: f })).toEqual(["door-hinge"]);
    // OR within one attribute
    const either = JSON.stringify({ [c.size]: [c.s2, c.s3] });
    expect(await slugs("", { p_attr_filters: either })).toEqual(["door-hinge"]);
  });

  it("only matches variant combinations that REALLY exist (same variant must satisfy all)", async () => {
    // product whose variants are {2 inch, Silver} and {3 inch, Black} only
    const p = await one("insert into public.products (slug,name,product_type,status) values ('combo-hinge','Combo Hinge','variable','draft') returning id");
    await db.transaction(async (tx) => {
      for (const [sku, sz, fin] of [["CH-2S", c.s2, c.silver], ["CH-3B", c.s3, c.black]]) {
        const v = (await tx.query<{ id: string }>("insert into public.product_variants (product_id, sku, retail_price) values ($1,$2,50) returning id", [p, sku])).rows[0].id;
        await tx.query<Row>("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3),($1,$4,$5)", [v, c.size, sz, c.finish, fin]);
      }
    });
    await db.query<Row>("update public.products set status = 'published' where id = $1", [p]);

    const real = JSON.stringify({ [c.size]: [c.s2], [c.finish]: [c.silver] });
    expect(await slugs("combo", { p_attr_filters: real })).toEqual(["combo-hinge"]);
    // 2 inch exists, Black exists, but NOT together -> must not match
    const fake = JSON.stringify({ [c.size]: [c.s2], [c.finish]: [c.black] });
    expect(await slugs("combo", { p_attr_filters: fake })).toEqual([]);
  });

  it("sorts and paginates in the database and reports the total", async () => {
    const asc = await search("", { p_sort: "price_asc", p_limit: 2, p_offset: 0 });
    expect(asc).toHaveLength(2);
    expect(Number(asc[0].total_count)).toBeGreaterThanOrEqual(4);
    const page2 = await search("", { p_sort: "price_asc", p_limit: 2, p_offset: 2 });
    expect(page2.map((r) => r.product_id)).not.toEqual(asc.map((r) => r.product_id));
    const first = (await db.query<Row>("select slug from public.products where id = $1", [asc[0].product_id])).rows[0].slug;
    expect(first).toBe("wood-screw-half-inch");
    const desc = await search("", { p_sort: "price_desc", p_limit: 1 });
    expect((await db.query<Row>("select slug from public.products where id = $1", [desc[0].product_id])).rows[0].slug).toBe("glass-top-stove");
  });

  it("clamps absurd limits", async () => {
    const rows = await search("", { p_limit: 100000 });
    expect(rows.length).toBeLessThanOrEqual(100);
  });

  it("suggestions return products, categories and brands, ranked, and need 2+ chars", async () => {
    const sug = await as(db, "anon", null, async (q) => (await q("select kind, label from public.search_suggestions('stov', 8)")).rows);
    const kinds = new Set(sug.map((s) => s.kind));
    expect(kinds.has("product")).toBe(true);
    expect(kinds.has("category")).toBe(true);
    const short = await as(db, "anon", null, async (q) => (await q("select * from public.search_suggestions('s')")).rows);
    expect(short).toHaveLength(0);
  });

  it("search is safe against SQL/tsquery injection-style input", async () => {
    for (const evil of ["'; drop table products; --", "a & | ! ( ) :* <->", "\\", "%%%", "\u0000x".replace("\u0000", "")]) {
      await search(evil);
    }
    expect((await db.query<Row>("select count(*)::int n from public.products")).rows[0].n).toBeGreaterThan(3);
  });
});
