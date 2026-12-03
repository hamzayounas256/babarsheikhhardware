"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getDictionary } from "@/lib/i18n/config";

/** Route-level error boundary. Never shows raw error messages or stack traces to visitors. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname() ?? "";
  const t = getDictionary(pathname.startsWith("/ur") ? "ur" : "en");
  useEffect(() => {
    console.error("[storefront] render error", error.digest ?? "");
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <h1 className="text-3xl font-extrabold text-navy">{t.common.errorTitle}</h1>
      <p className="mt-2 text-muted">{t.common.errorText}</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-muted">{pathname.startsWith("/ur") ? "حوالہ" : "Ref"}: {error.digest}</p>}
      <button type="button" onClick={reset} className="mt-6 h-11 rounded-card bg-navy px-5 font-semibold text-[var(--brand-on-navy)]">{t.common.tryAgain}</button>
    </div>
  );
}
