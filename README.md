# Babar Sheikh Hardware

Website, product catalog, CMS and business-management platform for Babar Sheikh Hardware (opposite Azeem Sports, Township, Lahore) — Next.js 16 + Supabase.

**Status:** storefront, admin dashboard and database are built and connected to the live Supabase project, with a starter catalog of 172 products. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for exactly what is done, verified and still needs the owner.

## Quick start

```bash
npm install
cp .env.example .env.local      # then fill in your Supabase values
npm run dev                     # http://localhost:3000
```

Supabase setup: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## Content and accounts

| Command | What it does |
|---|---|
| `npx tsx scripts/seed-starter.ts` | Adds the starter catalog (categories, attributes, ~170 products, services, FAQs, guides, pages, menus) to the project in `.env.local`. Safe to re-run: it only creates what is missing and never overwrites owner edits. |
| `npx tsx scripts/seed-starter.ts --remove-products` | Archives every starter product (SKUs beginning `BSH-`), e.g. once the real catalog is entered. |
| `npx tsx scripts/create-owner.ts you@example.com "Your Name"` | Creates the owner account (no password), gives it the Owner role and prints a one-time link to set the password. |

Starter products are generic item types with **no prices, brands or stock claims** ("Price on request", "Available on order"). The owner adds real prices, photos and stock in **Admin → Products**.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: unit + database integration tests |
| `npm run db:check` | Apply every migration to a fresh in-memory Postgres (PGlite) |
| `npm run db:types` | Generate `src/types/database.ts` from the linked Supabase project |

On Windows run `npm test` from **PowerShell** (Git Bash breaks Vitest on this setup). If `npm run build` runs out of memory, close the dev server first or run `NODE_OPTIONS=--max-old-space-size=6144 npm run build`.

## Documentation

- [PROJECT_STATUS.md](PROJECT_STATUS.md) — progress, blockers, decisions, next steps
- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) — project setup, migrations, owner provisioning
- [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md) — going live on babarsheikhhardware.pk
- [docs/ADMIN_USER_GUIDE.md](docs/ADMIN_USER_GUIDE.md) — how the owner runs the site
- [docs/SECURITY.md](docs/SECURITY.md) — security model
- [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) — what was actually tested and the results
- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) — what must be done before launch

## Next.js version note

This repo uses Next.js 16 with Cache Components. `AGENTS.md` instructs contributors (and AI agents) to read `node_modules/next/dist/docs/` before changing framework-sensitive code.
