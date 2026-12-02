"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils/cn";
import { useBasket, useCompare } from "@/components/storefront/stores";
import type { MenuNode } from "@/lib/data/public";
import { ArtIcon, artFor } from "@/components/ui/art";

type Dict = { search: { placeholder: string; label: string; suggestions: string }; nav: Record<string, string> };

/** Language switch keeps the visitor on the same page. */
export function LanguageSwitch({ lang, label }: { lang: string; label: string }) {
  const pathname = usePathname() || "/";
  const path = pathname.replace(/^\/(en|ur)(?=\/|$)/, "") || "/";
  const target = lang === "ur" ? path : path === "/" ? "/ur" : `/ur${path}`;
  return (
    <Link href={target} hrefLang={lang === "ur" ? "en" : "ur"} lang={lang === "ur" ? "en" : "ur"}
      className={cn("rounded-card px-2.5 py-1.5 text-sm font-semibold hover:bg-white/10", lang !== "ur" && "font-[system-ui]")} prefetch={false}>
      {label}
    </Link>
  );
}

export function BasketLink({ href, label }: { href: string; label: string }) {
  const { count } = useBasket();
  return (
    <Link href={href} className="relative inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-surface-muted" aria-label={`${label}${count ? ` (${count})` : ""}`}>
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M9 12h6M9 16h4" />
      </svg>
      {count > 0 && (
        <span className="absolute -end-0.5 -top-0.5 min-w-5 rounded-full bg-orange px-1 text-center text-xs font-bold leading-5 text-[var(--brand-on-orange)]">{count}</span>
      )}
    </Link>
  );
}

export function CompareLink({ href, label }: { href: string; label: string }) {
  const { ids } = useCompare();
  if (!ids.length) return null;
  return (
    <Link href={href} className="hidden h-11 items-center gap-1.5 rounded-card px-3 text-sm font-semibold hover:bg-surface-muted sm:inline-flex">
      {label} <span className="rounded-full bg-navy px-1.5 text-xs text-[var(--brand-on-navy)]">{ids.length}</span>
    </Link>
  );
}

type Suggestion = { kind: string; label: string; label_ur: string | null; slug: string };

