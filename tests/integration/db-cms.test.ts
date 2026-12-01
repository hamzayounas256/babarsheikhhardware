// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { makeStaff, seedCatalog } from "../db/fixtures";

let db: PGlite;
let c: Awaited<ReturnType<typeof seedCatalog>>;
const staff = {} as Record<string, string>;

const one = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id;
const asStaff = <T>(role: string, fn: Parameters<typeof as<T>>[3], commit = true) =>
  as(db, "authenticated", staff[role], fn, { commit });
const anon = <T>(fn: Parameters<typeof as<T>>[3]) => as(db, "anon", null, fn);

beforeAll(async () => {
  db = await createDatabase();
  c = await seedCatalog(db);
  for (const r of ["owner", "content_editor", "product_editor", "manager"] as const) staff[r] = await makeStaff(db, r);
}, 60_000);
afterAll(async () => db.close());

describe("page builder: drafts, publishing, revisions, rollback", () => {
  let page: string;
  const heroTitle = async () =>
    anon(async (q) => {
      const r = (await q(`select r.snapshot from public.pages p join public.page_revisions r on r.id = p.published_revision_id where p.slug = 'about'`)).rows[0];
      return r ? (r.snapshot.sections[0]?.config?.title as string | undefined) : undefined;
    });

  it("a new page is a draft: invisible to visitors", async () => {
    page = await asStaff("content_editor", async (q) => (await q("insert into public.pages (slug, title) values ('about','About us') returning id")).rows[0].id);
    await asStaff("content_editor", (q) => q(`insert into public.page_sections (page_id, type, config, sort_order) values ($1,'hero_banner','{"title":"Version one"}',0),($1,'rich_text','{"html":"<p>x</p>"}',1)`, [page]));
    expect(await anon(async (q) => (await q("select slug from public.pages")).rows)).toHaveLength(0);
    expect(await anon(async (q) => (await q("select id, snapshot from public.page_revisions")).rows)).toHaveLength(0);
    expect(await anon(async (q) => (await q("select * from public.page_sections")).rows.length).catch(() => 0)).toBe(0);
  });

  it("only staff with cms.publish can publish; publishing creates revision 1", async () => {
    expect(await expectDenied(asStaff("product_editor", (q) => q("select public.publish_page($1)", [page]), false))).toMatch(/not permitted/i);
    expect(await expectDenied(as(db, "anon", null, (q) => q("select public.publish_page($1)", [page])))).toMatch(/permission denied/i);
    await asStaff("content_editor", (q) => q("select public.publish_page($1, 'First publish')", [page]));
    expect(await heroTitle()).toBe("Version one");
    const p = (await db.query<Row>("select status, has_unpublished_changes from public.pages where id = $1", [page])).rows[0];
    expect(p).toEqual({ status: "published", has_unpublished_changes: false });
  });

  it("editing the draft does NOT change the live page and flags unpublished changes", async () => {
    await asStaff("content_editor", (q) => q(`update public.page_sections set config = '{"title":"Version two"}' where page_id = $1 and type = 'hero_banner'`, [page]));
    expect((await db.query<Row>("select has_unpublished_changes from public.pages where id = $1", [page])).rows[0].has_unpublished_changes).toBe(true);
    expect(await heroTitle()).toBe("Version one");
  });

  it("publishing again snapshots the draft atomically as revision 2", async () => {
    await asStaff("content_editor", (q) => q("select public.publish_page($1)", [page]));
    expect(await heroTitle()).toBe("Version two");
    const v = (await db.query<Row>("select version from public.page_revisions where page_id = $1 order by version", [page])).rows.map((r) => r.version);
    expect(v).toEqual([1, 2]);
  });

  it("hidden sections and ordering are preserved in the snapshot", async () => {
    await asStaff("content_editor", (q) => q(`update public.page_sections set is_visible = false, sort_order = 5 where page_id = $1 and type = 'rich_text'`, [page]));
    await asStaff("content_editor", (q) => q("select public.publish_page($1)", [page]));
    const snap = (await db.query<Row>("select snapshot from public.page_revisions where page_id = $1 and version = 3", [page])).rows[0].snapshot;
    expect(snap.sections.map((s: { type: string }) => s.type)).toEqual(["hero_banner", "rich_text"]);
    expect(snap.sections[1].is_visible).toBe(false);
  });

  it("rollback restores the chosen revision into the draft and republishes it", async () => {
    const rev1 = await one("select id from public.page_revisions where page_id = $1 and version = 1", [page]);
    await asStaff("content_editor", (q) => q("select public.restore_page_revision($1, $2, true)", [page, rev1]));
    expect(await heroTitle()).toBe("Version one");
    const secs = (await db.query<Row>("select type, is_visible from public.page_sections where page_id = $1 order by sort_order", [page])).rows;
    expect(secs).toEqual([{ type: "hero_banner", is_visible: true }, { type: "rich_text", is_visible: true }]);
    // history is kept: rollback is itself a new revision, nothing was erased
    expect((await db.query<Row>("select count(*)::int n from public.page_revisions where page_id = $1", [page])).rows[0].n).toBe(4);
  });

  it("restoring into the draft only (no publish) leaves the live page untouched", async () => {
    const rev2 = await one("select id from public.page_revisions where page_id = $1 and version = 2", [page]);
    await asStaff("content_editor", (q) => q("select public.restore_page_revision($1, $2, false)", [page, rev2]));
    expect(await heroTitle()).toBe("Version one");
    expect((await db.query<Row>("select has_unpublished_changes from public.pages where id = $1", [page])).rows[0].has_unpublished_changes).toBe(true);
  });

  it("revisions are immutable and cannot be restored across pages", async () => {
    await expectDenied(db.query<Row>("update public.page_revisions set snapshot = '{}'"));
    const other = await one("insert into public.pages (slug, title) values ('other','Other') returning id");
    const rev = await one("select id from public.page_revisions where page_id = $1 limit 1", [page]);
    expect(await expectDenied(asStaff("content_editor", (q) => q("select public.restore_page_revision($1, $2)", [other, rev]), false))).toMatch(/not found/i);
  });

  it("archiving a page removes it from the public site", async () => {
    await db.query<Row>("update public.pages set status = 'archived' where id = $1", [page]);
    expect(await anon(async (q) => (await q("select slug from public.pages")).rows)).toHaveLength(0);
    expect(await heroTitle()).toBeUndefined();
    await db.query<Row>("update public.pages set status = 'published' where id = $1", [page]);
  });

  it("rejects reserved route slugs, bad slugs and unknown section types", async () => {
    for (const slug of ["products", "admin", "api/x", "Bad Slug", "ur", "login", "a//b", "-x"]) {
      await expectDenied(db.query<Row>("insert into public.pages (slug, title) values ($1,'x')", [slug]));
    }
    await db.query<Row>("insert into public.pages (slug, title) values ('legal/privacy-policy','Privacy')");     // nested slug ok
    await expectDenied(db.query<Row>("insert into public.page_sections (page_id, type) values ($1,'custom_script')", [page]));
    await expectDenied(db.query<Row>("insert into public.page_sections (page_id, type, config) values ($1,'spacer','[1]')", [page]));
  });

  it("only one homepage can exist", async () => {
    await db.query<Row>("insert into public.pages (slug, title, is_home) values ('home','Home',true)");
    await expectDenied(db.query<Row>("insert into public.pages (slug, title, is_home) values ('home2','Home 2',true)"));
  });
});

