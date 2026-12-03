import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "../globals.css";
import { fontVars } from "../fonts";
import { dir, getDictionary, isLocale, locales } from "@/lib/i18n/config";
import { getSettings } from "@/lib/data/public";
import { mediaUrl } from "@/lib/media";
import { SiteFooter, SiteHeader, ThemeStyle, WhatsAppFloat } from "@/components/layout/site-chrome";
import { ScrollToTop } from "@/components/layout/scroll-to-top";
import { Container, Skeleton } from "@/components/ui";
import { telHref } from "@/lib/utils/links";

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#142334" };

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const { business, site, favicon, ogImage } = await getSettings();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const name = lang === "ur" && business.name_ur ? business.name_ur : business.name;
  const dict = getDictionary(lang);
  const description = lang === "ur"
    ? (business.description_ur ?? dict.seo.home?.[1] ?? undefined)
    : (site.seo_description ?? business.description ?? undefined);
  const defaultTitle = lang === "ur" ? (dict.seo.home?.[0] ?? name) : (site.seo_title ?? name);
  return {
    metadataBase: new URL(base),
    title: { default: defaultTitle, template: `%s | ${name}` },
    description,
    applicationName: name,
    robots: site.search_engine_visible
      ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } }
      : { index: false, follow: false },
    keywords: lang === "ur"
      ? ["ہارڈویئر لاہور", "گیس چولہا", "چولہے کی مرمت", "گیزر", "چولہے کے پرزے", "ٹاؤن شپ لاہور"]
      : ["hardware store Lahore", "hardware shop Township Lahore", "gas stove repair Lahore", "chulha repair", "stove spare parts Lahore", "gas geyser", "Babar Sheikh Hardware"],
    category: "shopping",
    formatDetection: { telephone: true, address: true },
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
      ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } } : {}),
    icons: favicon ? { icon: mediaUrl(favicon.storage_path)! } : { icon: [{ url: "/04-standalone-icon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "any" }], apple: "/04-standalone-icon.svg" },
    twitter: { card: "summary_large_image" },
    openGraph: {
      type: "website", siteName: name, locale: lang === "ur" ? "ur_PK" : "en_PK", alternateLocale: lang === "ur" ? "en_PK" : "ur_PK",
      images: [ogImage ? { url: mediaUrl(ogImage.storage_path)! } : { url: "/api/og", width: 1200, height: 630, alt: name }],
    },
  };
}

function HeaderFallback() {
  return (
    <div aria-hidden>
      <div className="h-10 bg-charcoal" />
      <div className="border-b border-border bg-surface">
        <Container className="flex h-[68px] items-center gap-4"><Skeleton className="h-8 w-48" /><Skeleton className="hidden h-11 flex-1 md:block" /></Container>
      </div>
      <div className="hidden h-11 bg-navy lg:block" />
    </div>
  );
}

async function Maintenance({ lang, children }: { lang: string; children: React.ReactNode }) {
  const { site, business } = await getSettings();
  if (!site.maintenance_mode) return <>{children}</>;
  const t = getDictionary(lang);
  const phone = telHref(business.phone);
  return (
    <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <h1 className="text-3xl font-extrabold text-navy">{t.common.maintenanceTitle}</h1>
      <p className="mt-3 max-w-md text-muted">{t.common.maintenanceText}</p>
      {phone && <a href={phone} className="mt-6 text-lg font-bold text-orange-strong" dir="ltr">{business.phone}</a>}
    </Container>
  );
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang: raw } = await params;
  const lang = isLocale(raw) ? raw : "en";
  return (
    <html lang={lang} dir={dir(lang)} data-scroll-behavior="smooth" className={`${fontVars} h-full antialiased`}>
      <head>
        <ThemeStyle />
      </head>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={null}>
          <ScrollToTop />
        </Suspense>
        <Suspense fallback={<HeaderFallback />}>
          <SiteHeader lang={lang} />
        </Suspense>
        <main id="main" className="flex flex-1 flex-col">
          <Maintenance lang={lang}>{children}</Maintenance>
        </main>
        <Suspense fallback={null}>
          <SiteFooter lang={lang} />
        </Suspense>
        <Suspense fallback={null}>
          <WhatsAppFloat lang={lang} />
        </Suspense>
      </body>
    </html>
  );
}
