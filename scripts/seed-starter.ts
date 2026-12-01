/**
 * Seeds the starter catalog and website content into the Supabase project in .env.local.
 *
 *   npx tsx scripts/seed-starter.ts                    # create anything missing (safe to re-run)
 *   npx tsx scripts/seed-starter.ts --remove-products  # archive every starter product (by SKU prefix)
 *
 * Idempotent: existing rows (matched by slug / key / path) are left untouched, so owner edits survive.
 * Uses the server-only secret key; never run it against a database you don't own.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { createClient } from "@supabase/supabase-js";
import { attributes, categories, categoryAttributes, products, type Cat, type Prod } from "./seed/catalog-data";
import { aboutBody, blogPosts, business, faqs, legalPages, serviceCategories, services, site } from "./seed/content-data";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local");
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const SKU_PREFIX = "BSH-";
const log = (...a: unknown[]) => console.log("•", ...a);

function must<R extends { data: unknown; error: { message: string } | null }>(r: R, ctx: string): NonNullable<R["data"]> {
  if (r.error) throw new Error(`${ctx}: ${r.error.message}`);
  return r.data as NonNullable<R["data"]>; // insert/update without .select() legitimately returns null; callers don't read it
}
const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[°×]/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

// ---------------------------------------------------------------------------
async function seedSettings() {
  const existing = must(await sb.from("site_settings").select("key"), "settings");
  const have = new Set(existing.map((r) => r.key));
  const rows = [
    { key: "business", value: business, is_public: true },
    { key: "site", value: site, is_public: true },
  ].filter((r) => !have.has(r.key));
  if (rows.length) must(await sb.from("site_settings").insert(rows), "insert settings");
  log(`settings: ${rows.length} created`);
}

// ---------------------------------------------------------------------------
async function seedAttributes() {
  const existing = must(await sb.from("attributes").select("id, key"), "attributes");
  const ids: Record<string, string> = Object.fromEntries(existing.map((a) => [a.key, a.id]));
  for (const a of attributes) {
    if (ids[a.key]) continue;
    const row = must(await sb.from("attributes").insert({
      key: a.key, name: a.name, name_ur: a.ur, input_type: "select", is_variant_axis: a.axis, is_filterable: a.filterable,
      is_searchable: true, show_on_card: a.card ?? false, show_in_specs: true, sort_order: a.sort,
    }).select("id").single(), `attribute ${a.key}`);
    ids[a.key] = row.id;
  }
  // options: predefined + every value used by a product
  const needed = new Map<string, Map<string, { label?: string; ur?: string; hex?: string; sort: number }>>();
  const add = (k: string, v: string, meta: { label?: string; ur?: string; hex?: string } = {}) => {
    if (!needed.has(k)) needed.set(k, new Map());
    const m = needed.get(k)!;
    if (!m.has(v)) m.set(v, { ...meta, sort: m.size + 1 });
  };
  for (const a of attributes) for (const o of a.options ?? []) add(a.key, o.value, o);
  for (const p of products) {
    p.axes?.forEach((ax, i) => p.rows!.forEach((r) => add(ax, r[i])));
    for (const [k, v] of Object.entries(p.attrs ?? {})) (Array.isArray(v) ? v : [v]).forEach((x) => add(k, x));
  }
  const opts = must(await sb.from("attribute_options").select("id, attribute_id, value"), "options");
  const optIds: Record<string, string> = Object.fromEntries(opts.map((o) => [`${o.attribute_id}|${o.value}`, o.id]));
  const inserts: Record<string, unknown>[] = [];
  for (const [k, m] of needed) {
    for (const [v, meta] of m) {
      if (optIds[`${ids[k]}|${v}`]) continue;
      inserts.push({ attribute_id: ids[k], value: v, label: meta.label ?? null, label_ur: meta.ur ?? null, color_hex: meta.hex ?? null, sort_order: meta.sort });
    }
  }
  if (inserts.length) {
    const rows = must(await sb.from("attribute_options").insert(inserts).select("id, attribute_id, value"), "insert options");
    rows.forEach((o) => (optIds[`${o.attribute_id}|${o.value}`] = o.id));
  }
  log(`attributes: ${Object.keys(ids).length}, options created: ${inserts.length}`);
  return { attrIds: ids, optId: (k: string, v: string) => optIds[`${ids[k]}|${v}`] };
}

// ---------------------------------------------------------------------------
async function seedCategories(attrIds: Record<string, string>) {
  const existing = must(await sb.from("categories").select("id, path"), "categories");
  const byPath: Record<string, string> = Object.fromEntries(existing.map((c) => [c.path, c.id]));
  let created = 0;
  async function walk(list: Cat[], parentPath: string | null) {
    for (const [i, c] of list.entries()) {
      const path = parentPath ? `${parentPath}/${c.slug}` : c.slug;
      if (!byPath[path]) {
        const row = must(await sb.from("categories").insert({
          parent_id: parentPath ? byPath[parentPath] : null, slug: c.slug, name: c.name, name_ur: c.ur,
          description: c.desc ?? null, description_ur: c.descUr ?? null, sort_order: i + 1, status: "published",
        }).select("id").single(), `category ${path}`);
        byPath[path] = row.id;
        created++;
      }
      if (c.children) await walk(c.children, path);
    }
  }
  await walk(categories, null);
  const ca = must(await sb.from("category_attributes").select("category_id, attribute_id"), "category attrs");
  const haveCa = new Set(ca.map((r) => `${r.category_id}|${r.attribute_id}`));
  const caRows = Object.entries(categoryAttributes).flatMap(([path, keys]) =>
    keys.map((k, i) => ({ category_id: byPath[path], attribute_id: attrIds[k], sort_order: i + 1 })))
    .filter((r) => !haveCa.has(`${r.category_id}|${r.attribute_id}`));
  if (caRows.length) must(await sb.from("category_attributes").insert(caRows), "insert category attrs");
  log(`categories: ${created} created (${Object.keys(byPath).length} total), category-attribute links: ${caRows.length}`);
  return byPath;
}

// ---------------------------------------------------------------------------
const reviewNote = "<p><em>Price and availability are confirmed by the shop — send an enquiry or visit us in Township, Lahore.</em></p>";

function describe(p: Prod) {
  const parts = [`<p>${p.sd}</p>`];
  if (p.hl?.length) parts.push(`<ul>${p.hl.map((h) => `<li>${h}</li>`).join("")}</ul>`);
  if (p.part) parts.push("<p>Spare parts differ between brands and models. Share your appliance model number or bring the old part so we can confirm the right fit before you buy.</p>");
  if (p.safety) parts.push("<p><strong>Safety:</strong> gas and electrical items must be installed by a qualified technician and checked (including a gas leak test where relevant) before use.</p>");
  if (p.axes?.length) parts.push("<p>Choose the option you need above, then add it to your enquiry for a quotation.</p>");
  parts.push(reviewNote);
  return parts.join("\n");
}

function skuCode(name: string) {
  return name.replace(/\(.*?\)/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 5) || "P";
}

async function seedProducts(byPath: Record<string, string>, optId: (k: string, v: string) => string) {
  const units = must(await sb.from("units").select("id, code"), "units");
  const unitId: Record<string, string> = Object.fromEntries(units.map((u) => [u.code, u.id]));
  const existing = must(await sb.from("products").select("slug"), "products");
  const have = new Set(existing.map((p) => p.slug));
  const now = Date.now();

  const todo = products.map((p, i) => ({ p, i, slug: slugify(p.name) })).filter((x) => !have.has(x.slug));
  if (!todo.length) { log("products: nothing to create"); return; }
  const missingCat = todo.filter((x) => !byPath[x.p.cat]);
  if (missingCat.length) throw new Error(`Unknown category for: ${missingCat.map((x) => x.p.name).join(", ")}`);

  // 1. products (draft); stagger created_at so "newest" ordering is stable
  const prodRows = must(await sb.from("products").insert(todo.map(({ p, i, slug }) => ({
    slug, name: p.name, name_ur: p.ur,
    product_type: p.part ? "spare_part" : p.axes?.length ? "variable" : "simple",
    short_description: p.sd, description: describe(p),
    specifications: (p.specs ?? []).map(([label, value]) => ({ label, value })),
    warranty_text: p.warranty ?? null,
    requires_professional_installation: p.safety ?? false,
    price_mode: "request_quote",
    selling_unit_id: unitId[p.unit ?? "piece"] ?? unitId.piece,
    is_featured: p.featured ?? false, is_new_arrival: p.isNew ?? false,
    status: "draft",
    created_at: new Date(now - (products.length - i) * 60_000).toISOString(),
  }))).select("id, slug"), "insert products");
  const pid: Record<string, string> = Object.fromEntries(prodRows.map((r) => [r.slug, r.id]));

  // 2. categories, aliases, product-level attributes
  must(await sb.from("product_categories").insert(todo.map(({ p, slug }) => ({ product_id: pid[slug], category_id: byPath[p.cat], is_primary: true }))), "product categories");
  const aliasRows = todo.flatMap(({ p, slug }) => [...new Set(p.aka ?? [])].map((alias) => ({
    product_id: pid[slug], alias, kind: /[؀-ۿ]/.test(alias) ? "urdu" : "roman_urdu",
  })));
  if (aliasRows.length) must(await sb.from("product_aliases").insert(aliasRows), "aliases");
  const pavRows = todo.flatMap(({ p, slug }) => Object.entries(p.attrs ?? {}).flatMap(([k, v]) =>
    (Array.isArray(v) ? v : [v]).map((x) => ({ product_id: pid[slug], attribute_id: undefined as unknown as string, k, option_id: optId(k, x) }))));
  if (pavRows.length) {
    const attrRows = must(await sb.from("attributes").select("id, key"), "attr ids");
    const aid = Object.fromEntries(attrRows.map((a) => [a.key, a.id]));
    must(await sb.from("product_attribute_values").insert(pavRows.map(({ k, ...r }) => ({ ...r, attribute_id: aid[k] }))), "product attribute values");
  }

  // 3. variants
  const varRows = todo.flatMap(({ p, i, slug }) => {
    const base = `${SKU_PREFIX}${skuCode(p.name)}-${String(i + 1).padStart(3, "0")}`;
    const rows = p.axes?.length ? p.rows! : [[]];
    return rows.map((r, j) => ({
      product_id: pid[slug],
      sku: rows.length > 1 ? `${base}-${j + 1}` : base,
      name: r.length ? r.map((v, k) => labelFor(p.axes![k], v)).join(" / ") : null,
      selling_unit_id: unitId[p.unit ?? "piece"] ?? unitId.piece,
      track_inventory: false, availability: "made_to_order", is_active: true, is_default: j === 0, sort_order: j + 1,
      _values: r, _axes: p.axes ?? [],
    }));
  });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const inserted = must(await sb.from("product_variants").insert(varRows.map(({ _values, _axes, ...r }) => r)).select("id, sku"), "variants");
  const vid: Record<string, string> = Object.fromEntries(inserted.map((v) => [v.sku, v.id]));
  const attrRows = must(await sb.from("attributes").select("id, key"), "attr ids");
  const aid = Object.fromEntries(attrRows.map((a) => [a.key, a.id]));
  const vavRows = varRows.flatMap((v) => v._axes.map((ax, k) => ({ variant_id: vid[v.sku], attribute_id: aid[ax], option_id: optId(ax, v._values[k]) })));
  for (let i = 0; i < vavRows.length; i += 500) must(await sb.from("variant_attribute_values").insert(vavRows.slice(i, i + 500)), "variant values");

  // 4. publish
  must(await sb.from("products").update({ status: "published" }).in("id", Object.values(pid)), "publish products");
  log(`products: ${prodRows.length} created & published, variants: ${inserted.length}, aliases: ${aliasRows.length}`);
}

const labelMap = new Map(attributes.flatMap((a) => (a.options ?? []).map((o) => [`${a.key}|${o.value}`, o.label ?? o.value])));
function labelFor(axis: string, value: string) {
  return labelMap.get(`${axis}|${value}`) ?? value;
}

/** Make variant options (sizes, types, capacities) searchable via aliases, incl. common spoken synonyms. */
const synonyms: Record<string, string[]> = {
  "1/2 inch": ["half inch", "0.5 inch", "aadha inch", "1/2\""], "3/4 inch": ["0.75 inch", "pona inch", "3/4\""],
  "1 inch": ["1\"", "one inch"], "1.5 inch": ["1-1/2 inch", "dairh inch"], "1/4 inch": ["0.25 inch", "pao inch"],
  "3/8 inch": ["0.375 inch"], "20 mm (1/2 inch)": ["20mm", "1/2 inch", "half inch"], "25 mm (3/4 inch)": ["25mm", "3/4 inch"],
  "32 mm (1 inch)": ["32mm", "1 inch"],
};
async function seedVariantAliases() {
  const starter = must(await sb.from("product_variants").select("product_id").like("sku", `${SKU_PREFIX}%`), "starter variants");
  const ids = new Set(starter.map((r) => r.product_id));
  const slugToId = Object.fromEntries(must(await sb.from("products").select("id, slug"), "slugs").map((p) => [p.slug, p.id]));
  const existing = must(await sb.from("product_aliases").select("product_id, alias"), "aliases");
  const have = new Set(existing.map((a) => `${a.product_id}|${a.alias.toLowerCase()}`));
  const rows: { product_id: string; alias: string; kind: string }[] = [];
  for (const p of products) {
    const id = slugToId[slugify(p.name)];
    if (!id || !ids.has(id) || !p.axes) continue;
    const values = p.axes.flatMap((ax, i) => p.rows!.map((r) => (ax === "fuel_type" || ax === "finish" ? labelFor(ax, r[i]) : r[i])));
    for (const v of [...new Set(values.flatMap((v) => [v, ...(synonyms[v] ?? []), v.replace(/\s+(mm|inch|cm|m)\b/g, "$1")]))]) {
      const k = `${id}|${v.toLowerCase()}`;
      if (have.has(k) || v.length > 120) continue;
      have.add(k);
      rows.push({ product_id: id, alias: v, kind: "english" });
    }
  }
  for (let i = 0; i < rows.length; i += 500) must(await sb.from("product_aliases").insert(rows.slice(i, i + 500)), "variant aliases");
  log(`variant search aliases: ${rows.length} created`);
}

