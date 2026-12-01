# PROJECT_STATUS — Babar Sheikh Hardware

_Last updated: 2026-12-01. Read this first when resuming work._

## Summary
Storefront, admin dashboard and database are built and connected to the live Supabase project
(`qoervcphzhbbgkneottv`, "babarsheikhhardware Project"). The database now holds a **starter catalog**
(12 departments / 88 categories up to 3 levels deep, 10 attributes, 172 products, 407 variants, 1,095 search
aliases incl. Roman Urdu/Urdu and size synonyms), 8 repair services, 8 FAQs, 4 guides, 6 published pages
(homepage, About, 4 policy pages marked "under review"), and main/footer menus — all seeded by
`scripts/seed-starter.ts`. The storefront was redesigned (custom illustration set, new header/mega menu,
hero, cards, footer) and an SEO/performance pass was done.

## Status matrix
| Area | Status | Verified how (2026-12-01) |
|---|---|---|
| DB schema, RLS, search (13 migrations) | ✅ | 155/155 Vitest tests pass (PGlite); anon API blocked from `variant_private`, `customers` |
| Starter content in live DB | ✅ | Seed ran; anon `catalog_search` returns results for chulha, چولہا, kabza, pech, geyser, گیزر, tooti, 1/2 inch, half inch, 12mm |
| Storefront design | ✅ | Chrome visual review (desktop); Playwright on installed Chrome: 21 pages × 5 widths (320–1440) all HTTP 200, no horizontal overflow (320px header fixed afterwards); Urdu RTL screenshot checked |
| Product variants | ✅ | Hinge: Black only valid with 4 inch; other sizes disabled; SKU switches |
| Enquiry basket → DB | ✅ | Submitted test enquiry ENQ-2026-000001 in browser; DB row had correct variant/SKU/unit, no client price; test rows deleted |
| Category filters | ✅ | Options now limited to values used by published products in the category subtree |
| Admin while signed in | ✅ (read paths) | Playwright as test administrator: dashboard, products, categories, pages, services, enquiries, stock, settings, menus, theme all 200 with live data; technician redirected to access-denied for settings/staff |
| SEO | ✅ | Self-canonical + hreflang (en/ur/x-default) on all public pages; local-intent titles; HardwareStore (+services catalogue, area served), Product, Service, FAQ, Breadcrumb, Article JSON-LD; `/api/og` share image; optional `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` |
| Performance | ✅ | `next build` OK (347 pages prerendered). Cold mobile (4× CPU, 1.6 Mbps) median LCP: home 2.47 s, product 1.79 s, Urdu home 3.03 s; CLS 0 everywhere. Urdu font no longer preloaded on English pages (−160 KB) |
| Admin write paths (products, settings, theme, categories, menus, brands, FAQs, page builder, repairs, enquiries, stock, media) | ✅ | 2026-12-02: `scripts/qa-admin-flows.mts` 23/24 pass on the production build (the 1 is the documented pre-visited-URL edge case); `scripts/qa-admin-sweep.mts` 72/72 admin pages; see TESTING_REPORT |

## Needs the owner
1. **Owner account**: `npx tsx scripts/create-owner.ts <email> "<name>"` prints a one-time password link (account for codewithhamzayounas@gmail.com was requested).
2. Phone, WhatsApp, opening hours, logo, verified map link (Admin → Settings) — hidden on the site until entered.
3. Review starter products (prices are "on request", availability "Available on order"); add photos/prices.
4. Approve or rewrite the 4 policy pages (they show an "under review" note).
5. Google Business Profile + Search Console (see `docs/LAUNCH_CHECKLIST.md`).
6. Supabase dashboard login in the automation browser loops back to sign-in; work was done via the API key instead. No schema changes were needed.

## Known limitations
- Invoices/payments, purchases, staff role assignment, CSV import and the forms builder load without errors but their save actions were not exercised in a browser.
- Leftover hidden test rows (one archived "E2E Test Burner Cap" with a stock movement, one E2E repair job) need `scripts/e2e-cleanup.sql` in the Supabase SQL editor (history tables are immutable by design).
- `npm run dev` on this PC is slow and memory-hungry (Turbopack, ~3 GB; little page-file space on C:). Judge speed with `npm run build && npm start`.
- Two test auth users (`e2e-admin@…test`, `e2e-technician@…test`) could not be hard-deleted (audit-log references); they have no roles, are deactivated and banned.
- `npm run build` can run out of memory on this machine while the dev server runs; use `NODE_OPTIONS=--max-old-space-size=6144`.
- Unknown URLs return the not-found page with `noindex` but HTTP 200 under Partial Prerendering (framework behaviour).
- Playwright browsers are not downloaded; checks used the installed Chrome (`channel: "chrome"`). Firefox/WebKit not tested.

## Key decisions
- Starter catalog = generic item types only: no brands, prices or stock claims; SKU prefix `BSH-` so it can be archived in one command.
- Illustrations (`src/components/ui/art.tsx`) are picked from category path/product name keywords and are always replaced by real photos when uploaded.
- Variant option values are added as `product_aliases` (kind `english`) so size searches work without a migration.