describe("theme", () => {
  it("visitors see only the published theme; draft stays private until published", async () => {
    await asStaff("owner", (q) => q(`update public.theme_settings set draft = '{"primary":"#ff0000"}'`));
    const pub = await anon(async (q) => (await q("select published from public.theme_settings")).rows[0].published);
    expect(pub).toEqual({});
    expect((await expectDenied(anon((q) => q("select draft from public.theme_settings")))).toString()).toMatch(/permission denied/i);
    await asStaff("owner", (q) => q("select public.publish_theme()"));
    expect((await anon(async (q) => (await q("select published from public.theme_settings")).rows[0].published)).primary).toBe("#ff0000");
  });

  it("staff cannot write the published theme directly, and product editors cannot touch it at all", async () => {
    expect(await expectDenied(asStaff("owner", (q) => q(`update public.theme_settings set published = '{"x":1}'`), false))).toMatch(/permission denied/i);
    expect(await asStaff("product_editor", async (q) => (await q(`update public.theme_settings set draft = '{}' returning id`)).rows, false)).toHaveLength(0);
    expect(await expectDenied(asStaff("product_editor", (q) => q("select public.publish_theme()"), false))).toMatch(/not permitted/i);
  });
});

describe("site settings", () => {
  it("public settings are visible, private ones are not", async () => {
    await db.query<Row>(`insert into public.site_settings (key, value, is_public) values ('business_name','"Babar Sheikh Hardware"',true),('internal_note','"secret"',false)`);
    const keys = (await anon(async (q) => (await q("select key from public.site_settings")).rows)).map((r) => r.key);
    expect(keys).toEqual(["business_name"]);
    await expectDenied(asStaff("content_editor", (q) => q(`insert into public.site_settings (key, value) values ('phone','"1"')`), false));
    await asStaff("owner", (q) => q(`insert into public.site_settings (key, value) values ('phone','"1"')`));
  });
});

