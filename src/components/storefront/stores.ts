"use client";

import { useSyncExternalStore } from "react";

/**
 * Client-side convenience stores in localStorage (allowed by the spec for the anonymous enquiry basket
 * and comparison list). They are NOT authoritative: prices/availability are always re-read from the
 * database when an enquiry is submitted.
 */

export type BasketItem = {
  variantId: string;
  productSlug: string;
  productName: string;
  variantLabel: string | null;
  sku: string;
  price: number | null;
  imagePath: string | null;
  quantity: number;
  unit: string | null;
};

function createStore<T>(key: string, initial: T, validate: (v: unknown) => v is T) {
  let state: T = initial;
  let loaded = false;
  const listeners = new Set<() => void>();

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      if (validate(parsed)) state = parsed;
    } catch {
      /* private mode / blocked storage: keep in-memory state */
    }
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      try {
        const v = e.newValue ? JSON.parse(e.newValue) : initial;
        if (validate(v)) { state = v; listeners.forEach((l) => l()); }
      } catch { /* ignore */ }
    });
  };

  return {
    get: () => { load(); return state; },
    set: (next: T) => {
      state = next;
      try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => { load(); listeners.add(l); return () => listeners.delete(l); },
    server: () => initial,
  };
}

const isBasket = (v: unknown): v is BasketItem[] =>
  Array.isArray(v) && v.every((i) => i && typeof i.variantId === "string" && typeof i.quantity === "number");
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((i) => typeof i === "string");

const basket = createStore<BasketItem[]>("bsh.basket.v1", [], isBasket);
const compare = createStore<string[]>("bsh.compare.v1", [], isIds);

export function useBasket() {
  const items = useSyncExternalStore(basket.subscribe, basket.get, basket.server);
  return {
    items,
    count: items.length,
    add(item: BasketItem) {
      const cur = basket.get();
      const existing = cur.find((i) => i.variantId === item.variantId);
      basket.set(existing
        ? cur.map((i) => (i.variantId === item.variantId ? { ...i, ...item, quantity: Math.min(i.quantity + item.quantity, 100000) } : i))
        : [...cur, item].slice(0, 50));
    },
    setQuantity(variantId: string, quantity: number) {
      basket.set(basket.get().map((i) => (i.variantId === variantId ? { ...i, quantity: Math.max(1, Math.min(quantity, 100000)) } : i)));
    },
    remove(variantId: string) {
      basket.set(basket.get().filter((i) => i.variantId !== variantId));
    },
    clear() { basket.set([]); },
  };
}

export const MAX_COMPARE = 4;
export function useCompare() {
  const ids = useSyncExternalStore(compare.subscribe, compare.get, compare.server);
  return {
    ids,
    has: (id: string) => ids.includes(id),
    toggle(id: string) {
      const cur = compare.get();
      compare.set(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-MAX_COMPARE));
    },
    remove(id: string) { compare.set(compare.get().filter((x) => x !== id)); },
    clear() { compare.set([]); },
  };
}

/** Stable per-submission idempotency token (prevents duplicate enquiries on double-click / retry). */
export function newClientToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const noopSubscribe = () => () => {};
/** false during SSR and the first hydration pass, true afterwards (avoids flashing an "empty" state). */
export function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