// ---------------------------------------------------------------------------
async function seedServices() {
  const cats = must(await sb.from("service_categories").select("id, slug"), "service categories");
  const catId: Record<string, string> = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
  for (const c of serviceCategories) {
    if (catId[c.slug]) continue;
    catId[c.slug] = must(await sb.from("service_categories").insert({ slug: c.slug, name: c.name, name_ur: c.ur, sort_order: c.sort, status: "published" }).select("id").single(), "service category").id;
  }
  const have = new Set(must(await sb.from("services").select("slug"), "services").map((s) => s.slug));
  const rows = services.filter((s) => !have.has(s.slug)).map((s) => ({
    category_id: catId[s.cat], slug: s.slug, name: s.name, name_ur: s.ur, summary: s.summary, summary_ur: s.summary_ur,
    description: s.description, inspection_requirements: s.inspection, process_steps: s.steps, pricing_mode: "inspection_required",
    pricing_note: "The price depends on the fault and parts needed. You approve the quotation before any work starts.",
    offers_shop_repair: true, offers_home_visit: false, is_safety_critical: s.safety, safety_notice: s.safetyNotice,
    sort_order: s.sort, status: "published",
  }));
  if (rows.length) must(await sb.from("services").insert(rows), "insert services");
  log(`services: ${rows.length} created`);
}