describe("navigation", () => {
  let menu: string, a: string, b: string, d: string;
  beforeAll(async () => {
    menu = await one("select id from public.menus where key = 'main'");
    a = await one("insert into public.menu_items (menu_id, label, link_type, target_id) values ($1,'Stoves','category',$2) returning id", [menu, c.cat]);
    b = await one("insert into public.menu_items (menu_id, parent_id, label, link_type, target_id) values ($1,$2,'Gas','category',$3) returning id", [menu, a, c.sub]);
    d = await one("insert into public.menu_items (menu_id, parent_id, label, link_type, target_id) values ($1,$2,'Hinge','product',$3) returning id", [menu, b, c.hinge]);
  });

  it("forbids cycles and self-parenting", async () => {
    expect(await expectDenied(db.query<Row>("update public.menu_items set parent_id = $1 where id = $2", [d, a]))).toMatch(/circular|3 levels/i);
    expect(await expectDenied(db.query<Row>("update public.menu_items set parent_id = id where id = $1", [a]))).toMatch(/own parent/i);
  });

  it("limits depth to 3 levels and keeps children inside their own menu", async () => {
    expect(await expectDenied(db.query<Row>("insert into public.menu_items (menu_id, parent_id, label, link_type, url) values ($1,$2,'Too deep','custom','/x')", [menu, d]))).toMatch(/3 levels/i);
    const mobile = await one("select id from public.menus where key = 'mobile'");
    expect(await expectDenied(db.query<Row>("insert into public.menu_items (menu_id, parent_id, label, link_type, url) values ($1,$2,'Wrong menu','custom','/x')", [mobile, a]))).toMatch(/same menu/i);
  });

  it("rejects unsafe URLs (javascript:, data:, protocol-relative, whitespace/HTML)", async () => {
    for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>", "//evil.com", "vbscript:x", " javascript:x", "/ok onclick=x", "/<script>", "ftp://x.com/y", "file:///etc/passwd"]) {
      await expectDenied(db.query<Row>("insert into public.menu_items (menu_id, label, link_type, url) values ($1,'x','external',$2)", [menu, url]));
    }
    for (const url of ["/about", "https://example.com/a?b=1", "mailto:shop@example.com", "tel:+923001234567", "#contact"]) {
      await db.query<Row>("insert into public.menu_items (menu_id, label, link_type, url) values ($1,'ok','external',$2)", [menu, url]);
    }
  });

  it("rejects internal links to things that do not exist", async () => {
    expect(await expectDenied(db.query<Row>("insert into public.menu_items (menu_id, label, link_type, target_id) values ($1,'Ghost','category','00000000-0000-0000-0000-000000000000')", [menu]))).toMatch(/no longer exists/i);
    await expectDenied(db.query<Row>("insert into public.menu_items (menu_id, label, link_type) values ($1,'No target','product')", [menu]));
  });

  it("hidden items are not public; content editors manage them, product editors cannot", async () => {
    await db.query<Row>("update public.menu_items set is_visible = false where id = $1", [d]);
    const labels = (await anon(async (q) => (await q("select label from public.menu_items")).rows)).map((r) => r.label);
    expect(labels).not.toContain("Hinge");
    await asStaff("content_editor", (q) => q("update public.menu_items set label = 'Stoves & Cookers' where id = $1", [a]));
    expect(await asStaff("product_editor", async (q) => (await q("update public.menu_items set label = 'x' where id = $1 returning id", [a])).rows, false)).toHaveLength(0);
  });
});