/** Search with debounced autocomplete (server-side, published content only). */
export function SearchBox({ lang, dict, action, size = "md" }: { lang: string; dict: Dict; action: string; size?: "md" | "lg" }) {
  const lg = size === "lg";
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const router = useRouter();
  const id = useId();
  const abort = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // debounced autocomplete, driven by typing (no effect needed)
  const onType = (value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    const term = value.trim();
    if (term.length < 2) { abort.current?.abort(); setItems([]); return; }
    timer.current = setTimeout(async () => {
      abort.current?.abort();
      abort.current = new AbortController();
      try {
        const r = await fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: abort.current.signal });
        if (r.ok) { setItems((await r.json()).items ?? []); setOpen(true); setActive(-1); }
      } catch { /* aborted */ }
    }, 220);
  };

  const hrefFor = (s: Suggestion) => {
    const base = s.kind === "product" ? `/products/${s.slug}` : s.kind === "category" ? `/categories/${s.slug}` : `/brands/${s.slug}`;
    return lang === "ur" ? `/ur${base}` : base;
  };

  return (
    <form role="search" action={action} className="relative w-full" onSubmit={() => setOpen(false)}>
      <label htmlFor={`${id}-q`} className="sr-only">{dict.search.label}</label>
      <input
        id={`${id}-q`} name="q" type="search" value={q} autoComplete="off" placeholder={dict.search.placeholder}
        role="combobox" aria-expanded={open && items.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        onChange={(e) => onType(e.target.value)} onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || !items.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); setOpen(false); router.push(hrefFor(items[active])); }
          else if (e.key === "Escape") setOpen(false);
        }}
        className={cn("w-full rounded-card border bg-surface text-foreground placeholder:text-muted focus:outline-none focus:ring-4",
          lg ? "h-14 border-transparent pe-28 ps-4 text-[0.95rem] focus:ring-orange/30 sm:pe-32 sm:ps-5 sm:text-base" : "h-11 border-border bg-surface-muted/60 pe-12 ps-4 text-[0.95rem] focus:border-navy focus:bg-surface focus:ring-navy/10")}
      />
      <button type="submit" className={cn("absolute inline-flex items-center justify-center gap-2 rounded-card font-bold",
        lg ? "end-1.5 top-1.5 h-11 bg-orange px-3.5 text-[var(--brand-on-orange)] hover:brightness-105 sm:px-5" : "end-1 top-1 h-9 w-10 bg-navy text-[var(--brand-on-navy)]")} aria-label={dict.search.label}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        {lg && <span>{dict.search.label}</span>}
      </button>
      {open && items.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={dict.search.suggestions}
          className={cn("absolute inset-x-0 z-50 max-h-96 overflow-auto rounded-card border border-border bg-surface py-1 text-start text-foreground shadow-lift", lg ? "top-16" : "top-12")}>
          {items.map((s, i) => (
            <li key={`${s.kind}-${s.slug}`} id={`${id}-opt-${i}`} role="option" aria-selected={i === active}>
              <Link href={hrefFor(s)} className={cn("flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-muted", i === active && "bg-surface-muted")}>
                <span className="truncate">{lang === "ur" && s.label_ur ? s.label_ur : s.label}</span>
                <span className="shrink-0 text-xs capitalize text-muted">{s.kind}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Desktop navigation with accessible dropdown / mega menus. */
export function DesktopNav({ items, lang }: { items: (MenuNode & { href: string })[]; lang: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const label = (n: MenuNode) => (lang === "ur" && n.label_ur ? n.label_ur : n.label);
  return (
    <ul className="flex flex-wrap items-center" onMouseLeave={() => setOpenId(null)}>
      {items.map((n) => (
        <li key={n.id} className="relative" onMouseEnter={() => n.children.length && setOpenId(n.id)}>
          {n.children.length ? (
            <>
              <button type="button" aria-expanded={openId === n.id} aria-haspopup="true"
                onClick={() => setOpenId(openId === n.id ? null : n.id)}
                onKeyDown={(e) => e.key === "Escape" && setOpenId(null)}
                className={cn("inline-flex h-12 items-center gap-1 px-3.5 text-[0.93rem] font-semibold transition-colors hover:bg-white/10", openId === n.id && "bg-white/10")}>
                {label(n)}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
              </button>
              {openId === n.id && (n.isMega ? (
                <div className="absolute start-0 top-full z-50 w-[min(72rem,94vw)] pt-2">
                  <div className="max-h-[75vh] overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-surface p-5 text-foreground shadow-lift">
                    <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
                      <Link href={n.href} className="text-sm font-extrabold text-navy hover:underline" onClick={() => setOpenId(null)}>{label(n)} <span aria-hidden className="rtl:rotate-180">→</span></Link>
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-4">
                      {n.children.map((c) => (
                        <div key={c.id} className="min-w-0">
                          <Link href={c.href} className="group flex items-center gap-2.5 rounded-card p-1.5 font-bold text-navy hover:bg-surface-muted" onClick={() => setOpenId(null)}>
                            <ArtIcon art={artFor(c.href.replace(/^\/(ur\/)?categories\//, ""))} className="h-9 w-9 shrink-0 rounded-lg bg-surface-muted p-1" />
                            <span className="text-sm leading-tight">{label(c)}</span>
                          </Link>
                          {c.children.length > 0 && (
                            <ul className="mt-1 ps-[3.1rem]">
                              {c.children.slice(0, 5).map((g) => (
                                <li key={g.id}><Link href={g.href} className="block truncate py-1 text-[0.82rem] text-muted hover:text-orange-strong" onClick={() => setOpenId(null)}>{label(g)}</Link></li>
                              ))}
                              {c.children.length > 5 && <li><Link href={c.href} className="block py-1 text-[0.82rem] font-semibold text-orange-strong" onClick={() => setOpenId(null)}>+{c.children.length - 5}</Link></li>}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="absolute start-0 top-full z-50 w-72 pt-2">
                  <ul className="rounded-[var(--radius-panel)] border border-border bg-surface p-2 text-foreground shadow-lift">
                    <li><Link href={n.href} className="block rounded-card px-3 py-2 text-sm font-extrabold text-navy hover:bg-surface-muted" onClick={() => setOpenId(null)}>{label(n)}</Link></li>
                    {n.children.map((c) => (
                      <li key={c.id}><Link href={c.href} className="block rounded-card px-3 py-2 text-sm font-medium hover:bg-surface-muted" onClick={() => setOpenId(null)}
                        {...(c.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label(c)}</Link></li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          ) : (
            <Link href={n.href} className="inline-flex h-12 items-center px-3.5 text-[0.93rem] font-semibold transition-colors hover:bg-white/10"
              {...(n.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label(n)}</Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Mobile drawer navigation. */
export function MobileNav({ items, lang, dict }: { items: MenuNode[]; lang: string; dict: Dict }) {
  const pathname = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname; // closes automatically on navigation
  const setOpen = (o: boolean) => setOpenFor(o ? pathname : null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenFor(null);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open]);
  const label = (n: MenuNode) => (lang === "ur" && n.label_ur ? n.label_ur : n.label);
  const render = (nodes: MenuNode[], depth = 0) => (
    <ul className={cn(depth > 0 ? "ms-3 border-s border-border ps-2" : "divide-y divide-border")}>
      {nodes.map((n) => (
        <li key={n.id}>
          {n.children.length > 0 ? (
            <details className="group">
              <summary className={cn("flex cursor-pointer list-none items-center justify-between gap-2 rounded-card px-3 hover:bg-surface-muted [&::-webkit-details-marker]:hidden", depth === 0 ? "py-3.5 font-bold" : "py-2.5 text-[0.95rem] font-semibold")}>
                {label(n)}
                <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M5 7.5 10 12.5 15 7.5" /></svg>
              </summary>
              <div className="pb-2">
                <Link href={n.href} className="block rounded-card px-3 py-2 text-sm font-bold text-orange-strong hover:bg-surface-muted">{label(n)} <span aria-hidden className="rtl:rotate-180">→</span></Link>
                {render(n.children, depth + 1)}
              </div>
            </details>
          ) : (
            <Link href={n.href} className={cn("block rounded-card px-3 hover:bg-surface-muted", depth === 0 ? "py-3.5 font-bold" : "py-2.5 text-[0.95rem]")}>{label(n)}</Link>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="mobile-nav"
        className="inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-surface-muted lg:hidden" aria-label={dict.nav.menu}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      {open && createPortal(
        // Portalled to <body>: the sticky header uses backdrop-filter, which would otherwise become the
        // containing block for this fixed overlay and shrink it to the header's height.
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={dict.nav.menu} id="mobile-nav">
          <button className="absolute inset-0 bg-black/50" aria-label={dict.nav.close} onClick={() => setOpen(false)} />
          <nav className="absolute inset-y-0 start-0 flex w-[min(22rem,88vw)] flex-col overflow-y-auto bg-surface p-4 text-foreground shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <span className="flex items-center gap-2 text-lg font-extrabold text-navy">
                <span aria-hidden className="h-6 w-1.5 rounded-full bg-orange" />{dict.nav.menu}
              </span>
              <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-surface-muted" aria-label={dict.nav.close} autoFocus>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            {render(items)}
          </nav>
        </div>,
        document.body,
      )}
    </>
  );
}
