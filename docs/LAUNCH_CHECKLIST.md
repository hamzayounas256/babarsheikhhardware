# Launch checklist

## Only the business owner can provide
- [ ] Owner account created (Supabase → Authentication → Users → Add user, then the SQL in `SUPABASE_SETUP.md` §4)
- [ ] Real business details: phone, WhatsApp, email, address, opening hours (Business settings)
- [ ] Verified map link / coordinates (only if you have checked them)
- [ ] Logo and favicon
- [ ] Real products with real photographs, prices and stock
- [ ] Which repair services are actually offered (publish only those)
- [ ] Your own privacy, terms, warranty and returns policies, then tick "approved"
- [ ] Genuine testimonials with the customer's consent (optional)
- [ ] A domain name (e.g. babarsheikhhardware.pk)

## Technical (one-time)
- [x] Database migrations 0001–0013 applied to the Supabase project
- [x] Public sign-ups disabled in Supabase Auth
- [x] `http://localhost:3000/**` added to Auth redirect URLs (development)
- [ ] Add the production URL (`https://your-domain/**`) to Auth → URL Configuration → Redirect URLs and set it as Site URL
- [ ] Custom SMTP in Supabase Auth (the built-in email only reaches your own team; password-reset emails need SMTP)
- [ ] Vercel project on a **commercial** plan (Vercel Hobby is for personal, non-commercial use only) — see `VERCEL_DEPLOYMENT.md`
- [ ] Environment variables in Vercel (Production + Preview), `NEXT_PUBLIC_SITE_URL` = your domain
- [ ] Rotate the Supabase secret key if it was ever shared outside `.env.local` / Vercel
- [ ] Remove the end-to-end test accounts if created (`npx tsx scripts/e2e-users.ts --delete`) and run `scripts/e2e-cleanup.sql`
- [ ] Turn off **Maintenance mode** and keep **Allow search engines** on (Business settings → Website)
- [ ] Submit `https://your-domain/sitemap.xml` in Google Search Console; claim your Google Business Profile

## Free-tier limits to keep in mind
Check the current numbers on supabase.com/pricing and vercel.com/pricing before launch.
- Supabase Free: limited database size, storage, egress and monthly active users; **free projects pause after a period of inactivity**, and there are no automatic backups you can restore yourself — export your data regularly (Import / export page) or upgrade to Pro when the shop depends on the site.
- Image optimisation and bandwidth on Vercel are metered; product photos should be reasonably sized (under ~1 MB each).
