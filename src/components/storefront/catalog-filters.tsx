"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";

type Option = { value: string; label: string };
export type FilterGroup = { name: string; title: string; options: Option[] };

type Props = {
  groups: FilterGroup[];
  current: Record<string, string[]>;
  price: { min?: string; max?: string };
  sort: string;
  sortOptions: Option[];
  q?: string;
  labels: { filters: string; apply: string; clear: string; price: string; min: string; max: string; sort: string; close: string };
};

/**
 * Filters are plain GET form fields -> URL state. Works without JavaScript; with JS the mobile view gets a
 * drawer. The server reads the URL and filters in PostgreSQL.
 */
export function CatalogFilters({ groups, current, price, sort, sortOptions, q, labels }: Props) {
  const pathname = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname;
  const setOpen = (o: boolean) => setOpenFor(o ? pathname : null);
  const activeCount = Object.values(current).reduce((n, v) => n + v.length, 0) + (price.min ? 1 : 0) + (price.max ? 1 : 0);

  const form = (
    <form method="get" action={pathname} className="space-y-6">
      {q && <input type="hidden" name="q" value={q} />}
      <div>
        <label htmlFor="sort" className="mb-1.5 block text-sm font-bold">{labels.sort}</label>
        <select id="sort" name="sort" defaultValue={sort} className="h-11 w-full rounded-card border border-border bg-surface px-3">
          {sortOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      {groups.map((g) => (
        <fieldset key={g.name}>
          <legend className="mb-2 text-sm font-bold">{g.title}</legend>
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {g.options.map((o) => (
              <li key={o.value}>
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-card px-1 text-sm hover:bg-surface-muted">
                  <input type="checkbox" name={g.name} value={o.value} defaultChecked={current[g.name]?.includes(o.value)}
                    className="h-[18px] w-[18px] accent-[var(--brand-navy)]" />
                  {o.label}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      <fieldset>
        <legend className="mb-2 text-sm font-bold">{labels.price}</legend>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="min">{labels.min}</label>
          <input id="min" name="min" type="number" min={0} inputMode="numeric" placeholder={labels.min} defaultValue={price.min}
            className="h-11 w-full rounded-card border border-border bg-surface px-3" />
          <span aria-hidden>–</span>
          <label className="sr-only" htmlFor="max">{labels.max}</label>
          <input id="max" name="max" type="number" min={0} inputMode="numeric" placeholder={labels.max} defaultValue={price.max}
            className="h-11 w-full rounded-card border border-border bg-surface px-3" />
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" className="h-11 flex-1 rounded-card bg-navy font-semibold text-[var(--brand-on-navy)]">{labels.apply}</button>
        {activeCount > 0 && (
          <a href={q ? `${pathname}?q=${encodeURIComponent(q)}` : pathname} className="inline-flex h-11 items-center rounded-card border border-border px-4 font-semibold hover:bg-surface-muted">
            {labels.clear}
          </a>
        )}
      </div>
    </form>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open}
        className="mb-4 inline-flex h-11 items-center gap-2 rounded-card border border-border bg-surface px-4 font-semibold lg:hidden">
        {labels.filters}{activeCount > 0 && <span className="rounded-full bg-navy px-2 text-xs text-[var(--brand-on-navy)]">{activeCount}</span>}
      </button>
      <aside className="hidden lg:block" aria-label={labels.filters}>{form}</aside>
      <div className={cn("fixed inset-0 z-[60] lg:hidden", open ? "block" : "hidden")} role="dialog" aria-modal="true" aria-label={labels.filters}>
        <button className="absolute inset-0 bg-black/50" aria-label={labels.close} onClick={() => setOpen(false)} />
        <div className="absolute inset-y-0 end-0 w-[min(22rem,90vw)] overflow-y-auto bg-surface p-5 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-lg font-extrabold">{labels.filters}</p>
            <button type="button" onClick={() => setOpen(false)} className="h-11 w-11 rounded-card hover:bg-surface-muted" aria-label={labels.close}>✕</button>
          </div>
          {form}
        </div>
      </div>
    </>
  );
}
