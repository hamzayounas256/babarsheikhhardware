"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCompare } from "@/components/storefront/stores";

/** Keeps the URL (?ids=…) in sync with the visitor's comparison list so the server can render it. */
export function CompareSync({ current }: { current: string }) {
  const { ids } = useCompare();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const want = ids.join(",");
    if (want !== current) router.replace(want ? `${pathname}?ids=${want}` : pathname, { scroll: false });
  }, [ids, current, router, pathname]);
  return null;
}

export function CompareRemove({ id, label }: { id: string; label: string }) {
  const { remove } = useCompare();
  return <button type="button" onClick={() => remove(id)} className="text-xs font-semibold text-danger hover:underline">{label}</button>;
}
