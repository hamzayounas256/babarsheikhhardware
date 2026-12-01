import Link from "next/link";
import { getCategoryTree, getMenu, getPublishedPageSlugs, getSettings, getTheme, type MenuNode } from "@/lib/data/public";
import { getDictionary, href, pick } from "@/lib/i18n/config";
import { themeToCss, dayLabels, days } from "@/lib/settings/schema";
import { telHref, whatsappUrl, isSafeLink } from "@/lib/utils/links";
import { mediaUrl } from "@/lib/media";
import { Container } from "@/components/ui";
import { BasketLink, CompareLink, DesktopNav, LanguageSwitch, MobileNav, SearchBox } from "./header-client";

function localize(nodes: MenuNode[], lang: string): MenuNode[] {
  return nodes.map((n) => ({ ...n, href: n.external ? n.href : href(lang, n.href), children: localize(n.children, lang) }));
}

/** Owner theme as CSS variables (validated values only). */
export async function ThemeStyle() {
  const theme = await getTheme();
  return <style dangerouslySetInnerHTML={{ __html: themeToCss(theme) }} />;
}

async function mainNav(lang: string): Promise<MenuNode[]> {
  const [menu, tree] = await Promise.all([getMenu("main"), getCategoryTree()]);
  if (menu.length) return localize(menu, lang);
  // Structural fallback until the owner builds a menu: real categories + application pages.
  const t = getDictionary(lang).nav;
  const node = (id: string, label: string, path: string, children: MenuNode[] = [], isMega = false): MenuNode =>
    ({ id, label, label_ur: null, href: href(lang, path), external: false, newTab: false, isMega, children });
  const catNode = (c: (typeof tree)[number]): MenuNode =>
    ({ id: c.id, label: c.name, label_ur: c.name_ur, href: href(lang, `/categories/${c.path}`), external: false, newTab: false, isMega: false, children: c.children.map(catNode) });
  return [
    node("products", t.products, "/products", tree.slice(0, 12).map(catNode), tree.length > 0),
    node("repairs", t.repairs, "/services"),
    node("find", t.findPart, "/find-a-spare-part"),
    node("track", t.track, "/track"),
    node("contact", t.contact, "/contact"),
  ];
}

export async function SiteHeader({ lang }: { lang: string }) {
  const [{ business, site, logo }, nav] = await Promise.all([getSettings(), mainNav(lang)]);
  const t = getDictionary(lang);
  const name = pick(lang, business.name, business.name_ur);
  const phone = telHref(business.phone);
  const wa = whatsappUrl(business.whatsapp, site.whatsapp_default_message);
  const announcement = site.announcement_enabled ? pick(lang, site.announcement_text, site.announcement_text_ur) : "";
  const logoSrc = mediaUrl(logo?.storage_path);

  return (
    <header className="relative z-40">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-card focus:bg-surface focus:p-3 focus:font-semibold">
        {t.nav.skip}
      </a>
      {announcement && (
        <div className="bg-orange px-4 py-2 text-center text-sm font-semibold text-[var(--brand-on-orange)]">
          {site.announcement_link && isSafeLink(site.announcement_link)
            ? <Link href={site.announcement_link} className="underline underline-offset-2">{announcement}</Link>
            : announcement}
        </div>
      )}
      <div className="bg-charcoal text-sm text-white">
        <Container className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1">
          <div className="flex flex-wrap items-center gap-x-4 text-white/85">
            {business.address && <span className="hidden md:inline">{pick(lang, business.address, business.address_ur)}</span>}
            {phone && <a href={phone} className="font-semibold hover:text-white" dir="ltr">{business.phone}</a>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-white">WhatsApp</a>}
          </div>
          <LanguageSwitch lang={lang} label={t.nav.language} />
        </Container>
      </div>
      <div className="border-b border-border bg-surface text-foreground">
        <Container className="flex items-center gap-3 py-3">
          <MobileNav items={nav} lang={lang} dict={t} />
          <Link href={href(lang, "/")} className="flex shrink-0 items-center gap-2" aria-label={name}>
            {logoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoSrc} alt={name} style={{ height: business.logo_height }} className="w-auto" />
            ) : (
              <span className="flex flex-col leading-tight">
                <span className="font-heading text-lg font-extrabold text-navy sm:text-xl">{name}</span>
                {business.tagline && <span className="hidden text-xs text-muted sm:block">{pick(lang, business.tagline, business.tagline_ur)}</span>}
              </span>
            )}
          </Link>
          <div className="mx-2 hidden flex-1 md:block">
            <SearchBox lang={lang} dict={t} action={href(lang, "/search")} />
          </div>
          <div className="ms-auto flex items-center gap-1">
            <CompareLink href={href(lang, "/compare")} label={t.nav.compare} />
            <BasketLink href={href(lang, "/basket")} label={t.nav.basket} />
          </div>
        </Container>
        <Container className="pb-3 md:hidden">
          <SearchBox lang={lang} dict={t} action={href(lang, "/search")} />
        </Container>
      </div>
      <nav aria-label="Main" className="hidden bg-navy text-[var(--brand-on-navy)] lg:block">
        <Container>
          <DesktopNav items={nav} lang={lang} />
        </Container>
      </nav>
    </header>
  );
}

