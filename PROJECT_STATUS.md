# PROJECT_STATUS — Babar Sheikh Hardware

_Last updated: 2026-12-01. Read this first when resuming work._

## Summary
The application is **built end-to-end and connected to the live Supabase project** (`qoervcphzhbbgkneottv`). The database has all 13 migrations. The storefront and the full admin dashboard compile, pass typecheck/lint, and the production build succeeds. **Write-path browser testing (admin flows, form submissions) has NOT been done yet** — it needs the owner's approval to create test accounts and temporary test data in the live project (see *Blocked*).

## Status matrix
| Area | Implemented | Verified how |
|---|---|---|
| DB schema, RLS, grants, storage, search (13 migrations) | ✅ | 155 automated tests on Postgres 17 (PGlite) **and** applied to live Supabase; live checks: RLS on all 81 tables, exact anon function allow-list, buckets/policies |
| Live security via real API (anon key) | ✅ | `scripts/live-check.ts`: 17/17 pass (anon blocked from every private table and server-only function) |
| Supabase Auth hardening | ✅ | Public sign-ups disabled; `http://localhost:3000/**` redirect URL added |
| Storefront (home, products, filters, categories, brands, spare parts, product page w/ variants, compare, basket, search+autocomplete, services, repair request, tracking, spare-part finder, contact, blog, FAQs, gallery, CMS pages, 404/error, sitemap, robots) | ✅ | Prod build; all routes return expected status; visual check in Chrome (empty DB); Urdu RTL verified; no horizontal overflow at 320/375/768px on 13 pages; server validation of repair form verified |
| Admin: dashboard, settings, theme, media, categories, attributes, brands, products+variants, inventory, purchases, suppliers, enquiries, quotations, invoices+payments+print, customers, repairs, services, pages builder+preview+revisions, menus, banners, testimonials, FAQs, galleries, blog, forms, redirects, staff, audit, account, CSV import/export | ✅ | Typecheck + lint + build; `/admin` and `/preview` redirect to login when signed out. **Not exercised in a browser while signed in** |
| i18n (English/Urdu, RTL) | ✅ | Verified rendering, `lang`/`dir`, localized links |
| SEO (metadata, canonical, sitemap, robots, JSON-LD Product/Breadcrumb/LocalBusiness/FAQ/Article, redirects) | ✅ | Build + HTTP checks |
| Security headers | ✅ | Verified on responses (nosniff, frame, referrer, permissions, HSTS; no X-Powered-By) |

## Blocked — needs the owner
1. **Permission to run write-path E2E tests on the live project.** Creating dedicated test staff accounts (`scripts/e2e-users.ts`, `.test` emails, random passwords kept in git-ignored `.env.test.local`) was blocked pending your approval. Running scenarios A–D also writes temporary test data, which `scripts/e2e-cleanup.sql` removes afterwards. Alternative: create a separate free Supabase project for testing.
2. **Owner account**: create it yourself (Auth → Users → Add user) and run the SQL in `docs/SUPABASE_SETUP.md` §4.
3. **Disk space on C:** is 0 MB. npm/temp are redirected to `E:\_npm_cache` / `E:\_tmp`.
4. **`.git` and `.github` folders disappeared** during the session (not deleted by any command I ran). Source is intact. Run `git init` when ready; CI file was recreated.
5. Playwright browsers not downloaded (download needs approval); automated axe/Lighthouse/cross-browser runs pending.

## Known limitations
- Unknown URLs return the not-found page with `noindex` but HTTP **200** (Next.js streams the static shell first under Partial Prerendering — documented framework behaviour). Items listed in `generateStaticParams` and build-time placeholders return true 404s.
- PGlite tests are single-connection: true concurrent stock races are covered by row locks + post-lock idempotency but not load-tested.
- Repair quotations are approved by staff on the customer's behalf (phone/WhatsApp/in person); there is no online approval button for customers.
- Custom-form file uploads are not supported (built-in repair/spare-part forms support photos).
- Product CSV import creates simple products (one SKU each) as drafts; variants are added in the editor.

## Next steps
1. Owner approves test accounts + temporary data (or provides a test project) → write Playwright scenarios A–D, run, then cleanup.
2. Download Playwright browsers (Chromium/Firefox/WebKit) → axe + responsive screenshots + Lighthouse.
3. Owner enters real business data, products and policies; follow `docs/LAUNCH_CHECKLIST.md`.
