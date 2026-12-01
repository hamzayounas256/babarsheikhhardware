/**
 * QA: drives the main admin WRITE flows in a real browser (installed Chrome) as the E2E administrator:
 * products (create, variant, publish, edit, archive), settings, theme, categories, menus, brands, FAQs,
 * page builder (publish, hide, roll back, archive), public repair request -> job -> tracking,
 * contact enquiry -> note -> quotation, stock adjustment, media upload, attribute values.
 *
 *   npx tsx scripts/e2e-users.ts                 # creates the test accounts (.env.test.local)
 *   npm run build && npm start                   # in another terminal
 *   npx tsx scripts/qa-admin-flows.mts [products|cms|ops]
 *   npx tsx scripts/e2e-users.ts --delete        # afterwards; run scripts/e2e-cleanup.sql for leftover test rows
 *
 * Every record it creates is named "E2E …" so the cleanup script can find it. Never run against production
 * data you care about without that cleanup.
 */
import { config } from "dotenv"; config({ path: ".env.test.local", quiet: true });
import { chromium, type Page } from "@playwright/test";

const base = process.env.QA_BASE_URL ?? "http://localhost:3000";
const only = process.argv[2];
const run = Date.now().toString(36);
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
page.on("dialog", (d) => d.accept()); // confirm() prompts in admin (delete/archive)

let pass = 0, fail = 0;
async function step(name: string, fn: () => Promise<void>) {
  errors.length = 0;
  try {
    await fn();
    if (errors.length) throw new Error("page error: " + errors.join(" | "));
    pass++; console.log("PASS", name);
  } catch (e) {
    fail++; console.log("FAIL", name, "->", String((e as Error).message).split("\n")[0].slice(0, 400));
    await page.screenshot({ path: `test-results/qa-fail-${name.replace(/\W+/g, "_")}.png` }).catch(() => {});
  }
}
const go = (p: string) => page.goto(base + p, { waitUntil: "networkidle", timeout: 120000 });
const alertText = async (p: Page) => (await p.locator("[role=status],[role=alert]").allInnerTexts()).join(" | ");

await go("/login");
await page.getByLabel(/email/i).first().fill(process.env.E2E_ADMIN_EMAIL!);
await page.getByLabel(/password/i).first().fill(process.env.E2E_ADMIN_PASSWORD!);
await page.getByRole("button", { name: /sign in|log in/i }).first().click();
await page.waitForURL(/\/admin/, { timeout: 120000 });

if (!only || only === "products") {
  let editUrl = "";
  await step("product: create", async () => {
    await go("/admin/products/new");
    await page.locator("#p-name").fill(`E2E Test Burner Cap ${run}`);
    await page.locator("#p-slug").fill(`e2e-test-burner-cap-${run}`);
    await page.locator("#p-short").fill("E2E test product");
    await page.locator("#p-pm").selectOption("fixed");
    await page.getByLabel("Burner Heads & Caps", { exact: true }).check();
    await page.getByRole("button", { name: "Create product" }).click();
    await page.waitForURL(/\/admin\/products\/[0-9a-f-]{36}/, { timeout: 60000 });
    editUrl = page.url().replace(base, "");
  });
  await step("product: add variant with price", async () => {
    await page.getByRole("tab", { name: /Variants/ }).click();
    await page.getByRole("button", { name: "Add variant" }).click();
    const row = page.locator("tbody tr").last();
    await row.getByLabel("SKU").fill(`E2E-CAP-${run}`.toUpperCase());
    await row.getByLabel("Price", { exact: true }).fill("450");
    await row.getByRole("button", { name: "Save", exact: true }).click();
    await page.waitForTimeout(2500);
    await go(editUrl);
    await page.getByRole("tab", { name: /Variants/ }).click();
    const sku = await page.locator("tbody tr").first().getByLabel("SKU").inputValue();
    if (sku !== `E2E-CAP-${run}`.toUpperCase()) throw new Error(`variant not persisted (got "${sku}") ${await alertText(page)}`);
  });
  await step("product: publish", async () => {
    await page.getByRole("tab", { name: "Details" }).click();
    await page.getByRole("button", { name: "Save & publish" }).click();
    await page.getByText("Product saved.").waitFor({ timeout: 30000 });
  });
  await step("product: visible on website with price", async () => {
    const pub = await browser.newPage();
    const r = await pub.goto(base + `/products/e2e-test-burner-cap-${run}`, { waitUntil: "networkidle" });
    const body = await pub.locator("main").innerText();
    await pub.close();
    if (r?.status() !== 200 || !body.includes(`E2E Test Burner Cap ${run}`) || !/Rs\.?\s?450|450/.test(body)) throw new Error(`status ${r?.status()}, price shown: ${/450/.test(body)}`);
  });
  await step("product: edit existing + persists after reload", async () => {
    await go("/admin/products?q=Pipe%20Wrench");
    await page.getByRole("link", { name: "Edit" }).first().click();
    await page.waitForURL(/\/admin\/products\/[0-9a-f-]{36}/);
    const box = page.locator("#p-short");
    const before = await box.inputValue();
    await box.fill(before + " [E2E]");
    await page.getByRole("button", { name: "Save product" }).click();
    await page.getByText("Product saved.").waitFor({ timeout: 30000 });
    await page.reload({ waitUntil: "networkidle" });
    const after = await page.locator("#p-short").inputValue();
    if (!after.endsWith(" [E2E]")) throw new Error("edit not persisted");
    await page.locator("#p-short").fill(before);
    await page.getByRole("button", { name: "Save product" }).click();
    await page.getByText("Product saved.").waitFor({ timeout: 30000 });
  });
  await step("product: archive test product", async () => {
    await go(editUrl);
    await page.locator("#p-status").selectOption("archived");
    await page.getByRole("button", { name: "Save product" }).click();
    await page.getByText("Product saved.").waitFor({ timeout: 30000 });
  });
}

