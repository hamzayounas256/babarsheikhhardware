# Testing report

_Status as of 2026-12-01. Only things that were actually executed are listed as passed._

## Environment

- Windows 10, Node v24.21.0, npm 11.2.0, Next.js 16.4.6, Vitest 5.1.2, PGlite 0.6.1 (PostgreSQL 17).
- Docker: **not installed** → no local Supabase stack. Hosted Supabase: **not connected** (see PROJECT_STATUS.md).
- Run test commands in **PowerShell**. Under Git Bash on this machine Vitest fails with "failed to find the current suite" even for a trivial test.
- `C:` is full; use `npm_config_cache` / `TEMP` on another drive.

## How the database is tested

`tests/db/harness.ts` boots a fresh in-memory PostgreSQL 17 (PGlite), applies `tests/db/supabase-shim.sql` (roles `anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()`, `auth.role()`, `storage.*`), then applies **every real migration unchanged**. Each test acts as a Supabase role exactly like PostgREST does (`SET LOCAL ROLE` + `request.jwt.claims`) and is rolled back unless it needs committed state.

**This validates SQL, constraints, triggers, functions, grants and RLS semantics on genuine PostgreSQL. It does not validate Supabase Auth, the Storage HTTP API, PostgREST exposure, or multi-connection concurrency.**

## Update — 2026-12-02: admin write flows + speed (production build, live Supabase, installed Chrome)
Tools: `scripts/qa-admin-sweep.mts` (every admin page + linked detail/new pages) and
`scripts/qa-admin-flows.mts` (write flows), run against `next build && next start`.

| Area | Result |
|---|---|
| Admin page sweep | 72/72 pages HTTP 200, no error screens, no browser errors, no failed database requests in the server log |
| Products | create → add priced variant → publish → visible on website with price → edit existing (persists after reload) → archive: PASS |
| Settings, theme (draft + publish), categories (create/delete), menus (add/delete), brands & FAQs (create/edit/delete) | PASS |
| Page builder | add section, draft not public, publish, hide + publish, roll back, edit published page → **first** public visit shows the change, archive: PASS. See limitation below. |
| Repairs | public request → reference + tracking code → admin "Receive & open job" → status update → customer tracking page: PASS |
| Enquiries | public contact → admin status + internal note (persist after reload) → create quotation: PASS |
| Stock | adjustment recorded and shown in movement history: PASS |
| Media, attribute values | upload, add value: PASS |

Defects found and fixed in this pass:
1. **Every product edit page returned 404** — the editor query embedded `related_products`, which has two foreign keys to `products` (ambiguous embed, PGRST201); the page treated the error as "not found". Fixed by naming the FK; the page now throws on query errors instead of 404ing.
2. No visible **Edit** action on the products list — added Edit / View buttons.
3. **Quotations and Invoices list pages crashed** to client rendering (`React.Children.only` in a wrapper that cloned a server-passed client element). Replaced with a serializable `goTo` prop on `ActionButton`.
4. Admin pages logged "Date.now() while prerendering" (Supabase Auth expiry checks running during Partial Prefetching prerenders) — `connection()` added to the cookie-based Supabase client.
5. Failed Supabase requests were silent — all server clients now log `[supabase] <table> -> <status> <code | message>` (no data or secrets).
6. Navigations waited on the server with no feedback — `loading.tsx` added for the admin and the storefront.
7. Speed: all products/categories/services/guides are prerendered at build (was 50 each; now 667 pages); product-page follow-up queries run in parallel; category filter loading reduced from 3 sequential round trips to 1; `vercel.json` pins functions to Singapore next to the database.
8. A "not found" response could be cached for a URL before its page existed — 404s are now request-time and publishing purges the page's exact URLs.