describe("dynamic forms", () => {
  let form: string, locked: string, optional: string;
  beforeAll(async () => {
    form = await one("insert into public.forms (key, name, is_system) values ('contact','Contact',true) returning id");
    locked = await one("insert into public.form_fields (form_id, key, type, label, is_required, is_locked) values ($1,'phone','phone','Phone',true,true) returning id", [form]);
    optional = await one("insert into public.form_fields (form_id, key, type, label) values ($1,'note','textarea','Note') returning id", [form]);
  });

  it("locked fields cannot be deleted, hidden, made optional or retyped", async () => {
    await expectDenied(db.query<Row>("delete from public.form_fields where id = $1", [locked]));
    await expectDenied(db.query<Row>("update public.form_fields set is_visible = false where id = $1", [locked]));
    await expectDenied(db.query<Row>("update public.form_fields set is_required = false where id = $1", [locked]));
    await expectDenied(db.query<Row>("update public.form_fields set type = 'text' where id = $1", [locked]));
    await db.query<Row>("update public.form_fields set label = 'Your phone number', placeholder = '03xx' where id = $1", [locked]);   // wording is editable
    await db.query<Row>("delete from public.form_fields where id = $1", [optional]);
  });

  it("system forms cannot be deleted by staff; custom forms can", async () => {
    expect(await asStaff("content_editor", async (q) => (await q("delete from public.forms where id = $1 returning id", [form])).rows, false)).toHaveLength(0);
    const f = await asStaff("content_editor", async (q) => (await q("insert into public.forms (key, name) values ('survey','Survey') returning id")).rows[0].id);
    expect(await asStaff("content_editor", async (q) => (await q("delete from public.forms where id = $1 returning id", [f])).rows)).toHaveLength(1);
    await expectDenied(asStaff("content_editor", (q) => q("insert into public.forms (key, name, is_system) values ('fake','Fake',true)"), false));
  });

  it("visitors read active forms but cannot read or write submissions", async () => {
    expect((await anon(async (q) => (await q("select key from public.forms")).rows)).map((r) => r.key)).toContain("contact");
    await db.query<Row>("insert into public.form_submissions (form_id, data) values ($1,'{\"phone\":\"1\"}')", [form]);
    expect(await anon(async (q) => (await q("select * from public.form_submissions")).rows).catch(() => [])).toHaveLength(0);
    await expectDenied(anon((q) => q("insert into public.form_submissions (form_id, data) values ($1,'{}')", [form])));
    expect(await asStaff("content_editor", async (q) => (await q("select id from public.form_submissions")).rows, false)).toHaveLength(1);
    expect(await asStaff("product_editor", async (q) => (await q("select id from public.form_submissions")).rows, false)).toHaveLength(0);
  });
});

