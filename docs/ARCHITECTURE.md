# Architecture

Next.js 16 (App Router, Cache Components, Partial Prefetching, React 19, TypeScript strict) + Supabase (Postgres, Auth, Storage). No separate backend server.

## Request flow
```
browser ──► proxy.ts ──► /[lang]/... storefront (cached, anon)      ──► Supabase (anon key, RLS: published only)
                     └─► (staff) /admin, /login, /preview (dynamic) ──► Supabase (user session, RLS + permissions)
public forms ──► Server Actions (Zod, honeypot, DB rate limit) ──► service-role-only SQL functions
```
- **proxy.ts** rewrites unprefixed English URLs to `/en/...` (Urdu lives at `/ur/...`), redirects `/en/...` to the canonical URL, and refreshes the auth session only on staff routes (public pages stay cacheable).
- **Two root layouts**: `src/app/[lang]/layout.tsx` (storefront, `lang`/`dir`, owner theme) and `src/app/(staff)/layout.tsx` (admin, fixed accessible styling).

## Layers
| Folder | Role |
|---|---|
| `src/lib/data/public.ts` | All public reads. Anonymous cookie-free client inside `'use cache'` + `cacheTag`. |
| `src/lib/data/tags.ts` | Cache tags; admin actions call `updateTag()` after writes. |
| `src/lib/auth/dal.ts` | `getStaff` / `requirePermission` / `authorize` — the only way server code learns the user. Uses `auth.getUser()` and `my_permissions()` from the DB. |
| `src/lib/supabase/*` | `server` (user session), `public` (anon, cacheable), `admin` (secret key, server-only), `browser`. |
| `src/lib/cms/sections.ts` | Page-builder registry: 27 section types → Zod schemas, admin forms and renderers. |
| `src/lib/settings/schema.ts` | Business/site settings and theme (validated → CSS variables, no arbitrary CSS). |
| `src/lib/security/*` | Sanitizer (rich text), rate limiting, file sniffing, tokens. |
| `src/features/public/actions.ts` | Anonymous submissions (enquiry basket, contact, spare part, repair request, tracking, custom forms). |
| `src/features/admin/*` | Admin Server Actions (resources, catalog, ops, CMS, menus, staff, forms, import). |
| `src/components/*` | UI primitives, storefront, CMS renderer, admin widgets. |
| `supabase/migrations` | 13 SQL migrations: schema, triggers, functions, RLS, grants, storage, search. |

## Security model (summary — see SECURITY.md)
1. Database: RLS on every table, least-privilege grants, permission checks in SQL, immutable ledgers, atomic functions.
2. Server: every admin page/action calls `requirePermission`/`authorize`; public writes go through validated, rate-limited service functions.
3. UI: hides what a role cannot use (cosmetic only).

## Caching
Public data uses `cacheLife('max'|'hours')` with tags (`products`, `product:<slug>`, `categories`, `pages`, `page:<slug>`, `settings`, `theme`, `menus`, …). Every admin mutation invalidates the relevant tags with `updateTag`, so changes are visible immediately. Nothing user-specific is ever cached on the server; staff pages are dynamic and `Cache-Control: private, no-store`.

## i18n
UI strings in `src/lib/i18n/{en,ur}.ts`; business content has `*_ur` columns (catalog) or Urdu fields in page sections. Urdu falls back to English when not provided. `dir="rtl"` for Urdu.