async function seedFaqs() {
  const have = new Set(must(await sb.from("faqs").select("question"), "faqs").map((f) => f.question));
  const rows = faqs.filter((f) => !have.has(f.q)).map((f, i) => ({
    scope: "general", question: f.q, question_ur: f.qUr, answer: f.a, answer_ur: f.aUr, sort_order: i + 1, status: "published",
  }));
  if (rows.length) must(await sb.from("faqs").insert(rows), "insert faqs");
  log(`faqs: ${rows.length} created`);
}

async function seedBlog() {
  const have = new Set(must(await sb.from("blog_posts").select("slug"), "blog").map((p) => p.slug));
  const rows = blogPosts.filter((p) => !have.has(p.slug)).map((p, i) => ({
    slug: p.slug, kind: p.kind, title: p.title, title_ur: p.title_ur, excerpt: p.excerpt, body: p.body,
    status: "published", published_at: new Date(Date.now() - i * 86_400_000).toISOString(),
  }));
  if (rows.length) must(await sb.from("blog_posts").insert(rows), "insert blog posts");
  log(`blog posts: ${rows.length} created`);
}

// ---------------------------------------------------------------------------
async function createPage(p: { slug: string; title: string; template: string; isHome?: boolean; isLegal?: boolean; sections: { type: string; config: Record<string, unknown> }[] }) {
  const lookup = await sb.from("pages").select("id").eq("slug", p.slug).maybeSingle();
  if (lookup.error) throw new Error(`page lookup: ${lookup.error.message}`);
  if (lookup.data) return false;
  const page = must(await sb.from("pages").insert({
    slug: p.slug, title: p.title, template: p.template, is_home: p.isHome ?? false, is_legal: p.isLegal ?? false, status: "draft",
  }).select("id").single(), `page ${p.slug}`);
  must(await sb.from("page_sections").insert(p.sections.map((s, i) => ({ page_id: page.id, type: s.type, config: s.config, sort_order: i, is_visible: true }))), `sections ${p.slug}`);
  must(await sb.rpc("publish_page", { p_page: page.id, p_note: "Starter content" }), `publish ${p.slug}`);
  return true;
}

