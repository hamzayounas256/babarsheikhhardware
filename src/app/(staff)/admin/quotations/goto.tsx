"use client";

import { useRouter } from "next/navigation";
import { Children, cloneElement, isValidElement } from "react";

/**
 * Wraps an ActionButton whose action returns { id } and navigates to the created record.
 * Usage: <GoTo base="/admin/quotations"><ActionButton action={…}>New</ActionButton></GoTo>
 */
export function GoTo({ children, base }: { children: React.ReactNode; base?: string }) {
  const router = useRouter();
  const child = Children.only(children);
  if (!isValidElement<{ onDone?: (r: Record<string, unknown>) => void }>(child)) return child;
  return cloneElement(child, {
    onDone: (r) => {
      if (typeof r.id === "string") router.push(`${base ?? window.location.pathname}/${r.id}`);
    },
  });
}