export async function SiteFooter({ lang }: { lang: string }) {
  const [{ business, site }, f1, f2, f3, tree, pages] = await Promise.all([
    getSettings(), getMenu("footer_1"), getMenu("footer_2"), getMenu("footer_3"), getCategoryTree(), getPublishedPageSlugs(),
  ]);
  const legal = pages.filter((p) => p.is_legal);
  const t = getDictionary(lang);
  const name = pick(lang, business.name, business.name_ur);
  const about = pick(lang, site.footer_about, site.footer_about_ur) || pick(lang, business.description, business.description_ur);
  const columns = [f1, f2, f3]
    .map((m, i) => ({ title: site.footer_column_titles[i] || (i === 0 ? t.common.quickLinks : ""), items: localize(m, lang) }))
    .filter((c) => c.items.length);
  const fallbackLinks = [
    { label: t.nav.products, path: "/products" }, { label: t.nav.repairs, path: "/services" },
    { label: t.nav.findPart, path: "/find-a-spare-part" }, { label: t.nav.track, path: "/track" },
    { label: t.nav.brands, path: "/brands" }, { label: t.nav.contact, path: "/contact" },
  ];
  const hours = business.opening_hours.filter((h) => h.closed || (h.open && h.close));
  const socials = Object.entries(business.social).filter(([, v]) => v) as [string, string][];
  const phone = telHref(business.phone);

  return (
    <footer className="mt-auto bg-charcoal text-white/85">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-heading text-xl font-extrabold text-white">{name}</p>
          {about && <p className="mt-3 text-sm leading-relaxed">{about}</p>}
          {socials.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-3 text-sm" aria-label={t.common.followUs}>
              {socials.map(([k, v]) => (
                <li key={k}><a href={v} target="_blank" rel="noopener noreferrer" className="capitalize underline-offset-2 hover:text-white hover:underline">{k}</a></li>
              ))}
            </ul>
          )}
        </div>
        {columns.length ? columns.map((c, i) => (
          <div key={i}>
            {c.title && <p className="mb-3 font-bold text-white">{c.title}</p>}
            <ul className="space-y-2 text-sm">
              {c.items.map((n) => (
                <li key={n.id}><Link href={n.href} className="hover:text-white hover:underline">{pick(lang, n.label, n.label_ur)}</Link></li>
              ))}
            </ul>
          </div>
        )) : (
          <>
            <div>
              <p className="mb-3 font-bold text-white">{t.common.quickLinks}</p>
              <ul className="space-y-2 text-sm">
                {fallbackLinks.map((l) => <li key={l.path}><Link href={href(lang, l.path)} className="hover:text-white hover:underline">{l.label}</Link></li>)}
              </ul>
            </div>
            {tree.length > 0 && (
              <div>
                <p className="mb-3 font-bold text-white">{t.nav.categories}</p>
                <ul className="space-y-2 text-sm">
                  {tree.slice(0, 8).map((c) => (
                    <li key={c.id}><Link href={href(lang, `/categories/${c.path}`)} className="hover:text-white hover:underline">{pick(lang, c.name, c.name_ur)}</Link></li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <div>
          <p className="mb-3 font-bold text-white">{t.nav.contact}</p>
          <ul className="space-y-2 text-sm">
            {business.address && <li>{pick(lang, business.address, business.address_ur)}</li>}
            {phone && <li><a href={phone} dir="ltr" className="hover:text-white">{business.phone}</a></li>}
            {business.email && <li><a href={`mailto:${business.email}`} className="hover:text-white">{business.email}</a></li>}
          </ul>
          {hours.length > 0 && (
            <>
              <p className="mb-2 mt-4 font-bold text-white">{t.contact.hours}</p>
              <ul className="space-y-1 text-sm">
                {days.map((d) => hours.find((h) => h.day === d)).filter(Boolean).map((h) => (
                  <li key={h!.day} className="flex justify-between gap-4">
                    <span>{dayLabels[h!.day]}</span>
                    <span dir="ltr">{h!.closed ? t.contact.closed : `${h!.open} – ${h!.close}`}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-wrap items-center justify-between gap-2 py-4 text-xs text-white/70">
          <span>{site.footer_copyright ?? `© ${name}. ${t.common.allRights}`}</span>
          {legal.length > 0 && (
            <ul className="flex flex-wrap gap-4">
              {legal.map((p) => <li key={p.slug}><Link href={href(lang, `/${p.slug}`)} className="hover:text-white">{p.title}</Link></li>)}
            </ul>
          )}
        </Container>
      </div>
    </footer>
  );
}

/** Floating WhatsApp button: only rendered when the owner has configured a number and enabled it. */
export async function WhatsAppFloat({ lang }: { lang: string }) {
  const { business, site } = await getSettings();
  const url = site.whatsapp_button_enabled ? whatsappUrl(business.whatsapp, site.whatsapp_default_message) : null;
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="fixed bottom-5 end-5 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#1f8f4e] text-white shadow-card transition-transform hover:scale-105"
      aria-label={getDictionary(lang).product.whatsapp}>
      <svg viewBox="0 0 32 32" className="h-8 w-8" fill="currentColor" aria-hidden>
        <path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6c-2 0-4-.5-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.3c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4a3.7 3.7 0 0 0-1.1 2.7 6.4 6.4 0 0 0 1.3 3.4 14.6 14.6 0 0 0 5.6 4.9c2.1.9 2.9 1 4 .8a3.4 3.4 0 0 0 2.2-1.6 2.8 2.8 0 0 0 .2-1.6c-.1-.2-.3-.3-.6-.4z" />
      </svg>
    </a>
  );
}
