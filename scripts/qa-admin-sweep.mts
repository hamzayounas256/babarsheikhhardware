/**
 * QA: opens every admin sidebar page plus the first detail/edit/new pages linked from each list, as the
 * E2E administrator, and reports HTTP status, error screens and browser errors. Read-only.
 *   npx tsx scripts/e2e-users.ts && npx tsx scripts/qa-admin-sweep.mts
 */
import { config } from "dotenv"; config({ path: ".env.test.local", quiet: true });
import { chromium, type Page } from "@playwright/test";
const base = process.env.QA_BASE_URL ?? "http://localhost:3000";
const routes = ["/admin", "/admin/enquiries", "/admin/quotations", "/admin/invoices", "/admin/r/customers", "/admin/repairs", "/admin/r/services", "/admin/r/service_categories", "/admin/products", "/admin/categories", "/admin/attributes", "/admin/r/brands", "/admin/r/appliance_models", "/admin/import-export", "/admin/inventory", "/admin/inventory/movements", "/admin/purchases", "/admin/r/suppliers", "/admin/r/inventory_locations", "/admin/pages", "/admin/menus", "/admin/media", "/admin/r/banners", "/admin/r/testimonials", "/admin/r/faqs", "/admin/r/galleries", "/admin/r/blog_posts", "/admin/r/blog_categories", "/admin/forms", "/admin/r/redirects", "/admin/settings", "/admin/theme", "/admin/staff", "/admin/audit", "/admin/account"];
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errs: string[] = [];
page.on("pageerror", (e) => errs.push("pageerror: " + e.message.slice(0, 200)));
page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 900)); });
await page.goto(base + "/login", { waitUntil: "networkidle" });
await page.getByLabel(/email/i).first().fill(process.env.E2E_ADMIN_EMAIL!);
await page.getByLabel(/password/i).first().fill(process.env.E2E_ADMIN_PASSWORD!);
await page.getByRole("button", { name: /sign in|log in/i }).first().click();
await page.waitForURL(/\/admin/, { timeout: 120000 });

async function check(p: Page, url: string) {
  errs.length = 0;
  const r = await p.goto(base + url, { waitUntil: "networkidle", timeout: 180000 }).catch((e) => { errs.push("nav: " + e.message); return null; });
  const text = (await p.locator("body").innerText().catch(() => "")).slice(0, 4000);
  const bad = /could not be found|Unhandled Runtime Error|Something went wrong|Application error|Error:/i.exec(text)?.[0];
  const h1 = (await p.locator("h1").first().textContent().catch(() => ""))?.trim();
  const status = r?.status();
  const ok = status === 200 && !bad && !errs.length;
  console.log(ok ? "OK  " : "FAIL", String(status).padEnd(4), url.padEnd(60), "|", h1?.slice(0, 40), bad ? `| ${bad}` : "", errs.length ? `| ${errs.slice(0, 2).join(" ; ")}` : "");
  return ok;
}
const seen = new Set<string>();
for (const r of routes) {
  await check(page, r);
  const links = await page.$$eval("main a[href^='/admin/']", (as) => as.map((a) => a.getAttribute("href")!));
  const detail = links.filter((h) => /\/(new|[0-9a-f]{8}-[0-9a-f-]{27})(\/|$|\?)/.test(h) && h.startsWith(r === "/admin" ? "/admin/" : r));
  const picks = [...new Set(detail)].filter((h) => !seen.has(h)).slice(0, 3);
  for (const d of picks) { seen.add(d); await check(page, d); }
}
await browser.close();
