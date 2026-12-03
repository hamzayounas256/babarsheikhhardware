import Link from "next/link";
import { lang as rootLang } from "next/root-params";
import { getDictionary, href } from "@/lib/i18n/config";
import { BrandLogo } from "@/components/layout/brand-logo";
import { buttonClass, Container } from "@/components/ui";

export default async function NotFound() {
  const lang = (await rootLang()) ?? "en";
  const t = getDictionary(lang);
  return (
    <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <BrandLogo logo="stacked" alt="" className="mb-6 h-32 w-auto" />
      <p className="text-6xl font-extrabold text-orange-strong">404</p>
      <h1 className="mt-3 text-3xl font-extrabold text-navy">{t.common.notFoundTitle}</h1>
      <p className="mt-2 max-w-md text-muted">{t.common.notFoundText}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={href(lang, "/")} className={buttonClass("primary")}>{t.common.goHome}</Link>
        <Link href={href(lang, "/products")} className={buttonClass("outline")}>{t.nav.products}</Link>
      </div>
    </Container>
  );
}