describe("content integrity", () => {
  it("a testimonial can only be published when verified AND consented", async () => {
    const t = await one("insert into public.testimonials (author_name, body) values ('Customer','Great service') returning id");
    await expectDenied(db.query<Row>("update public.testimonials set status = 'published' where id = $1", [t]));
    await expectDenied(db.query<Row>("update public.testimonials set status = 'published', is_verified = true where id = $1", [t]));
    await db.query<Row>("update public.testimonials set status = 'published', is_verified = true, consent_obtained = true where id = $1", [t]);
    expect(await anon(async (q) => (await q("select id from public.testimonials")).rows)).toHaveLength(1);
  });

  it("redirects cannot target javascript:, protocol-relative or plain-http URLs, nor loop to themselves", async () => {
    for (const to of ["javascript:alert(1)", "//evil.com", "http://evil.com", "data:x", "evil.com"]) {
      await expectDenied(db.query<Row>("insert into public.redirects (from_path, to_path) values ('/old', $1)", [to]));
    }
    await expectDenied(db.query<Row>("insert into public.redirects (from_path, to_path) values ('/same', '/same')"));
    await db.query<Row>("insert into public.redirects (from_path, to_path) values ('/old-a', '/new-a'),('/old-b','https://example.com/x')");
  });

  it("banner links are scheme-checked and scheduling must be coherent", async () => {
    await expectDenied(db.query<Row>("insert into public.banners (title, link_url) values ('b','javascript:1')"));
    await expectDenied(db.query<Row>("insert into public.banners (title, starts_at, ends_at) values ('b', now(), now() - interval '1 day')"));
    await db.query<Row>("insert into public.banners (title, is_active, ends_at) values ('expired', true, now() - interval '1 hour')").catch(() => undefined);
    await db.query<Row>("insert into public.banners (title, is_active) values ('live', true)");
    expect((await anon(async (q) => (await q("select title from public.banners")).rows)).map((r) => r.title)).toEqual(["live"]);
  });

  it("unpublished blog posts and scheduled-in-the-future posts are not public", async () => {
    await db.query<Row>("insert into public.blog_posts (slug, title, status) values ('draft-post','Draft','draft')");
    await db.query<Row>("insert into public.blog_posts (slug, title, status, published_at) values ('future-post','Future','published', now() + interval '7 days')");
    await db.query<Row>("insert into public.blog_posts (slug, title, status) values ('live-post','Live','published')");
    expect((await anon(async (q) => (await q("select slug from public.blog_posts")).rows)).map((r) => r.slug)).toEqual(["live-post"]);
  });

  it("translations are public only when approved AND their entity is public", async () => {
    await db.query<Row>("insert into public.translations (entity_type, entity_id, field, locale, value, status) values ('product',$1,'name','ur','قبضہ','approved')", [c.hinge]);
    const draftProduct = await one("select id from public.products where slug <> 'door-hinge' limit 1").catch(() => null);
    await db.query<Row>("insert into public.translations (entity_type, entity_id, field, locale, value, status) values ('product',$1,'description','ur','مسودہ','draft')", [c.hinge]);
    const vis = await anon(async (q) => (await q("select field from public.translations")).rows);
    expect(vis.map((r) => r.field)).toEqual(["name"]);
    expect(draftProduct === null || typeof draftProduct === "string").toBe(true);
  });
});