async function seedPages(byPath: Record<string, string>) {
  let n = 0;
  const home = await createPage({
    slug: "home", title: "Home", template: "landing", isHome: true,
    sections: [
      { type: "hero_banner", config: {
        title: "Hardware, gas stoves & expert stove repair in Township, Lahore",
        title_ur: "ٹاؤن شپ لاہور میں ہارڈویئر، گیس چولہے اور ماہر مرمت",
        subtitle: "Gas stoves, hobs, geysers, heaters and genuine-fit spare parts — plus plumbing, electrical and tools. Request a quote online, no account needed.",
        subtitle_ur: "گیس چولہے، ہوب، گیزر، ہیٹر اور پرزے — ساتھ میں پلمبنگ، الیکٹریکل اور اوزار۔ آن لائن قیمت معلوم کریں۔",
        cta_label: "Browse products", cta_label_ur: "پروڈکٹس دیکھیں", cta_link: "/products",
        secondary_label: "Request a repair", secondary_label_ur: "مرمت کی درخواست", secondary_link: "/repair",
      } },
      { type: "business_highlights", config: { spacing: "sm", items: [
        { icon: "store", title: "Everything in one shop", title_ur: "سب کچھ ایک دکان پر", text: "Stoves, spare parts, plumbing, electrical and tools.", text_ur: "چولہے، پرزے، پلمبنگ، الیکٹریکل اور اوزار۔" },
        { icon: "wrench", title: "Stove & appliance repair", title_ur: "چولہے اور اپلائنس کی مرمت", text: "Request online and track your repair by reference number.", text_ur: "آن لائن درخواست دیں اور ریفرنس نمبر سے ٹریک کریں۔" },
        { icon: "badge", title: "Right part, first time", title_ur: "پہلی بار درست پرزہ", text: "Send a photo or model number and we'll match the part.", text_ur: "تصویر یا ماڈل نمبر بھیجیں، ہم درست پرزہ بتائیں گے۔" },
        { icon: "shield", title: "Safety first with gas", title_ur: "گیس میں حفاظت اوّل", text: "Gas work is fitted and leak-tested by trained hands.", text_ur: "گیس کا کام تربیت یافتہ ہاتھوں سے اور لیک ٹیسٹ کے ساتھ۔" },
      ] } },
      { type: "category_grid", config: { title: "Shop by department", title_ur: "شعبے کے لحاظ سے خریدیں", subtitle: "Everything for the kitchen, home and workshop.", subtitle_ur: "کچن، گھر اور ورکشاپ کے لیے سب کچھ۔", source: "top_level", limit: 12, columns_mobile: 2, columns_tablet: 3, columns_desktop: 4 } },
      { type: "featured_products", config: { title: "Popular products", title_ur: "مقبول پروڈکٹس", limit: 8, background: "surface" } },
      { type: "service_cards", config: { title: "Repair & installation services", title_ur: "مرمت اور تنصیب کی خدمات", subtitle: "Gas stoves, hobs, cooking ranges, geysers and heaters — inspected, quoted and repaired safely.", subtitle_ur: "گیس چولہے، ہوب، کوکنگ رینج، گیزر اور ہیٹر — جانچ، قیمت اور محفوظ مرمت۔", source: "all", limit: 6 } },
      { type: "promo_banner", config: { source: "inline", title: "Can't find a spare part?", title_ur: "پرزہ نہیں مل رہا؟", subtitle: "Send us a photo of the old part or the appliance label — we'll tell you what fits.", subtitle_ur: "پرانے پرزے یا لیبل کی تصویر بھیجیں — ہم بتائیں گے کیا فٹ ہوگا۔", cta_label: "Find a spare part", cta_label_ur: "پرزہ تلاش کریں", cta_link: "/find-a-spare-part" } },
      { type: "product_carousel", config: { title: "Stove spare parts", title_ur: "چولہے کے پرزے", source: "category", category_id: byPath["stove-spare-parts"], limit: 12 } },
      { type: "new_arrivals", config: { title: "New in the shop", title_ur: "دکان میں نیا", limit: 8, background: "surface" } },
      { type: "product_carousel", config: { title: "Everyday hardware", title_ur: "روزمرہ ہارڈویئر", source: "category", category_id: byPath["general-hardware"], limit: 12 } },
      { type: "image_text", config: { title: "About Babar Sheikh Hardware", title_ur: "بابر شیخ ہارڈویئر کے بارے میں", body: aboutBody, cta_label: "Contact us", cta_label_ur: "رابطہ کریں", cta_link: "/contact", background: "surface" } },
      { type: "blog_articles", config: { title: "Guides & safety tips", title_ur: "رہنمائی اور حفاظتی تجاویز", kind: "all", limit: 3 } },
      { type: "faqs", config: { title: "Frequently asked questions", title_ur: "اکثر پوچھے گئے سوالات", limit: 8, background: "surface" } },
      { type: "store_info", config: { title: "Visit the shop", title_ur: "دکان پر تشریف لائیں" } },
      { type: "repair_cta", config: { title: "Gas stove or geyser not working?", title_ur: "گیس چولہا یا گیزر خراب ہے؟", subtitle: "Tell us the problem — you'll get a reference number to track the repair online.", subtitle_ur: "مسئلہ بتائیں — آپ کو ٹریکنگ کے لیے ریفرنس نمبر ملے گا۔", button_label: "Request a repair", button_label_ur: "مرمت کی درخواست" } },
    ],
  });
  if (home) n++;
  if (await createPage({ slug: "about", title: "About Us", template: "default", sections: [
    { type: "image_text", config: { title: "About Babar Sheikh Hardware", title_ur: "بابر شیخ ہارڈویئر کے بارے میں", body: aboutBody, spacing: "lg" } },
    { type: "business_highlights", config: { items: [
      { icon: "store", title: "Hardware & appliances", text: "Stoves, geysers, heaters and thousands of hardware items." },
      { icon: "wrench", title: "Repairs", text: "Gas stove and appliance repairs with online tracking." },
      { icon: "badge", title: "Spare-part matching", text: "Help finding the right replacement part." },
      { icon: "shield", title: "Gas safety", text: "Safety-critical work is done by trained technicians." },
    ] } },
    { type: "store_info", config: {} },
    { type: "repair_cta", config: {} },
  ] })) n++;
  for (const l of legalPages) {
    if (await createPage({ slug: l.slug, title: l.title, template: "legal", isLegal: true, sections: [{ type: "rich_text", config: { body: l.body, spacing: "lg" } }] })) n++;
  }
  log(`pages: ${n} created & published`);
}