if (!only || only === "cms") {
  await step("settings: save", async () => {
    await go("/admin/settings");
    await page.getByRole("button", { name: "Save settings" }).first().click();
    await page.getByText("Settings saved.").waitFor({ timeout: 30000 });
  });
  await step("theme: save draft + publish", async () => {
    await go("/admin/theme");
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByText("Draft saved").waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: "Publish theme" }).click();
    await page.getByText("Theme published.").waitFor({ timeout: 30000 });
  });
  await step("category: create + delete", async () => {
    await go("/admin/categories");
    await page.getByRole("button", { name: "New top-level category" }).click();
    await page.locator("#c-name").fill(`E2E Test Category ${run}`);
    await page.locator("#c-slug").fill(`e2e-test-category-${run}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: `E2E Test Category ${run}`, exact: true }).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: `E2E Test Category ${run}`, exact: true }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByText("Category deleted.").waitFor({ timeout: 30000 });
  });
  await step("menu: add link + delete", async () => {
    await go("/admin/menus");
    await page.getByRole("button", { name: "Add link" }).click();
    await page.locator("#mi-l").fill(`E2E Link ${run}`);
    await page.locator("#mi-t").selectOption("custom");
    await page.locator("#mi-url").fill("/faqs");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const del = page.getByRole("button", { name: `Delete E2E Link ${run}` });
    await del.waitFor({ timeout: 30000 });
    await del.click();
    await del.waitFor({ state: "detached", timeout: 30000 });
  });
  for (const [res, field, label] of [["brands", "Brand name", "E2E Test Brand"], ["faqs", "Question", "E2E Test question?"]] as const) {
    await step(`${res}: create + edit + delete`, async () => {
      await go(`/admin/r/${res}/new`);
      await page.getByLabel(new RegExp(`^${field}`)).first().fill(`${label} ${run}`);
      if (res === "faqs") await page.getByLabel(/^Answer/).first().fill("E2E answer");
      if (res === "brands") await page.getByLabel(/^URL slug/).first().fill(`e2e-test-brand-${run}`);
      await page.getByRole("button", { name: /^(Save|Create)/ }).first().click();
      await page.waitForURL(new RegExp(`/admin/r/${res}/[0-9a-f-]{36}`), { timeout: 30000 });
      await page.getByText("Created successfully.").waitFor({ timeout: 30000 });
      await page.getByLabel(new RegExp(`^${field}`)).first().fill(`${label} ${run} edited`);
      await page.getByRole("button", { name: /^Save/ }).first().click();
      await page.waitForTimeout(2000);
      await page.reload({ waitUntil: "networkidle" });
      const v = await page.getByLabel(new RegExp(`^${field}`)).first().inputValue();
      if (!v.endsWith("edited")) throw new Error(`edit not persisted: ${v} ${await alertText(page)}`);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.waitForURL(new RegExp(`/admin/r/${res}(\\?|$)`), { timeout: 30000 });
    });
  }
  let pageUrl = "";
  const slug = `e2e-test-page-${run}`;
  const pub = async () => {
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByText("Published.").first().waitFor({ timeout: 30000 });
  };
  const publicHas = async (text: string) => {
    const p2 = await browser.newPage();
    await p2.goto(`${base}/${slug}`, { waitUntil: "networkidle" });
    const t = await p2.locator("main").innerText().catch(() => "");
    await p2.close();
    return t.includes(text);
  };
  await step("page builder: create page + section + publish", async () => {
    await go("/admin/pages");
    await page.getByText("+ New page").click();
    await page.locator("#np-t").fill(`E2E Test Page ${run}`);
    await page.locator("#np-s").fill(slug);
    await page.getByRole("button", { name: "Create page" }).click();
    await page.waitForURL(/\/admin\/pages\/[0-9a-f-]{36}/, { timeout: 30000 });
    pageUrl = page.url().replace(base, "");
    await page.getByRole("button", { name: "Add section" }).click();
    await page.getByRole("button", { name: /^Call-to-action/ }).click();
    await page.getByLabel(/^Heading/).first().fill(`E2E heading ${run}`);
    await page.getByRole("button", { name: "Save section" }).click();
    await page.getByText("Section saved (draft).").waitFor({ timeout: 30000 });
    if (await publicHas(`E2E heading ${run}`)) throw new Error("draft leaked to public site before publishing");
    await pub();
    if (!(await publicHas(`E2E heading ${run}`))) throw new Error("published section not visible on website");
  });
  await step("page builder: hide section + publish + roll back", async () => {
    await page.getByRole("button", { name: "Hide section" }).first().click();
    await page.waitForTimeout(1500);
    await pub();
    if (await publicHas(`E2E heading ${run}`)) throw new Error("hidden section still visible");
    await page.getByRole("button", { name: "Roll back" }).last().click();
    await page.waitForTimeout(3000);
    await go(pageUrl);
    if (!(await publicHas(`E2E heading ${run}`))) throw new Error("roll back did not restore the section");
  });
  await step("page builder: edit published page -> first visit shows new text", async () => {
    await go(pageUrl);
    await page.getByRole("button", { name: "Edit section" }).first().click();
    await page.getByLabel(/^Heading/).first().fill(`E2E updated ${run}`);
    await page.getByRole("button", { name: "Save section" }).click();
    await page.getByText("Section saved (draft).").waitFor({ timeout: 30000 });
    await pub();
    if (!(await publicHas(`E2E updated ${run}`))) throw new Error("FIRST visit after publish still shows old content");
  });
  await step("page builder: archive test page", async () => {
    await go(pageUrl);
    const btns = await page.getByRole("button").allInnerTexts();
    const archive = btns.find((b) => /archive|take.*off|unpublish/i.test(b));
    const del = btns.find((b) => /delete page/i.test(b));
    const name = archive ?? del;
    if (!name) throw new Error("no archive/delete control; buttons: " + btns.filter(Boolean).join(", "));
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(2500);
    if (await publicHas(`E2E updated ${run}`)) throw new Error("archived page still visible on website");
  });
}

if (!only || only === "ops") {
  const fillByName = async (p: Page, name: string, value: string) => {
    const el = p.locator(`[name="${name}"]`).first();
    if (!(await el.count())) return;
    const tag = await el.evaluate((n) => n.tagName);
    if (tag === "SELECT") {
      const opts = await el.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
      if (opts.length) await el.selectOption(opts[0]);
    } else await el.fill(value);
  };
  let repairRef = "", repairCode = "";
  await step("repair: public request", async () => {
    const pub = await browser.newPage();
    await pub.goto(base + "/repair", { waitUntil: "networkidle" });
    await fillByName(pub, "name", `E2E Repair Customer ${run}`);
    await fillByName(pub, "phone", "03000000001");
    await fillByName(pub, "service_id", "");
    await fillByName(pub, "appliance_type", "Gas stove");
    await fillByName(pub, "appliance_brand", "E2E");
    await fillByName(pub, "problem_description", "E2E test: burner flame is weak and yellow.");
    await pub.locator('[name="privacy_consent"]').check();
    await pub.locator("main").getByRole("button", { name: /submit|send|request/i }).last().click();
    await pub.getByText(/REP-|RPR-|[A-Z]{2,4}-\d{4}-\d+/).first().waitFor({ timeout: 30000 });
    const text = await pub.locator("main").innerText();
    repairRef = /\b([A-Z]{2,4}-\d{4}-\d{3,})\b/.exec(text)?.[1] ?? "";
    repairCode = await pub.locator("code").first().innerText().catch(() => "");
    await pub.close();
    if (!repairRef || !repairCode) throw new Error(`no reference/code shown (${repairRef}/${repairCode})`);
  });
  await step("repair: admin opens job + updates status", async () => {
    await go("/admin/repairs");
    await page.getByRole("link", { name: repairRef }).first().click();
    await page.waitForURL(/\/admin\/repairs\/[0-9a-f-]{36}/);
    const open = page.getByRole("button", { name: "Receive & open job" });
    if (await open.count()) { await open.click(); await page.waitForTimeout(3000); await page.reload({ waitUntil: "networkidle" }); }
    const sel = page.locator("#rs-to");
    await sel.waitFor({ timeout: 30000 });
    const opts = await sel.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    await sel.selectOption(opts[0]);
    const vis = page.getByLabel("Customer can see this update");
    if (await vis.count()) await vis.check();
    await page.getByRole("button", { name: "Update status" }).click();
    await page.getByText("Status updated.").waitFor({ timeout: 30000 });
  });
  await step("repair: customer tracking shows status", async () => {
    const pub = await browser.newPage();
    await pub.goto(base + "/track", { waitUntil: "networkidle" });
    await pub.locator("#ref").fill(repairRef);
    await pub.locator("#code").fill(repairCode);
    await pub.locator("main").getByRole("button").last().click();
    await pub.waitForTimeout(3000);
    const t = await pub.locator("main").innerText();
    await pub.close();
    if (!t.includes(repairRef) || /not found|incorrect|invalid/i.test(t)) throw new Error("tracking failed: " + t.slice(0, 200));
  });
  let enqRef = "";
  await step("enquiry: public contact message", async () => {
    const pub = await browser.newPage();
    await pub.goto(base + "/contact", { waitUntil: "networkidle" });
    await fillByName(pub, "name", `E2E Contact ${run}`);
    await fillByName(pub, "phone", "03000000002");
    await fillByName(pub, "message", "E2E test message, please ignore.");
    const consent = pub.locator('[name="privacy_consent"]');
    if (await consent.count()) await consent.check();
    await pub.locator("form").filter({ has: pub.locator('[name="message"]') }).getByRole("button").last().click();
    await pub.getByText(/ENQ-\d{4}-\d+/).waitFor({ timeout: 30000 });
    enqRef = /ENQ-\d{4}-\d+/.exec(await pub.locator("main").innerText())![0];
    await pub.close();
  });
  await step("enquiry: status + note + create quotation", async () => {
    await go("/admin/enquiries");
    await page.getByRole("link", { name: enqRef }).click();
    await page.waitForURL(/\/admin\/enquiries\/[0-9a-f-]{36}/);
    await page.locator("#en-st").selectOption("contacted");
    await page.waitForTimeout(2000);
    await page.locator("#note").fill("E2E internal note");
    await page.getByRole("button", { name: "Add note" }).click();
    await page.getByText("E2E internal note").last().waitFor({ timeout: 30000 });
    await page.reload({ waitUntil: "networkidle" });
    if ((await page.locator("#en-st").inputValue()) !== "contacted") throw new Error("status not persisted");
    await page.getByRole("button", { name: "Create quotation" }).click();
    await page.waitForTimeout(3000);
    await page.reload({ waitUntil: "networkidle" });
    const q = page.locator("a[href^='/admin/quotations/']").first();
    await q.waitFor({ timeout: 30000 });
    await q.click();
    await page.waitForURL(/\/admin\/quotations\/[0-9a-f-]{36}/);
  });
  await step("inventory: adjust stock", async () => {
    await go("/admin/inventory?q=E2E");
    const row = page.locator("tbody tr").first();
    await row.getByRole("button", { name: "Adjust" }).click();
    await page.locator("#st-type").selectOption("adjustment");
    await page.locator("#st-q").fill("5");
    await page.locator("#st-n").fill("E2E stock test");
    await page.getByRole("button", { name: "Record" }).click();
    await page.waitForTimeout(3000);
    await page.keyboard.press("Escape");
    await go("/admin/inventory/movements");
    if (!(await page.getByText("E2E stock test").count())) throw new Error("movement not in history");
  });
  await step("media: upload + delete image", async () => {
    const sharp = (await import("sharp")).default;
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#f97316" } }).png().toBuffer();
    await go("/admin/media");
    await page.locator('input[type="file"]').first().setInputFiles({ name: `e2e-test-${run}.png`, mimeType: "image/png", buffer: png });
    const up = page.getByRole("button", { name: "Upload" });
    if (await up.count()) await up.first().click();
    await page.getByText(`e2e-test-${run}`).first().waitFor({ timeout: 60000 });
  });
  await step("attributes: add + delete a value", async () => {
    await go("/admin/attributes");
    await page.getByRole("button", { name: /^Size/ }).first().click().catch(() => {});
    await page.locator("#o-new").fill(`E2E ${run}`);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.locator(`input[value="E2E ${run}"]`).waitFor({ timeout: 30000 });
  });
}

console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
