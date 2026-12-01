# Babar Sheikh Hardware

Catalog, CMS and business-management platform for Babar Sheikh Hardware (Township, Lahore) — Next.js 16 + Supabase.

> **Status: work in progress.** The database layer (schema, security, business logic) is built and tested; the admin dashboard and public storefront UI are not built yet. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for exactly what is done, verified, and blocked.

## Quick start

```bash
npm install
cp .env.example .env.local      # then fill in your Supabase values
npm run dev                     # http://localhost:3000
```

Without Supabase configured the site shows a setup notice. Supabase setup: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: unit + database integration tests |
| `npm run db:check` | Apply every migration to a fresh in-memory Postgres (PGlite) |
| `npm run db:types` | Generate `src/types/database.ts` from the linked Supabase project |

On Windows run `npm test` from **PowerShell** (Git Bash breaks Vitest on this setup).

## Documentation

- [PROJECT_STATUS.md](PROJECT_STATUS.md) — progress, blockers, decisions, next steps
- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) — project setup, migrations, first-owner provisioning
- [docs/SECURITY.md](docs/SECURITY.md) — security model
- [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) — what was actually tested, results, defects found

## Next.js version note

This repo uses Next.js 16 with Cache Components. `AGENTS.md` instructs contributors (and AI agents) to read `node_modules/next/dist/docs/` before changing framework-sensitive code.
