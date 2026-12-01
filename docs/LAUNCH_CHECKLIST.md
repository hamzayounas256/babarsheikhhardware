# Launch checklist

## Only the business owner can provide
- [ ] Owner account: `npx tsx scripts/create-owner.ts you@example.com "Your Name"` and open the printed link to set your password
- [ ] Review the **starter catalog** (172 generic products, SKUs `BSH-…`): add real prices, photos and stock, archive anything you don't sell, or archive all of them with `npx tsx scripts/seed-starter.ts --remove-products`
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
- [ ] Two E2E test accounts (`e2e-admin@…test`, `e2e-technician@…test`) remain in Auth because their audit-log entries can't be deleted; they have **no roles, are deactivated and banned**. Delete them in Supabase → Authentication if you want them gone.
- [ ] Turn off **Maintenance mode** and keep **Allow search engines** on (Business settings → Website)
- [ ] Submit `https://your-domain/sitemap.xml` in Google Search Console; claim your Google Business Profile

## Getting found on Google (local SEO) — owner actions
The website is built for search (server-rendered pages, sitemap with English/Urdu alternates, HardwareStore,
Product, Service, FAQ and Breadcrumb structured data, local titles such as "Gas Stove Repair in Township,
Lahore", Roman-Urdu search terms). **No website can guarantee a #1 ranking**; for local searches like
"hardware shop Township Lahore" or "gas stove repair Lahore", Google relies heavily on these:
- [ ] **Google Business Profile** (business.google.com): claim/verify the shop at its exact location, category
      "Hardware store" + "Appliance repair service", same name/address/phone as the website, add photos and hours,
      link to `https://babarsheikhhardware.pk`. Paste its link in Admin → Settings.
- [ ] **Google Search Console**: add the domain, put the verification code in Vercel as
      `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, redeploy, then submit `/sitemap.xml`.
- [ ] Ask real customers for **Google reviews** (never fake them).
- [ ] Add the **phone and WhatsApp number** (Admin → Settings) — they appear in the header, footer, product pages and structured data.
- [ ] Upload **real photos** of products and the shop; replace the illustrations.
- [ ] List the shop with the same name/address/phone on Facebook, Instagram and local directories.
- [ ] Publish a new guide or FAQ occasionally (Admin → Blog) about real customer questions.

## Free-tier limits to keep in mind
Check the current numbers on supabase.com/pricing and vercel.com/pricing before launch.
- Supabase Free: limited database size, storage, egress and monthly active users; **free projects pause after a period of inactivity**, and there are no automatic backups you can restore yourself — export your data regularly (Import / export page) or upgrade to Pro when the shop depends on the site.
- Image optimisation and bandwidth on Vercel are metered; product photos should be reasonably sized (under ~1 MB each).