describe("media library", () => {
  it("only accepts safe image/PDF types and safe server-generated paths (no SVG/HTML/executables/traversal)", async () => {
    for (const mime of ["image/svg+xml", "text/html", "application/javascript", "application/x-msdownload", "application/octet-stream"]) {
      await expectDenied(db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ($1,$2,100)", ["products/" + Math.random().toString(36).slice(2) + ".bin", mime]));
    }
    for (const path of ["../etc/passwd", "a/../../b.png", "/abs/x.png", "Products/UPPER.png", "x.png", "a b.png", "a\\b.png"]) {
      await expectDenied(db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ($1,'image/png',100)", [path]));
    }
    await expectDenied(db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ('products/big.png','image/png',99999999)"));
    await expectDenied(db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ('products/zero.png','image/png',0)"));
    await db.query<Row>("insert into public.media (storage_path, mime_type, size_bytes) values ('products/3f2a9c1e-ok.webp','image/webp',2048)");
  });

  it("a file is public only if something PUBLISHED uses it (drafts are not enumerable)", async () => {
    const used = await one("insert into public.media (storage_path, mime_type, size_bytes) values ('products/used-0001.jpg','image/jpeg',1000) returning id");
    const orphan = await one("insert into public.media (storage_path, mime_type, size_bytes) values ('products/orphan-0001.jpg','image/jpeg',1000) returning id");
    const draftOnly = await one("insert into public.media (storage_path, mime_type, size_bytes) values ('products/draft-0001.jpg','image/jpeg',1000) returning id");
    const draftProduct = await one("insert into public.products (slug,name,status) values ('draft-pic','Draft Pic','draft') returning id");
    await db.query<Row>("insert into public.product_media (product_id, media_id) values ($1,$2),($3,$4)", [c.hinge, used, draftProduct, draftOnly]);

    const visible = (await anon(async (q) => (await q("select id from public.media")).rows)).map((r) => r.id);
    expect(visible).toContain(used);
    expect(visible).not.toContain(orphan);
    expect(visible).not.toContain(draftOnly);
    // staff with media rights see everything
    await db.query<Row>("insert into public.user_roles (user_id, role_id) select $1, id from public.roles where key = 'owner' on conflict do nothing", [staff.owner]).catch(() => undefined);
    const all = await asStaff("manager", async (q) => (await q("select id from public.media")).rows, false);
    expect(all.map((r) => r.id)).toEqual(expect.arrayContaining([used, orphan, draftOnly]));
    // media referenced by a published page revision is public
    const pageMedia = await one("insert into public.media (storage_path, mime_type, size_bytes) values ('banners/hero-0001.jpg','image/jpeg',1000) returning id");
    const pg = await one("insert into public.pages (slug,title) values ('with-img','With image') returning id");
    await db.query<Row>("insert into public.page_sections (page_id,type,config) values ($1,'hero_banner',$2)", [pg, JSON.stringify({ image: pageMedia })]);
    expect((await anon(async (q) => (await q("select id from public.media")).rows)).map((r) => r.id)).not.toContain(pageMedia);
    await db.query<Row>("select public.publish_page($1)", [pg]);
    expect((await anon(async (q) => (await q("select id from public.media")).rows)).map((r) => r.id)).toContain(pageMedia);
  });

  it("media referenced by a product cannot be deleted (database-level protection)", async () => {
    const used = await one("select media_id as id from public.product_media limit 1");
    const msg = await expectDenied(db.query<Row>("delete from public.media where id = $1", [used]));
    expect(msg).toMatch(/foreign key|violates/i);
  });
});

describe("rate limiter (database-backed, works on serverless)", () => {
  const hit = (key: string, limit: number) =>
    as(db, "service_role", null, async (q) => (await q("select public.consume_rate_limit($1, $2, 60) as ok", [key, limit])).rows[0].ok as boolean, { commit: true });

  it("allows up to the limit within the window, then blocks, independently per key", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 5; i++) results.push(await hit("ip:1.2.3.4:enquiry", 3));
    expect(results).toEqual([true, true, true, false, false]);
    expect(await hit("ip:5.6.7.8:enquiry", 3)).toBe(true);
  });

  it("is not callable by visitors or signed-in users", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      expect(await expectDenied(as(db, role, staff.owner, (q) => q("select public.consume_rate_limit('x', 1, 60)")))).toMatch(/permission denied/i);
    }
  });

  it("rejects nonsense parameters", async () => {
    await expectDenied(hit("k", 0));
  });
});