Measured click-to-page (production build on the owner's PC, database in Singapore): product → product 0.2–0.5 s; first (cold) visit to a category 1.6 s, warm ~0.2 s. On Vercel `sin1` the database round trips drop from ~150 ms to a few ms each.

Known limitation: if a page's address was opened in a browser **before** the page existed, the first few seconds of visits after publishing may still show "not found" while the page regenerates; it then serves normally. Pages/products whose address wasn't opened beforehand, and edits to existing pages, show on the first visit.

Not covered by these flows: invoices/payments recording, purchases, staff role assignment, CSV import, forms builder (pages load without errors; save actions not exercised).

## Update — session 2 (live Supabase)

| Check | Result |
|---|---|
| `npm test` (7 files) | **155 passed** (adds admin functions: save_variant, save_product, duplicate_product, dashboard_stats, reorder_rows, media_usage) |
| `tsc --noEmit` / ESLint | 0 errors / 0 problems |
| `next build` (production) | Succeeds |
| Migrations 0001–0013 on live project | Applied via SQL editor; verified 81 tables, RLS on all, exact 14-function anon allow-list, 2 buckets / 6 storage policies, 183 RLS policies |
| `scripts/live-check.ts` against live API | 17/17 pass |
| HTTP route check (prod build) | All public routes 200; `/en/*` → 308 canonical; `/admin`, `/preview/*` → 307 login when signed out; headers present |
| Chrome visual check | Home, products, repair form, Urdu home (rtl), login render correctly with an empty database |
| Responsive (iframe at 320/375/768) | No horizontal overflow on 13 pages |
| Repair form server validation | Per-field accessible errors; no DB write |

Defects found and fixed this session: hosted Supabase forbids `SET pg_trgm.*` in functions (0011 rewritten); staff variant edits failed because a trigger called a revoked internal function (fixed in 0012, caught by a new test); ambiguous PostgREST embeds (`repair_jobs`/`user_roles` → `profiles`); inline function passed to a client component; 20 lint findings (setState in effects) fixed by restructuring; soft-404 investigated (see limitations).

**Not yet tested in a browser:** any signed-in admin flow and any successful public submission (enquiry, repair, contact) — pending approval to create test accounts and temporary data on the live project.

## Results (session 1)

| Command | Result |
|---|---|
| `npm test` | **6 files, 143 tests passed** |
| `npm run typecheck` (`tsc --noEmit`) | 0 errors |
| `npm run lint` | 0 errors, 0 warnings |
| `npm run build` | Succeeds (Next 16.4.6 Turbopack, Cache Components) |
| `npm run db:check` | All 11 migrations apply; 81 public tables |

| Suite | Tests | What it proves |
|---|---|---|
| `env.test.ts` | 2 | Env validation reports missing config, accepts valid config |
| `db-security.test.ts` | 29 | RLS on every table; anon function allow-list; anon cannot read/write private data or costs; role-less sign-ups have no access; role matrix; privilege-escalation blocks; last-owner protection; audit log immutable |
| `db-catalog.test.ts` | 36 | Category nesting/cycles/paths/redirects; SKU & variant-combination uniqueness; price rules; quote-only prices never stored; unit conversion; search incl. Urdu script, Roman Urdu, measurements, typos; filters; same-variant attribute matching; DB pagination/sorting |
| `db-inventory-sales.test.ts` | 26 | Immutable ledger; no negative stock; idempotent movements; reservations; purchase receiving with unit conversion; enquiry price/SKU integrity; duplicate-submission protection; quotations, invoices (atomic stock deduction, frozen prices), payments |
| `db-repairs.test.ts` | 16 | Request creation; hashed tracking token; tracking leaks nothing internal; transitions; technician column/assignment guards; quotation approval; exactly-once part consumption |
| `db-cms.test.ts` | 33 | Draft/publish/revision/rollback; reserved slugs; theme draft vs published; menus (cycles, depth, unsafe URLs, broken refs); locked form fields; testimonial verification; redirect safety; media type/path rules and public-use visibility; rate limiter |

## Defects found by testing and fixed

| # | Found by | Defect | Fix |
|---|---|---|---|
| 1 | catalog tests | Urdu heh `ہ` not folded; look-alike Arabic letters mapped to the wrong canonical forms | Rewrote folding with explicit code points |
| 2 | catalog tests | Misspelling search failed (whole-document trigram similarity vs short query) | Switched to word-similarity with tuned threshold |
| 3 | catalog tests | Attribute filters matched each attribute independently across variants (offered non-existent combinations) | Require a single variant to satisfy all variant-level attributes |
| 4 | catalog tests | A variable product could be published with attribute-less/inconsistent variants | Publish guard |
| 5 | CMS tests | `record "old" has no field "page_id"` — one trigger function shared by two tables broke every publish | Split into two functions |
| 6 | CMS tests | Media path rule accepted a bare `x.png` with no folder | Require `folder/name` form |
| 7 | design review | `auth.uid() IS NULL` was used to mean "trusted server"; anonymous visitors also have a null uid | Added `is_service_context()` keyed on the JWT role; plus EXECUTE revoked from anon |

Several other initial failures were mistakes in the tests themselves (e.g. RLS filters an `UPDATE` to zero rows instead of raising); those were corrected to assert the real outcome.

## NOT yet tested (do not treat as passing)

- Any browser/E2E flow, responsive layouts, RTL, cross-browser, accessibility (axe), Lighthouse performance — no UI exists yet.
- Supabase Auth login/session/recovery, `proxy.ts` behaviour with real sessions.
- Storage policies and uploads (bucket policies are written but unexercised).
- **True concurrency** (parallel connections racing for the last unit of stock, parallel rate-limit hits). The row-lock + post-lock idempotency design must be tested on real Postgres.
- PostgREST direct-API probing with real anon/authenticated JWTs.
- Dependency security audit beyond `npm install` reporting 0 vulnerabilities.

## Verifying a real project (run after `db push`)

```sql
-- every table must have RLS enabled -> expect zero rows
select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- functions callable by anon -> must only be the allow-listed pure/search helpers
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1;
```
