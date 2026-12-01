# Deploying to Vercel

> A public website for Babar Sheikh Hardware is **commercial use**. Vercel's Hobby plan is for personal, non-commercial projects only, so use a Pro (or other commercial) plan. The app is a standard Next.js app and can also run on any Node.js host (`npm run build && npm start`).

1. **Git**: the project needs a git repository (`git init`, commit, push to a private GitHub repo). Never commit `.env.local` or `.env.test.local` (both are git-ignored).
2. **Import** the repository at vercel.com/new. Framework preset: Next.js. Build command `npm run build`, install `npm ci`. Node 24.
3. **Environment variables** (Settings → Environment Variables):
   | Name | Production | Preview |
   |---|---|---|
   | `NEXT_PUBLIC_SITE_URL` | `https://your-domain` | the preview URL or a staging domain |
   | `NEXT_PUBLIC_SUPABASE_URL` | production project URL | a **separate test project** URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | production publishable key | test project key |
   | `SUPABASE_SECRET_KEY` | production secret key (Sensitive) | test project key (Sensitive) |
   | `RATE_LIMIT_SALT` (optional) | any long random string | any long random string |
   Point Preview deployments at a separate Supabase project so testing never touches real customer data.
4. **Region**: `vercel.json` pins server functions to **`sin1` (Singapore)** — the same region as the Supabase database and the closest Vercel region to Lahore. Keep them together: Vercel's default (`iad1`, USA) would add a USA↔Singapore round trip to every database query. If you ever move the database, change `regions` to match.
5. **Deploy**. Migrations are NOT run during builds; apply them yourself (`docs/SUPABASE_SETUP.md`) before deploying code that needs them.
6. **Domain**: add it in Vercel → Domains, then update `NEXT_PUBLIC_SITE_URL`, Supabase Auth **Site URL** and **Redirect URLs** (`https://your-domain/**`), and redeploy.
7. **Smoke test** after deploy: home page, a product, search, enquiry basket submit, repair request + tracking link, `/admin` sign-in, `/sitemap.xml`, `/robots.txt`. For a full admin check use `scripts/qa-admin-flows.mts` against a staging deployment (`QA_BASE_URL=https://staging… npx tsx scripts/qa-admin-flows.mts`).

## Rollback
Vercel → Deployments → previous deployment → *Promote to Production*. Database changes are forward-only: fix with a new migration; restore data from your exports/backups if needed.
