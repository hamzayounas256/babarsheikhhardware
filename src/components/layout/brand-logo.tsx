/* Brand SVGs live in /public and are used as-is (no re-drawing). Plain <img> keeps them crisp and unrasterised. */
export const BRAND = {
  primary: { src: "/01-primary-horizontal.svg", w: 1382, h: 435 },
  stacked: { src: "/02-stacked-full-name.svg", w: 1159, h: 1019 },
  short: { src: "/03-bsh-short-name.svg", w: 1290, h: 552 },
  icon: { src: "/04-standalone-icon.svg", w: 1160, h: 1160 },
  footerBadge: { src: "/05-dark-footer-badge.svg", w: 1424, h: 601 },
  mono: { src: "/06-monochrome-black.svg", w: 1298, h: 575 },
  urdu: { src: "/07-urdu-wordmark.svg", w: 1308, h: 543 },
  repair: { src: "/08-repair-services.svg", w: 1344, h: 471 },
  reverse: { src: "/09-reverse-transparent.svg", w: 1382, h: 435 },
} as const;

export type BrandKey = keyof typeof BRAND;

export function BrandLogo({ logo, alt, className, priority }: { logo: BrandKey; alt: string; className?: string; priority?: boolean }) {
  const l = BRAND[logo];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={l.src} width={l.w} height={l.h} alt={alt} className={className} decoding={priority ? "sync" : "async"} />
  );
}
