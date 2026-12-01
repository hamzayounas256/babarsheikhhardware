# Supabase setup

> Use a **separate Supabase project for development/testing**. Never run tests against the project you will launch with.

## 1. Create the project

Dashboard → New project. Choose a region close to Lahore (ap-southeast-1 Singapore, as the current project, is reasonable). Save the database password in your password manager.

## 2. Authentication settings (important)

Authentication → Sign In / Providers → Email:

- **Disable "Allow new users to sign up"**. Staff are created by the owner only. (Even if signups were on, a new account has an inactive profile and no role, so it has no access; this setting is defence in depth.)
- Keep "Confirm email" on.

Authentication → URL Configuration: set **Site URL** to your site URL and add `http://localhost:3000/**` plus your Vercel preview/production URLs to **Redirect URLs** (needed for password recovery).

Authentication → SMTP: the built-in mailer is heavily rate-limited and meant for testing. Configure your own SMTP provider before launch so password-recovery emails are delivered.

## 3. Apply the migrations

```bash
npm install
npx supabase login                     # uses a personal access token you create in the dashboard
npx supabase link --project-ref <your-project-ref>
npx supabase db push                   # applies supabase/migrations/0001..0011 in order
```

Migrations are applied **manually**, never during a Vercel build. To recover from a bad migration, restore from a backup (free projects have no point-in-time recovery; export your data first) or write a new forward migration.

## 4. Create the first owner (one-time)

1. Dashboard → Authentication → Users → **Add user** → enter the owner's email + a strong password (tick auto-confirm).
2. Copy the user's UUID.
3. Dashboard → SQL Editor → run (replace the UUID):

```sql
update public.profiles set is_active = true, full_name = 'Owner name' where id = '<USER-UUID>';
insert into public.user_roles (user_id, role_id)
select '<USER-UUID>', id from public.roles where key = 'owner';
```

This works because the SQL editor is a trusted context (no JWT). Clients using the anon/publishable key cannot do this: role assignment is blocked for non-staff, for self-assignment, and for assigning equal/higher roles.

There is no default account. The system never promotes the first sign-up.

## 5. Keys

Project Settings → API:

| Variable | Where it goes | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local`, Vercel | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local`, Vercel | No (protected by RLS) |
| `SUPABASE_SECRET_KEY` | `.env.local`, Vercel (server only) | **Yes — bypasses RLS** |

Never paste the secret key into chat, tickets or the browser, and never prefix it with `NEXT_PUBLIC_`.

## 6. Generate types

```bash
SUPABASE_PROJECT_REF=<ref> npm run db:types
```

## 7. Verify

After applying migrations, run the SQL checks in `docs/TESTING_REPORT.md` ("Verifying a real project") and confirm in Table Editor that **every table shows RLS enabled**.