// ---------------------------------------------------------------------------
async function seedMenus(byPath: Record<string, string>) {
  const menus = must(await sb.from("menus").select("id, key"), "menus");
  const mid: Record<string, string> = Object.fromEntries(menus.map((m) => [m.key, m.id]));
  const items = must(await sb.from("menu_items").select("menu_id"), "menu items");
  const nonEmpty = new Set(items.map((i) => i.menu_id));
  const svc = must(await sb.from("services").select("id, slug, name, name_ur").order("sort_order"), "services");
  const pages = must(await sb.from("pages").select("id, slug"), "pages");
  const pageId: Record<string, string> = Object.fromEntries(pages.map((p) => [p.slug, p.id]));

  type Item = { label: string; ur?: string; type: string; target?: string; url?: string; mega?: boolean; children?: Item[] };
  async function insertTree(menuKey: string, list: Item[]) {
    if (!mid[menuKey] || nonEmpty.has(mid[menuKey])) return 0;
    let count = 0;
    async function ins(list: Item[], parent: string | null) {
      for (const [i, it] of list.entries()) {
        const row = must(await sb.from("menu_items").insert({
          menu_id: mid[menuKey], parent_id: parent, label: it.label, label_ur: it.ur ?? null, link_type: it.type,
          target_id: it.target ?? null, url: it.url ?? null, sort_order: i + 1, is_mega: it.mega ?? false,
        }).select("id").single(), `menu item ${it.label}`);
        count++;
        if (it.children) await ins(it.children, row.id);
      }
    }
    await ins(list, null);
    return count;
  }
  const catItem = (c: Cat, path: string, depth: number): Item => ({
    label: c.name, ur: c.ur, type: "category", target: byPath[path],
    children: depth < 1 ? (c.children ?? []).map((ch) => catItem(ch, `${path}/${ch.slug}`, depth + 1)) : undefined,
  });
  let n = 0;
  n += await insertTree("main", [
    { label: "Products", ur: "پروڈکٹس", type: "custom", url: "/products", mega: true, children: categories.map((c) => catItem(c, c.slug, 0)) },
    { label: "Spare Parts", ur: "پرزے", type: "custom", url: "/spare-parts" },
    { label: "Repair Services", ur: "مرمت", type: "custom", url: "/services", children: svc.map((s) => ({ label: s.name, ur: s.name_ur ?? undefined, type: "service", target: s.id })) },
    { label: "Find a Spare Part", ur: "پرزہ تلاش کریں", type: "custom", url: "/find-a-spare-part" },
    { label: "Track Repair", ur: "مرمت ٹریک کریں", type: "custom", url: "/track" },
    { label: "Guides", ur: "رہنمائی", type: "custom", url: "/blog" },
    { label: "Contact", ur: "رابطہ", type: "custom", url: "/contact" },
  ]);
  n += await insertTree("footer_1", categories.slice(0, 8).map((c) => ({ label: c.name, ur: c.ur, type: "category", target: byPath[c.slug] })));
  n += await insertTree("footer_2", svc.slice(0, 6).map((s) => ({ label: s.name, ur: s.name_ur ?? undefined, type: "service", target: s.id })));
  n += await insertTree("footer_3", [
    { label: "About us", ur: "ہمارے بارے میں", type: "page", target: pageId.about },
    { label: "Find a spare part", ur: "پرزہ تلاش کریں", type: "custom", url: "/find-a-spare-part" },
    { label: "Track your repair", ur: "مرمت ٹریک کریں", type: "custom", url: "/track" },
    { label: "FAQs", ur: "سوالات", type: "custom", url: "/faqs" },
    { label: "Guides & tips", ur: "رہنمائی", type: "custom", url: "/blog" },
    { label: "Contact", ur: "رابطہ", type: "custom", url: "/contact" },
  ].filter((i) => i.type !== "page" || i.target));
  log(`menu items: ${n} created`);
}

// ---------------------------------------------------------------------------
async function removeProducts() {
  const v = must(await sb.from("product_variants").select("product_id").like("sku", `${SKU_PREFIX}%`), "starter variants");
  const ids = [...new Set(v.map((r) => r.product_id))];
  if (ids.length) must(await sb.from("products").update({ status: "archived" }).in("id", ids), "archive");
  log(`archived ${ids.length} starter products`);
}

async function main() {
  if (process.argv.includes("--remove-products")) return removeProducts();
  await seedSettings();
  const { attrIds, optId } = await seedAttributes();
  const byPath = await seedCategories(attrIds);
  await seedProducts(byPath, optId);
  await seedVariantAliases();
  await seedServices();
  await seedFaqs();
  await seedBlog();
  await seedPages(byPath);
  await seedMenus(byPath);
  console.log("Done.");
}

main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
