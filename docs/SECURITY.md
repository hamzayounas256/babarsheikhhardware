# Security model

Describes what is **implemented**. "Verified" means covered by an executed automated test (see TESTING_REPORT.md); the rest is implemented but unverified.

## Layers

1. **Database (primary boundary)** — verified on PostgreSQL 17
   - RLS enabled on every `public` table; a test fails if any table lacks it. Tables with no policy (`rate_limits`, `number_sequences`) deny every client.
   - Grants are least-privilege: all default grants are revoked; anon gets `SELECT` only on public tables (column-limited for `products`, `media`, `pages`, `theme_settings`, `page_revisions`, `blog_posts`); `authenticated` writes only where a policy exists; sensitive columns (`profiles.is_active`, `inventory_balances.quantity`) are not client-writable.
   - Every function's `EXECUTE` is revoked from `PUBLIC`/`anon` and granted back individually. A test asserts the exact set anon can run.
   - Permissions are computed in SQL (`has_permission`) from the caller's active profile + role; client claims are never trusted.
   - "Trusted context" is `is_service_context()` (JWT role = `service_role` or no JWT), **not** `auth.uid() IS NULL` (anonymous visitors also have no uid).
2. **Server (Next.js)** — implemented, not yet exercised end-to-end
   - Zod validation, DB-backed rate limiting, then service-role-only RPCs for public submissions.
   - `server-only` guards the privileged client at build time; the secret key is read only in `src/lib/supabase/admin.ts`.
   - `proxy.ts` refreshes sessions and redirects unauthenticated `/admin` requests (optimistic only; not the boundary).
3. **UI** — hiding controls is cosmetic only.

## Specific protections

| Threat | Protection | Verified |
|---|---|---|
| Public sign-up becoming staff | New users get inactive profile + no role; role grants need `staff.manage` | ✔ |
| Privilege escalation | No self role change; only strictly-lower ranks assignable; owner/admin untouchable by admins; last owner protected even from SQL | ✔ |
| Leaking costs/stock via REST API | Costs in `variant_private`; stock only in staff-only tables; public sees derived `availability` only; quote-only products store no price | ✔ |
| Trusting browser prices | `create_enquiry` re-reads price/SKU/name/status from DB | ✔ |
| Duplicate submissions / double stock deduction | Client tokens; stock idempotency keys checked after taking the row lock | ✔ (sequential) |
| Guessable repair tracking | DB stores only a SHA-256 hash; lookup needs reference + matching hash; tracking output is a whitelist (internal notes, diagnosis, technician, contact data never returned) | ✔ (DB side). The server code that generates the 256-bit random token and hashes it is **not written yet** |
| Stock corruption | Immutable ledger; balances only via functions; no negative/over-reserved stock | ✔ |
| Financial tampering | Issued invoices/accepted quotations frozen; payments immutable; overpayment rejected | ✔ |
| Unsafe links / open redirect | `is_safe_link()` allow-list for menus/banners; redirect targets limited to `/path` or `https://` | ✔ |
| Malicious uploads | Media table allows only JPEG/PNG/WebP/AVIF/GIF/PDF, size caps, folder/lowercase paths without `..`; **SVG & HTML rejected**; bucket MIME allow-lists | ✔ (DB rules) / ✘ (Storage API upload path untested) |
| Draft/unpublished leaks | Public policies require published state; draft images not enumerable (`media_is_public`) | ✔ |
| Unpublished testimonials/fake reviews | Publishing requires `is_verified` AND `consent_obtained` | ✔ |
| Audit tampering | `audit_logs` immutable; only written by `write_audit()` | ✔ |
| XSS in rich text | Sanitization (sanitize-html) on save and on render — **not implemented yet** | ✘ |
| CSRF | Server Actions' built-in origin checks; Route Handlers must verify Origin — **not implemented yet** | ✘ |
| Security headers | Set in `next.config.ts` (nosniff, frame, referrer, permissions, HSTS); **CSP not yet added** | ✘ (unchecked) |

## Operating rules

- Disable public signups in Supabase Auth (docs/SUPABASE_SETUP.md).
- The secret key bypasses RLS: server-only, narrowly used, never logged.
- Do not run tests against the production project.
- Rotate keys if they were ever pasted into chat, a ticket, or a commit.
