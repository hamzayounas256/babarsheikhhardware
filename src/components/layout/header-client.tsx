"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils/cn";
import { useBasket, useCompare } from "@/components/storefront/stores";
import type { MenuNode } from "@/lib/data/public";

type Dict = { search: { placeholder: string; label: string; suggestions: string }; nav: Record<string, string> };

/** Language switch keeps the visitor on the same page. */
export function LanguageSwitch({ lang, label }: { lang: string; label: string }) {
  const pathname = usePathname() || "/";
  const path = pathname.replace(/^\/(en|ur)(?=\/|$)/, "") || "/";
  const target = lang === "ur" ? path : path === "/" ? "/ur" : `/ur${path}`;
  return (
    <Link href={target} hrefLang={lang === "ur" ? "en" : "ur"} lang={lang === "ur" ? "en" : "ur"}
      className="rounded-card px-2.5 py-1.5 text-sm font-semibold hover:bg-white/10" prefetch={false}>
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
export function SearchBox({ lang, dict, action }: { lang: string; dict: Dict; action: string }) {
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
        className="h-11 w-full rounded-card border border-border bg-surface pe-12 ps-4 text-[0.95rem] text-foreground placeholder:text-muted focus:border-navy focus:outline-none"
      />
      <button type="submit" className="absolute end-1 top-1 inline-flex h-9 w-10 items-center justify-center rounded-card bg-navy text-[var(--brand-on-navy)]" aria-label={dict.search.label}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
      {open && items.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={dict.search.suggestions}
          className="absolute inset-x-0 top-12 z-50 max-h-96 overflow-auto rounded-card border border-border bg-surface py-1 text-foreground shadow-card">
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
    <ul className="flex flex-wrap items-center gap-1" onMouseLeave={() => setOpenId(null)}>
      {items.map((n) => (
        <li key={n.id} className="relative" onMouseEnter={() => n.children.length && setOpenId(n.id)}>
          {n.children.length ? (
            <>
              <button type="button" aria-expanded={openId === n.id} aria-haspopup="true"
                onClick={() => setOpenId(openId === n.id ? null : n.id)}
                onKeyDown={(e) => e.key === "Escape" && setOpenId(null)}
                className="inline-flex h-11 items-center gap-1 rounded-card px-3 text-[0.95rem] font-semibold hover:bg-white/10">
                {label(n)}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
              </button>
              {openId === n.id && (
                <div className={cn("absolute start-0 top-11 z-50 rounded-card border border-border bg-surface p-3 text-foreground shadow-card",
                  n.isMega ? "grid w-[min(48rem,90vw)] grid-cols-2 gap-4 md:grid-cols-3" : "w-64")}>
                  <Link href={n.href} className="col-span-full block rounded-card px-3 py-2 text-sm font-bold text-navy hover:bg-surface-muted" onClick={() => setOpenId(null)}>
                    {label(n)}
                  </Link>
                  {n.children.map((c) => (
                    <div key={c.id}>
                      <Link href={c.href} className="block rounded-card px-3 py-2 text-sm font-semibold hover:bg-surface-muted" onClick={() => setOpenId(null)}
                        {...(c.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label(c)}</Link>
                      {c.children.length > 0 && (
                        <ul className="ms-3 border-s border-border ps-2">
                          {c.children.map((g) => (
                            <li key={g.id}><Link href={g.href} className="block rounded-card px-2 py-1.5 text-sm text-muted hover:text-foreground" onClick={() => setOpenId(null)}>{label(g)}</Link></li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Link href={n.href} className="inline-flex h-11 items-center rounded-card px-3 text-[0.95rem] font-semibold hover:bg-white/10"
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
    <ul className={cn(depth > 0 && "ms-4 border-s border-border ps-2")}>
      {nodes.map((n) => (
        <li key={n.id}>
          <Link href={n.href} className={cn("block rounded-card px-3 py-3 hover:bg-surface-muted", depth === 0 ? "font-bold" : "text-[0.95rem]")}>{label(n)}</Link>
          {n.children.length > 0 && render(n.children, depth + 1)}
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
      {open && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={dict.nav.menu} id="mobile-nav">
          <button className="absolute inset-0 bg-black/50" aria-label={dict.nav.close} onClick={() => setOpen(false)} />
          <nav className="absolute inset-y-0 start-0 flex w-[min(22rem,88vw)] flex-col overflow-y-auto bg-surface p-4 text-foreground shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-lg font-extrabold text-navy">{dict.nav.menu}</span>
              <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-surface-muted" aria-label={dict.nav.close} autoFocus>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            {render(items)}
          </nav>
        </div>
      )}
    </>
  );
}
