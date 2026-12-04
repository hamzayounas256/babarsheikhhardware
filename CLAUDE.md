# CLAUDE.md — Babar Sheikh Hardware

Website, product catalog, CMS and business-management platform for **Babar Sheikh Hardware** (hardware shop, gas-stove/geyser repair; Township, Lahore). One Next.js app + Supabase. No separate backend server. Bilingual: English (default, unprefixed URLs) and Urdu (`/ur/...`, RTL).

> `AGENTS.md` says: **this is not the Next.js you know** (Next 16.4, React 19.3). Before touching framework-sensitive code (caching, routing, proxy, metadata, params), read the relevant guide in `node_modules/next/dist/docs/` (e.g. `01-app/03-api-reference/01-directives/use-cache.md`, `.../03-file-conventions/proxy.md`). Heed deprecation notices.

Read `PROJECT_STATUS.md` first when resuming work (what is done, verified, and still needs the owner). Other docs: `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/SUPABASE_SETUP.md`, `docs/VERCEL_DEPLOYMENT.md`, `docs/ADMIN_USER_GUIDE.md`, `docs/TESTING_REPORT.md`, `docs/LAUNCH_CHECKLIST.md`.

## Stack
Next.js 16 (App Router, **Cache Components** `cacheComponents: true`, `partialPrefetching: true`, Turbopack, `proxy.ts`), React 19, TypeScript strict, Tailwind CSS 4 (tokens in `src/app/globals.css`), Zod 4, Supabase (Postgres 17, Auth, Storage; `@supabase/ssr`), Radix UI + lucide-react, TipTap (rich text), dnd-kit (reordering), react-hook-form, sanitize-html. Tests: Vitest + PGlite (in-memory Postgres). Deploy: Vercel region `sin1` (next to the Supabase DB). Node >= 20.19 (CI uses 24).

## Commands
| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js. Dev (Turbopack) is slow/memory-hungry on the owner's PC; judge speed with `build && start`. If build OOMs: `NODE_OPTIONS=--max-old-space-size=6144`. |
| `npm run lint` / `npm run typecheck` | ESLint (next core-web-vitals + ts) / `tsc --noEmit` |
| `npm test` | Vitest: `tests/unit` + `tests/integration` (155 DB tests). **On Windows run from PowerShell**, Git Bash breaks Vitest here. |
| `npm run db:check` | Applies all migrations to a fresh PGlite DB (`scripts/db-check.ts`) |
| `npm run db:types` | `supabase gen types` → `src/types/database.ts` (**not committed**; the code uses untyped Supabase clients with casts) |
| `npx tsx scripts/seed-starter.ts [--remove-products]` | Idempotent starter catalog/content seed (SKU prefix `BSH-`; never overwrites owner edits) |
| `npx tsx scripts/seed-urdu.ts` | Fills empty Urdu fields of starter content |
| `npx tsx scripts/create-owner.ts <email> "<name>"` | Creates owner (no password), prints one-time set-password link |
| `npx tsx scripts/live-check.ts` | Read-only smoke test of RLS/grants through the real PostgREST API |
| `npx tsx scripts/e2e-users.ts [--delete]` | Creates test staff (`e2e-*@babarsheikhhardware.test`) → `.env.test.local` |
| `npx tsx scripts/qa-admin-sweep.mts` / `qa-admin-flows.mts [products\|cms\|ops]` | Playwright (installed Chrome) QA against a running prod build (`QA_BASE_URL`). Records are named "E2E …"; clean with `scripts/e2e-cleanup.sql` in the Supabase SQL editor. |

CI (`.github/workflows/ci.yml`): `npm ci` → lint → typecheck → test → build (with placeholder Supabase env; the build does not contact Supabase). Branch in use: `staging`.

Env vars (`.env.example`; validated in `src/config/env.ts`): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (server only, bypasses RLS), optional `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `RATE_LIMIT_SALT`. `NEXT_PUBLIC_*` must be referenced statically (`process.env.NEXT_PUBLIC_X`) to be inlined.

## Repository map
```
src/
  proxy.ts                     locale rewrite/redirect + staff session refresh (see "Request flow")
  config/env.ts                Zod env validation (getPublicEnv / getServerEnv)
  app/
    [lang]/                    PUBLIC storefront root layout (lang/dir/theme). en|ur
    (staff)/                   STAFF root layout: /admin, /login, /forgot-password, /reset-password, /auth/confirm, /preview
    api/og, api/search/suggest route handlers
    sitemap.ts robots.ts fonts.ts globals.css
  features/
    public/actions.ts          anonymous Server Actions (enquiry, contact, spare part, repair, tracking, custom forms)
    auth/actions.ts            signIn / signOut / password reset / updatePassword
    admin/                     admin Server Actions + declarative config (see below)
  lib/
    data/public.ts             ALL cached public reads ('use cache' + cacheTag); tags.ts; redirect.ts
    auth/dal.ts                getStaff / requireStaff / requirePermission / authorize / can
    supabase/                  server (user session), public (anon, cacheable), admin (secret key), browser, log-fetch
    security/                  request.ts (rate limit, tokens, file sniffing, sameOrigin), sanitize.ts
    cms/sections.ts            page-builder section registry (27 types)
    settings/schema.ts         business/site/theme Zod schemas, theme→CSS vars, contrast helpers
    i18n/                      config.ts (locales, href, pick), en.ts, ur.ts
    seo/                       alternates.ts (canonical+hreflang), jsonld.ts
    utils/                     cn, csv, format (PKR, Asia/Karachi dates), links (safe links, WhatsApp)
    media.ts                   mediaUrl() for the public `catalog-media` bucket, MEDIA_COLUMNS
  components/
    ui/                        primitives (Button, Field, Card, Badge, MediaImage…), art.tsx (SVG illustration fallbacks)
    layout/                    site-chrome (header/footer/theme/WhatsApp), header-client (search, nav, basket), brand-logo
    storefront/                catalog, listing (URL→query), filters, product-client (variant picker), stores (localStorage basket/compare)
    cms/                       render.tsx (section renderers), hero-slider
    forms/public-forms.tsx     contact, spare part, repair, tracking, basket, custom forms (client)
    admin/                     shell, page/Panel/DataTable, fields (rich text, media picker…), resource-form, ops (ActionButton, LinesEditor)
supabase/migrations/0001–0013  schema, RBAC, CMS, catalog, inventory, sales, repairs, nav/content, RLS, grants/storage, search, admin fns, save_product
scripts/                       seed + ops + QA scripts (see Commands); scripts/seed/*.ts = seed data
tests/                         db/harness.ts + supabase-shim.sql (PGlite), integration/db-*.test.ts, unit/env.test.ts
public/                        brand SVGs (logo variants 01–09)
```
Path alias `@/*` → `src/*`.

## Folder structure (full tree)
```
babarsheikhhardware/
├─ AGENTS.md  CLAUDE.md  README.md  PROJECT_STATUS.md
├─ package.json  next.config.ts  tsconfig.json  eslint.config.mjs  vitest.config.mts  vercel.json
├─ .env.example (real secrets live in git-ignored .env / .env.local / .env.test.local)
├─ .github/workflows/ci.yml
├─ docs/                       ARCHITECTURE, SECURITY, SUPABASE_SETUP, VERCEL_DEPLOYMENT, ADMIN_USER_GUIDE, TESTING_REPORT, LAUNCH_CHECKLIST
├─ public/                     brand SVGs 01–09 (logo variants, monogram, Urdu wordmark, repair-services…)
├─ scripts/
│  ├─ seed-starter.ts  seed-urdu.ts  create-owner.ts  e2e-users.ts  live-check.ts  db-check.ts
│  ├─ qa-admin-flows.mts  qa-admin-sweep.mts  e2e-cleanup.sql
│  └─ seed/  catalog-data.ts  content-data.ts  urdu-content.ts
├─ supabase/migrations/        0001_foundation · 0002_rbac · 0003_cms_core · 0004_catalog · 0005_inventory · 0006_sales
│                              0007_repairs · 0008_content_navigation · 0009_rls · 0010_grants_storage · 0011_catalog_search
│                              0012_admin_functions · 0013_save_product
├─ tests/
│  ├─ setup.ts
│  ├─ db/  harness.ts  fixtures.ts  supabase-shim.sql
│  ├─ unit/  env.test.ts
│  └─ integration/  db-security · db-catalog · db-cms · db-inventory-sales · db-repairs · db-admin  (.test.ts)
└─ src/
   ├─ proxy.ts
   ├─ config/env.ts
   ├─ app/
   │  ├─ fonts.ts  globals.css  robots.ts  sitemap.ts
   │  ├─ api/og/route.tsx   api/search/suggest/route.ts
   │  ├─ [lang]/                         PUBLIC STOREFRONT (root layout)
   │  │  ├─ layout.tsx page.tsx loading.tsx error.tsx not-found.tsx
   │  │  ├─ [...slug]/                   owner CMS pages
   │  │  ├─ products/ (page, [slug]/page+loading)   categories/ (page, [...path])   brands/ (page, [slug])
   │  │  ├─ services/ (page, [slug])   blog/ (page, [slug])   spare-parts/   find-a-spare-part/
   │  │  └─ repair/  track/  basket/  compare/ (page + compare-client)  search/  gallery/  faqs/  contact/
   │  └─ (staff)/                        STAFF AREA (separate root layout)
   │     ├─ layout.tsx
   │     ├─ login/ (page, auth-card, login-forms)  forgot-password/  reset-password/  auth/confirm/route.ts
   │     ├─ preview/pages/[id]/          draft page preview
   │     └─ admin/
   │        ├─ layout.tsx loading.tsx page.tsx (dashboard)  access-denied/  account/  audit/  settings/  theme/  staff/
   │        ├─ products/ (page, product-table, [id]/ page + product-editor)   categories/   attributes/   import-export/
   │        ├─ inventory/ (page, stock-adjust, movements/)   purchases/ (page, purchase-client, [id])
   │        ├─ enquiries/ ([id])   quotations/ ([id])   invoices/ ([id], [id]/print)   repairs/ ([id])
   │        ├─ pages/ (page, new-page, [id]/ page + page-builder)   menus/   media/   forms/ ([id])
   │        ├─ export/[kind]/route.ts    r/[resource]/ (page, [id]/page)   generic resource CRUD
   ├─ features/
   │  ├─ public/actions.ts   auth/actions.ts
   │  └─ admin/  actions · catalog-actions · ops-actions · cms-actions · menu-actions · forms-actions
   │             · settings-actions · staff-actions · import-actions · resources · nav
   ├─ lib/
   │  ├─ auth/dal.ts   data/ (public, tags, redirect)   cms/sections.ts   settings/schema.ts   media.ts
   │  ├─ supabase/ (admin, browser, public, server, log-fetch)   security/ (request, sanitize)
   │  ├─ i18n/ (config, en, ur)   seo/ (alternates, jsonld)   utils/ (cn, csv, format, links)
   └─ components/
      ├─ ui/ (index, art)   layout/ (site-chrome, header-client, brand-logo, scroll-to-top)
      ├─ storefront/ (catalog, catalog-filters, listing, page-header, product-client, stores.ts)
      ├─ cms/ (render, hero-slider)   forms/public-forms.tsx
      └─ admin/ (shell, page, fields, ops, resource-form)
```
Each admin route folder typically holds a server `page.tsx` plus a co-located client component (`*-manager.tsx`, `*-editor.tsx`, `*-client.tsx`) that calls Server Actions from `src/features/admin/`. Generated/ignored: `.next/`, `node_modules/`, `tsconfig.tsbuildinfo`, `next-env.d.ts`, `src/types/database.ts` (from `db:types`).

## Request flow
```
browser ─► proxy.ts ─┬─ /admin|/preview|/login|/forgot-password|/reset-password|/auth  ► refresh Supabase session (getClaims),
                     │                                                                   redirect signed-out /admin|/preview → /login?next=,
                     │                                                                   headers: noindex + Cache-Control: private, no-store
                     ├─ /en/...     ► 308 redirect to unprefixed canonical
                     ├─ /ur/...     ► pass through
                     └─ everything else ► rewrite to /en/<path>   (English URLs are unprefixed: /products → /en/products)
```
- Matcher excludes `api`, `_next/*`, sitemap/robots/manifest and any path with a file extension.
- **Two root layouts** (no shared root): `[lang]/layout.tsx` (storefront: owner theme via `ThemeStyle`, header/footer/WhatsApp float inside `<Suspense>`, maintenance mode gate) and `(staff)/layout.tsx` (fixed accessible styling, independent of owner theme, `noindex`).
- Public pages are cached/prerendered and use only the **anonymous cookie-free client**. Staff pages are dynamic (user session).
- `href(lang, path)` builds locale-aware URLs; **always use it** for internal storefront links. `pick(lang, en, ur)` returns Urdu if present else English.

### Public site routes (`src/app/[lang]/`)
`/` (published CMS homepage, else data-driven fallback) · `/products` · `/products/[slug]` · `/categories` · `/categories/[...path]` (hierarchical, up to 3 levels) · `/brands`, `/brands/[slug]` · `/spare-parts` (products with `product_type=spare_part`) · `/find-a-spare-part` (form) · `/services`, `/services/[slug]` · `/repair` (request form) · `/track` (repair tracking) · `/basket` (enquiry basket) · `/compare` · `/search` (noindex) · `/blog`, `/blog/[slug]` · `/gallery` · `/faqs` · `/contact` · `/[...slug]` (owner-created CMS pages: About, policies, landing pages; slug `forms/<key>` also renders custom form `<key>`). Unknown URLs: `notFoundOrRedirect()` first checks the `redirects` table, else `notFound()`.
Other: `/api/og` (default share image), `/api/search/suggest` (autocomplete via `search_suggestions` RPC), `sitemap.xml`, `robots.txt`.

## Caching model (important)
- Every public read in `src/lib/data/public.ts` is `"use cache"` + `cacheLife("max"|"hours"|"minutes")` + `cacheTag(...)` (tags in `lib/data/tags.ts`: `settings, theme, menus, categories, brands, attributes, products, product:<slug>, services, pages, page:<slug>, content, blog, media, redirects, forms`).
- Cached functions must never touch cookies/headers; they use `createPublicClient()` so RLS guarantees only published data.
- **Every admin mutation must call `updateTag(...)` for the affected tags** (resource configs carry `tags`; bespoke actions call it directly; `invalidate()` helper in `features/admin/actions.ts`). Forgetting this = stale public site.
- `createClient()` (server) calls `connection()` so signed-in work only runs at request time; never use it inside `use cache`. Admin pages wrap async work in `<Suspense>`.
- `generateStaticParams` uses `getStaticSlugs()` (up to 1,000 per type; returns `["__placeholder__"]` when empty because Cache Components needs ≥1 entry). `notFoundOrRedirect` calls `connection()` so 404s are never cached.
- Known quirk: unknown URLs return the not-found page with `noindex` but HTTP 200 under Partial Prerendering.

## Supabase clients (`src/lib/supabase/`)
| File | Use |
|---|---|
| `public.ts` `createPublicClient()` | anon, cookie-free, for cached public reads and public API routes |
| `server.ts` `createClient()` | user session from cookies (RLS as the signed-in user). Server Components/Actions/Route Handlers only, request time |
| `admin.ts` `createAdminClient()` | **secret key, bypasses RLS**, `server-only`. Only after validation + rate limit (public submissions, `consume_rate_limit`, auth admin API, private storage uploads). Never from client code |
| `browser.ts` | publishable key, subject to RLS (rarely used) |
All server clients use `loggingFetch`, which logs failed requests as `[supabase] METHOD table -> status code message` (no row data/secrets). Pages treat errors via `fail()`/throw; watch the server log for these.

## Auth & authorization
- Staff only; **public sign-ups are disabled** (and new users get an inactive profile and no role anyway). No default account; owner created by `scripts/create-owner.ts`.
- `lib/auth/dal.ts` is the only way server code learns the user: `getStaff()` (React `cache`d; `auth.getUser()` + `my_permissions()` + `current_role_key()` RPCs), `requireStaff()` (redirects to `/login`), `requirePermission(...perms)` (page-level, redirects to `/admin/access-denied`), `authorize(...perms)` (Server Actions: returns `{staff}` or `{error}`), `can(staff, ...perms)` (any-of).
- 23 permissions (`Permission` type in dal.ts) — products.manage/view_costs, categories.manage, inventory.view/manage, suppliers.manage, enquiries.view/manage, quotations.manage, sales.manage, customers.manage, repairs.view/manage/work_assigned, cms.manage/publish, media.manage, forms.manage, settings.manage, seo.manage, staff.manage, audit.view, data.export.
- Roles (rank, lower = more powerful): owner 0, administrator 10, manager 20, product_editor / content_editor / inventory_manager 30, technician / customer_support 40. Only strictly lower ranks assignable; no self role change; owner/admin untouchable by admins; last owner protected in SQL.
- Three layers: DB (RLS + grants + SQL permission checks = the real boundary) → server (`requirePermission`/`authorize` on every admin page and action) → UI (hides controls; cosmetic). The proxy redirect is optimistic only.
- Login (`features/auth/actions.ts`): Zod, DB rate limit (10/15 min), generic error text, verifies `is_active_staff` + role else signs out, audit entry, `safeNextPath` for the redirect. Password reset links land on `/auth/confirm` (PKCE `code` or `token_hash`), then `/reset-password`.

## Server Actions: the standard pattern
```ts
"use server";
const auth = await authorize("some.permission");            // 1. permission
if ("error" in auth) return { ok: false, error: auth.error };
const parsed = schema.safeParse(input);                      // 2. Zod
const sb = await createClient();                             // 3. write AS THE USER (RLS enforces again)
const { error } = await sb.from(...)/rpc(...);               //    or an atomic SQL function (save_product, issue_invoice…)
if (error) return { ok: false, error: await friendlyDbError(error) };
await sb.rpc("write_audit", {...});                          // 4. audit
updateTag(TAG.x);                                            // 5. invalidate public caches
return { ok: true };
```
Results are `{ ok: true, ... } | { ok: false, error, fieldErrors? }`. `friendlyDbError` maps Postgres codes (23505 duplicate slug/SKU/signature, 23503 FK, 42501 permission, P0001 raised messages) to owner-friendly text and never leaks internals.

### `src/features/admin/`
- `resources.ts` — **declarative resources** (brands, attribute_groups, appliance_models, suppliers, customers, inventory_locations, service_categories, services, banners, testimonials, faqs, galleries, blog_categories, blog_posts, redirects). Each yields a list page (`/admin/r/[resource]`), create/edit form (`/admin/r/[resource]/[id]`, `ResourceForm`), Zod validation and save/delete via `actions.ts` (`saveResource`, `deleteResource`). Field types: text, textarea, html (sanitized), number, money, boolean, select, relation, media, datetime, slug, url (safe links only), email, phone, steps, media_list. `ur: true` adds a `${name}_ur` column. To add a simple entity: add a resource entry + sidebar item in `nav.ts` (+ DB table/RLS/grants via migration).
- `actions.ts` — resource CRUD, `friendlyDbError`, media library (upload with magic-byte sniffing, allowed JPEG/PNG/WebP/AVIF/GIF/PDF ≤15 MB, **no SVG/HTML**; delete refused while `media_usage` shows references), `reorder`, `invalidate`.
- `catalog-actions.ts` — categories (tree, move, attribute assignment), attributes/options, products (`save_product`, `save_variant`, `duplicate_product` RPCs; media, SEO, bulk status, delete draft).
- `ops-actions.ts` — stock (`record_stock_movement`, reorder thresholds), purchases (`receive_purchase`), enquiries (+notes, signed attachment URLs), quotations/invoices (lines, `reserve_stock`, `issue_invoice`, payments, void), repair jobs (`change_repair_status`, quotations, `approve_repair_quotation`, parts, `consume_repair_part`, photos).
- `cms-actions.ts` — pages, sections, publish/restore revisions (`publish_page`, `restore_page_revision`), pickers. `menu-actions.ts`, `forms-actions.ts`, `settings-actions.ts` (business/site settings, theme draft/publish), `staff-actions.ts` (create staff via auth admin API but role assigned with the caller's session; deactivate; own profile/password), `import-actions.ts` (CSV product import, dry-run, created as drafts).
- `nav.ts` — sidebar groups; items filtered by permission (pages still re-check).

## Admin area (`src/app/(staff)/admin/`)
Dashboard (`dashboard_stats` RPC + computed onboarding checklist) · Enquiries (+ `[id]`) · Quotations · Invoices (+ `[id]`, `[id]/print` printable) · Repairs (+ `[id]`) · Products (list/bulk, 6-tab editor: Details, Variants & prices, Images & files, Specifications, Compatibility & related, SEO) · Categories (tree manager) · Attributes · Import/export (`/admin/export/[kind]` CSV route: products, customers, enquiries, stock — per-kind permission, formula-injection safe, audited) · Inventory (+ movements) · Purchases · Pages (+ `[id]` page builder with draft/publish/rollback/preview at `/preview/pages/[id]`) · Menus · Media · Forms (+ submissions) · `r/[resource]` generic CRUD · Settings · Theme · Staff · Audit log · Account · `access-denied`.
Admin UI conventions: `AdminPage`/`Panel`/`DataTable`/`StatusBadge` (`components/admin/page.tsx`); client widgets run actions via `ActionButton` (pass serializable `goTo`, not cloned elements); `loading.tsx` exists for admin and storefront.

## Domain model (Postgres, 81 tables; see migrations)
- **RBAC/audit (0002)**: `profiles` (inactive by default, created by `handle_new_user` trigger), `roles`, `permissions`, `role_permissions`, `user_roles`, immutable `audit_logs` (only via `write_audit()`).
- **CMS (0003)**: `media`, `site_settings` (`business`, `site` JSON keys), `theme_settings` (draft + published, `publish_theme()`), `pages` / `page_sections` / `page_revisions` (publishing snapshots a revision; public site renders the **published revision snapshot**), `forms`/`form_fields`/`form_submissions`, `seo_metadata` (per entity+locale), `redirects` (auto-created on slug change), `translations`, `rate_limits`.
- **Catalog (0004)**: `units`, `brands`, hierarchical `categories` (path/depth, max 3 levels, `categories_before_write` triggers), `attributes`/`attribute_options`/`category_attributes`, `products` (`product_type`: simple|variable|spare_part|quote_only; `price_mode`: fixed|request_quote; status draft|published|archived; `*_ur` columns), `product_variants` (SKU, retail/discount price, `availability` derived, unique option `signature`), `variant_private` (costs; staff-only), price tiers, `product_aliases` (roman_urdu/urdu/english/misspelling search words), attribute values, media links, `related_products`, `appliance_models` + `product_compatibility`, search triggers.
- **Inventory (0005)**: `inventory_locations`, `inventory_balances` (not client-writable), immutable `inventory_transactions` ledger, `stock_reservations`, suppliers, purchases (draft→received→cancelled). Functions: `record_stock_movement` (idempotency key, row lock, no negative/over-reserved stock), `reserve_stock`, `release_reservation`, `receive_purchase`, `refresh_variant_availability`. Numbering via `next_reference` / `number_sequences`.
- **Sales (0006)**: `customers` (auto-created from enquiries by normalized phone), `enquiries` (type product|spare_part|general|contact; status new→contacted→quoted→won|lost|closed; refs like `ENQ-2026-000001`), items/notes/attachments, `quotations` (draft|sent|accepted|declined|expired|cancelled; frozen once accepted), `invoices` (draft|issued|partially_paid|paid|void; `issue_invoice` deducts stock; frozen once issued), immutable `payments` (no overpayment). `create_enquiry(p jsonb)` is service-role only and re-reads price/SKU/name/status from the DB (never trusts the browser).
- **Repairs (0007)**: `service_categories`, `services`, `repair_statuses` (new_request → received → awaiting_inspection → inspection_completed → quotation_prepared → awaiting_customer_approval → approved → in_progress ⇄ awaiting_spare_parts → quality_safety_check → ready_for_collection → completed; plus cancelled/declined) with an allowed-transition table, `repair_requests` (public; refs `RPR-YYYY-NNNNNN`), `repair_jobs`, history, attachments, repair quotations/items, job parts. Functions: `create_repair_request`, `change_repair_status`, `approve_repair_quotation`, `consume_repair_part`, `track_repair` (whitelisted output; internal notes/diagnosis/technician/contact never returned). Tracking: server generates 256-bit token, DB stores only its SHA-256; lookup = reference + hash.
- **Content/nav (0008)**: `menus` (main, mobile, footer_1..3) / `menu_items` (link types page|category|product|brand|service|blog_post|url; `is_safe_link()`), blog categories/posts (article|buying_guide), banners (scheduled), testimonials (publishing requires `is_verified` AND `consent_obtained`), FAQs (scoped), galleries.
- **RLS/grants/storage (0009–0010)**: RLS on every table (a test fails otherwise); anon gets SELECT only on public tables (column-limited on `products`, `media`, `pages`, `theme_settings`, `page_revisions`, `blog_posts`); function EXECUTE revoked from PUBLIC/anon and granted back individually (exact anon allow-list is tested). Buckets: **`catalog-media`** (public, 15 MB, images+PDF) and **`private-uploads`** (private, 8 MB, customer photos; staff read via signed URLs).
- **Search (0011)**: `normalize_search` (accents, Arabic/Urdu letter variants, fraction/measure folding: "1/2 inch"="half inch"="0.5 inch"), `catalog_search` RPC (filters, sort, pagination in SQL), `search_suggestions`.
- **Admin functions (0012–0013)**: `save_variant`, `save_product`, `duplicate_product`, `dashboard_stats`, `media_usage`, `reorder_rows`, `reorder_product_media`.
- "Trusted context" = `is_service_context()` (JWT role is `service_role` or no JWT), **not** `auth.uid() is null`.
- Migrations are applied **manually** (`supabase db push` / SQL editor), never during a Vercel build. Changes are forward-only: add `0014_*.sql`, never edit applied ones; update `tests/` and the anon function allow-list test if you add functions. Use a separate Supabase project for dev/test; never run tests against production.

## Page builder / CMS
`lib/cms/sections.ts` is the single source of truth for 27 section types (hero_banner, hero_slider, announcement_bar, category_grid/carousel, product_grid/carousel, featured_products, new_arrivals, promo_banner, image_text, rich_text, video, service_cards, brand_showcase, testimonials, faqs, image_gallery, store_info, contact_info, contact_form, repair_cta, general_cta, blog_articles, business_highlights, divider, spacer): each definition drives Zod validation, the auto-generated admin form, and the renderer (`components/cms/render.tsx`). The DB enforces the same type list. **No arbitrary HTML/JS sections**; video embeds are built from a parsed YouTube/Vimeo id. Shared layout fields: background, spacing, columns, anchor. Translatable fields store `${name}_ur`. To add a section type: registry entry + renderer + DB check constraint (new migration).

## Settings & theme
`lib/settings/schema.ts`: `businessSchema` (name, phone, WhatsApp, address, hours, maps, social, logo…), `siteSchema` (announcement, WhatsApp button, **maintenance mode**, `search_engine_visible`, footer, SEO defaults), `themeSchema` (colors as 6-digit hex, radius, fonts manrope|inter|system, scale, container, card style, spacing, header layout). All fields optional/forgiving: **anything unset is hidden on the public site — never invent phone numbers, hours, prices, reviews or claims.** `themeToCss()` emits only validated values as CSS variables (no CSS injection); contrast helpers keep text accessible (`onColor`, `ensureContrastOnWhite`). Components must use design tokens (`bg-navy`, `text-orange-strong`, `text-muted`…), not raw hex. Fonts: Inter, Manrope, Noto Sans Arabic (Urdu; not preloaded).

## i18n
UI strings in `lib/i18n/en.ts` (type source) and `ur.ts` (must mirror the `Dictionary` shape); content has `*_ur` columns (or `_ur` keys in section config). Urdu falls back to English. `dir="rtl"` for Urdu, `formatPKR` renders "Rs 1,200" vs "1,200 روپے". Public form validation messages are bilingual (`MSG` table in `features/public/actions.ts`); DB error text is English-only and is hidden in Urdu. SEO: `seoAlternates()` gives self-canonical + hreflang (en/ur/x-default); `pageMeta(lang, key, path)` uses `dict.seo[key]`.

## Public submissions (anonymous)
`features/public/actions.ts`: Zod (+ honeypot field `website`) → DB-backed `rateLimit(action, limit, window)` (salted-IP-hash key; **fails closed**) → service-role SQL function that re-validates → idempotent via `client_token`. Photos (≤3, ≤5 MB, JPEG/PNG/WebP by magic bytes) go to the private bucket. Repair tracking code travels in the URL **fragment** (`#code=`) and is only POSTed on "Check". The enquiry **basket** and compare list live in `localStorage` (`components/storefront/stores.ts`, keys `bsh.basket.v1`/`bsh.compare.v1`) and are never authoritative: prices/availability are re-read from the DB on submit. Products with no price show "Price on request"; the shop sells by enquiry/quotation (no online checkout/payments).

## SEO
Self-canonical + hreflang on all public pages, local-intent titles, JSON-LD (HardwareStore with service catalogue/area served, Product, Service, FAQ, Breadcrumb, Article — built only from owner-configured facts, no ratings), `/api/og` share image, sitemap (published + indexable content only, with en/ur alternates), robots (disallows admin/api/basket/compare/track/search and sort/page params; fully disallowed if `search_engine_visible` is off). Policy pages show "pending owner review" until approved.

## Security rules to preserve
- Never expose `SUPABASE_SECRET_KEY` or import `lib/supabase/admin.ts` from client code (`server-only`); don't log secrets/row data.
- Never trust client-supplied prices, SKUs, roles or permissions. Costs live only in `variant_private`; stock only in staff tables; the public sees derived `availability`.
- Rich text: `sanitizeHtml` on save **and** on render. Links: `isSafeLink` (mirrors SQL `is_safe_link`). Redirect targets: `safeNextPath`. Uploads: `sniffFile` magic bytes, never browser MIME/filename; SVG/HTML rejected.
- CSV: `toCsv` neutralizes formula injection. Route Handlers that mutate must check `sameOrigin()` (Server Actions have built-in origin checks).
- Financial/audit/ledger tables are immutable by design (issued invoices, accepted quotations, payments, stock transactions, audit logs); fix by adding records, not editing.
- Security headers set in `next.config.ts` (nosniff, SAMEORIGIN, referrer, permissions, HSTS). **CSP is not yet added.** Images are allowed only from the Supabase public storage host.

## Testing
- `tests/db/harness.ts` boots PGlite (Postgres 17 + pg_trgm, unaccent, pgcrypto, citext), applies `tests/db/supabase-shim.sql` (roles, `auth.*`, `storage.*`) and then **every real migration unchanged**. Tests act as `anon`/`authenticated`/`service_role` via `SET LOCAL ROLE` + `request.jwt.claims` and roll back unless state must persist. Files: db-security (RLS everywhere, anon allow-list, privilege escalation), db-catalog, db-cms, db-inventory-sales, db-repairs, db-admin.
- Does NOT cover Supabase Auth, Storage HTTP, PostgREST exposure or multi-connection concurrency. Server Actions/UI are covered only by the Playwright QA scripts (not CI). Playwright uses installed Chrome (`channel: "chrome"`); browsers are not downloaded.
- When changing SQL: add/adjust tests, run `npm test` (PowerShell) and `npm run db:check`.

## Conventions
- TypeScript strict; Zod validates every input boundary; `"use server"` files export only async functions. Use `PageProps<"/route">`/`LayoutProps<...>` helpers; `params`/`searchParams` are Promises (await them).
- Storefront pages: resolve data inside `<Suspense>` boundaries; search-param-dependent content goes in a child awaited under Suspense (see `products/page.tsx`).
- Styling: Tailwind 4 utilities + CSS-variable tokens; `cn()` (clsx + tailwind-merge); `buttonClass()` for link-styled buttons. Accessibility matters (labels, aria-invalid/describedby, reduced-motion, keyboard-operable widgets).
- Money from Postgres `numeric` arrives as strings; convert with `Number()` and format via `formatPKR`. Dates display in `Asia/Karachi`.
- Starter content is generic (no brands/prices/stock claims); SKUs prefixed `BSH-`; illustrations (`components/ui/art.tsx`) are keyword-picked fallbacks replaced by real photos.

## Known limitations / owner to-dos (see PROJECT_STATUS.md, LAUNCH_CHECKLIST.md)
- Not exercised in a browser: invoice/payment save, purchases, staff role assignment, CSV import, forms builder.
- Leftover E2E rows need `scripts/e2e-cleanup.sql`; two deactivated, banned E2E auth users remain.
- If a page URL was visited before the page existed, the first visits after publishing may briefly 404 while it regenerates.
- Owner still to provide: owner account, phone/WhatsApp/hours/logo/map link, real products/prices/photos, approved policy pages, production domain + Supabase redirect URLs + SMTP, commercial Vercel plan, Google Business Profile/Search Console.
- `docs/ENVIRONMENT_VARIABLES.md` is referenced in comments/`.env.example` but does not exist; `docs/SUPABASE_SETUP.md` still says migrations "0001..0011" (there are 13).
